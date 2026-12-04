"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ApiError,
  fetchEmails,
  getInitialEmailSyncStatus,
  syncInitialEmails,
  type FetchEmailsOptions,
  type InitialEmailSyncResponse,
} from "@/lib/api";
import {
  initialEmailSyncRegistry,
  pollInitialEmailSync,
} from "@/lib/initial-email-sync";
import { getEmailFetchReadFilter } from "@/lib/email-utils";
import type { EmailFilter, EmailThread } from "@/Types/email";

interface UseGmailSyncOptions {
  apiBaseUrl: string;
  accountKey: string;
  enabled: boolean;
  getAccessToken: (forceRefresh?: boolean) => Promise<string>;
  canRetryFailedInitialImport?: boolean;
  currentFilter?: EmailFilter;
}

const getErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

const getEmailErrorMessage = (error: unknown) => {
  if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
    return "Your Google access token was rejected. Please sign out and sign in again.";
  }
  return getErrorMessage(error, "Unable to refresh your inbox.");
};

const getInitialSyncErrorMessage = (error: unknown) => {
  if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
    return "Your Google access token was rejected. Please sign out and sign in again.";
  }
  if (error instanceof TypeError) {
    return "Unable to connect while synchronizing Gmail. Check your connection and retry.";
  }
  return getErrorMessage(error, "Unable to synchronize your Gmail inbox.");
};

const isAbortError = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "name" in error &&
  error.name === "AbortError";

const createAbortError = () =>
  new DOMException("The Gmail sync request was cancelled.", "AbortError");

const withAbortSignal = <T,>(promise: Promise<T>, signal: AbortSignal) =>
  new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(createAbortError());
      return;
    }

    const cleanup = () => signal.removeEventListener("abort", onAbort);
    const onAbort = () => {
      cleanup();
      reject(createAbortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error: unknown) => {
        cleanup();
        reject(error);
      },
    );
    if (signal.aborted) onAbort();
  });

const isInitialImportInProgress = (response: InitialEmailSyncResponse | null) =>
  response?.account_status === "new" &&
  response.sync_mode === "initial" &&
  (response.status === "not_started" ||
    response.status === "pending" ||
    response.status === "running");

const isInitialImportComplete = (
  response: InitialEmailSyncResponse | null,
  wasEligible: boolean,
) =>
  wasEligible &&
  (response?.status === "completed" || response?.status === "already_completed");

export function useGmailSync({
  apiBaseUrl,
  accountKey,
  enabled,
  getAccessToken,
  canRetryFailedInitialImport = false,
  currentFilter,
}: UseGmailSyncOptions) {
  const syncKey = `${apiBaseUrl}\u0000${accountKey}`;
  const syncSnapshot = useSyncExternalStore(
    (listener) => initialEmailSyncRegistry.subscribe(syncKey, listener),
    () => initialEmailSyncRegistry.getSnapshot(syncKey),
    () => initialEmailSyncRegistry.getSnapshot(syncKey),
  );
  const [emails, setEmails] = useState<EmailThread[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [syncError, setSyncError] = useState("");
  const refreshInFlight = useRef(false);
  const lifecycleControllerRef = useRef<AbortController | null>(null);
  const emailLoadSettledRef = useRef(false);
  const authenticationFailed = useRef(false);
  const refreshRef = useRef<
    (allowAuthenticationRetry?: boolean, tokenOverride?: string) => Promise<void>
  >(async () => {});

  useEffect(() => {
    const controller = new AbortController();
    lifecycleControllerRef.current = controller;
    return () => {
      controller.abort();
      if (lifecycleControllerRef.current === controller) {
        lifecycleControllerRef.current = null;
      }
    };
  }, []);

  const refresh = useCallback(
    async (
      allowAuthenticationRetry = false,
      tokenOverride?: string,
      filterOverride?: EmailFilter,
    ) => {
      if (refreshInFlight.current) return;
      const controller = lifecycleControllerRef.current;
      if (!controller || controller.signal.aborted) return;
      const { signal } = controller;
      if (authenticationFailed.current && !allowAuthenticationRetry) return;
      const forceTokenRefresh =
        authenticationFailed.current && allowAuthenticationRetry;
      if (allowAuthenticationRetry) authenticationFailed.current = false;
      refreshInFlight.current = true;
      setIsRefreshing(true);
      try {
        let token = tokenOverride;
        if (!token) {
          try {
            token = await withAbortSignal(
              getAccessToken(forceTokenRefresh),
              signal,
            );
          } catch (error: unknown) {
            if (signal.aborted) return;
            authenticationFailed.current = true;
            throw error;
          }
        }
        if (signal.aborted) return;

        const activeFilter = filterOverride ?? currentFilter;
        const readFilter = getEmailFetchReadFilter(activeFilter);
        const fetchOptions: FetchEmailsOptions | null =
          readFilter === null ? null : { is_read: readFilter };

        try {
          const fetchedEmails = await fetchEmails(
            apiBaseUrl,
            token,
            fetchOptions,
            signal,
          );
          if (signal.aborted) return;
          setEmails((previousEmails) => {
            if (!activeFilter || activeFilter === "ALL") {
              return fetchedEmails;
            }
            if (activeFilter === "READ") {
              const readMap = new Map(fetchedEmails.map((email) => [email.id, email]));
              const existingUpdated = previousEmails.map((email) => {
                if (readMap.has(email.id)) {
                  return { ...email, ...readMap.get(email.id)!, is_read: true };
                }
                return { ...email, is_read: false };
              });
              const existingIds = new Set(previousEmails.map((email) => email.id));
              const newEmails = fetchedEmails.filter((email) => !existingIds.has(email.id));
              return [...existingUpdated, ...newEmails];
            }
            if (activeFilter === "UNREAD") {
              const unreadMap = new Map(fetchedEmails.map((email) => [email.id, email]));
              const existingUpdated = previousEmails.map((email) => {
                if (unreadMap.has(email.id)) {
                  return { ...email, ...unreadMap.get(email.id)!, is_read: false };
                }
                return { ...email, is_read: true };
              });
              const existingIds = new Set(previousEmails.map((email) => email.id));
              const newEmails = fetchedEmails.filter((email) => !existingIds.has(email.id));
              return [...existingUpdated, ...newEmails];
            }
            return fetchedEmails;
          });
        } catch (error: unknown) {
          if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
            authenticationFailed.current = true;
          }
          throw error;
        }
        setEmailError("");
      } catch (error: unknown) {
        if (signal.aborted || isAbortError(error)) return;
        setEmailError(getEmailErrorMessage(error));
      } finally {
        refreshInFlight.current = false;
        if (!signal.aborted && lifecycleControllerRef.current === controller) {
          emailLoadSettledRef.current = true;
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [apiBaseUrl, currentFilter, getAccessToken],
  );
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  const initialize = useCallback(async (retryFailedInitialImport = false) => {
    const controller = lifecycleControllerRef.current;
    if (!controller || controller.signal.aborted) return;
    const { signal } = controller;
    let token = "";

    const initializeAccount = async () => {
      if (signal.aborted) throw createAbortError();
      if (lifecycleControllerRef.current === controller) {
        setSyncError("");
        setEmailError("");
      }

      try {
        token = await withAbortSignal(
          getAccessToken(authenticationFailed.current),
          signal,
        );
      } catch (error: unknown) {
        if (signal.aborted) throw createAbortError();
        authenticationFailed.current = true;
        throw error;
      }
      if (signal.aborted) throw createAbortError();
      authenticationFailed.current = false;

      const statusResponse = await getInitialEmailSyncStatus(
        apiBaseUrl,
        token,
        signal,
      );
      if (signal.aborted) throw createAbortError();
      initialEmailSyncRegistry.setResponse(syncKey, statusResponse);

      if (statusResponse.account_status === "new") {
        if (statusResponse.sync_mode !== "initial") {
          throw new Error("The Gmail sync response had an inconsistent account mode.");
        }

        if (
          statusResponse.status === "not_started" ||
          (retryFailedInitialImport &&
            canRetryFailedInitialImport &&
            statusResponse.status === "failed")
        ) {
          if (!initialEmailSyncRegistry.markStartRequested(syncKey)) {
            initialEmailSyncRegistry.setStatus(syncKey, "failed");
            return;
          }
          initialEmailSyncRegistry.setStatus(syncKey, "pending");
          try {
            const startResponse = await syncInitialEmails(
              apiBaseUrl,
              token,
              signal,
            );
            if (signal.aborted) throw createAbortError();
            initialEmailSyncRegistry.setResponse(syncKey, startResponse);
          } catch (error: unknown) {
            if (signal.aborted || isAbortError(error)) {
              initialEmailSyncRegistry.resetStartRequested(syncKey);
            } else {
              initialEmailSyncRegistry.setStatus(syncKey, "failed");
            }
            throw error;
          }
        }
        return;
      }

      if (statusResponse.sync_mode !== "incremental") {
        throw new Error("The Gmail sync response had an inconsistent account mode.");
      }
    };

    try {
      let initialized = false;
      while (!signal.aborted) {
        try {
          await initialEmailSyncRegistry.runInitialization(
            syncKey,
            initializeAccount,
          );
          initialized = true;
          break;
        } catch (error: unknown) {
          if (signal.aborted) return;
          if (!isAbortError(error)) throw error;
        }
      }
      if (!initialized || signal.aborted) return;

      let snapshot = initialEmailSyncRegistry.getSnapshot(syncKey);
      if (!snapshot.response) {
        throw new Error("The Gmail sync status was unavailable after initialization.");
      }
      if (
        snapshot.initialImportWasEligible &&
        isInitialImportInProgress(snapshot.response)
      ) {
        if (!token) token = await withAbortSignal(getAccessToken(), signal);
        if (signal.aborted) return;
        const pollResult = await pollInitialEmailSync(
          async (requestSignal) => {
            const response = await getInitialEmailSyncStatus(
              apiBaseUrl,
              token,
              requestSignal,
            );
            initialEmailSyncRegistry.setResponse(syncKey, response);
            return response;
          },
          signal,
          (response) => initialEmailSyncRegistry.setResponse(syncKey, response),
        );
        if (signal.aborted || pollResult === "aborted") return;
        if (pollResult === "failed") {
          throw new Error(
            "Gmail could not finish the initial synchronization. It will not be restarted automatically.",
          );
        }
        if (pollResult === "timeout") {
          setSyncError(
            "Initial Gmail synchronization is taking longer than expected. It will continue in the background.",
          );
          return;
        }
        snapshot = initialEmailSyncRegistry.getSnapshot(syncKey);
      }

      const currentResponse = snapshot.response;
      const wasInitialImportEligible = snapshot.initialImportWasEligible;
      if (
        currentResponse?.account_status === "existing" &&
        !wasInitialImportEligible
      ) {
        if (!token) token = await withAbortSignal(getAccessToken(), signal);
        if (currentResponse.incremental_sync_status === "completed") {
          await initialEmailSyncRegistry.runCompletionRefresh(
            syncKey,
            "incremental",
            () => refreshRef.current(false, token),
          );
          if (signal.aborted) return;
          if (!emailLoadSettledRef.current) {
            await refreshRef.current(false, token);
          }
        } else {
          await refreshRef.current(false, token);
        }

        if (initialEmailSyncRegistry.markStartRequested(syncKey)) {
          setSyncError("");
          void syncInitialEmails(apiBaseUrl, token, signal)
            .then((response) => {
              if (!signal.aborted) {
                initialEmailSyncRegistry.setResponse(syncKey, response);
              }
            })
            .catch((error: unknown) => {
              initialEmailSyncRegistry.resetStartRequested(syncKey);
              if (!signal.aborted) {
                setSyncError(getInitialSyncErrorMessage(error));
              }
            });
        }
      } else if (
        isInitialImportComplete(currentResponse, wasInitialImportEligible)
      ) {
        await initialEmailSyncRegistry.runCompletionRefresh(
          syncKey,
          "initial",
          () => refreshRef.current(false, token),
        );
        if (signal.aborted) return;
        if (!emailLoadSettledRef.current) {
          await refreshRef.current(false, token);
        }
      }
    } catch (error: unknown) {
      if (signal.aborted || isAbortError(error)) return;
      if (
        error instanceof ApiError &&
        (error.status === 401 || error.status === 403)
      ) {
        authenticationFailed.current = true;
      }
      setSyncError(getInitialSyncErrorMessage(error));
    } finally {
      if (!signal.aborted && lifecycleControllerRef.current === controller) {
        setIsLoading(false);
      }
    }
  }, [apiBaseUrl, canRetryFailedInitialImport, getAccessToken, syncKey]);

  useEffect(() => {
    if (!enabled) return;
    void Promise.resolve().then(() => initialize());
  }, [enabled, initialize]);

  const previousFilterRef = useRef<EmailFilter | undefined>(currentFilter);
  useEffect(() => {
    const previousFilter = previousFilterRef.current;
    previousFilterRef.current = currentFilter;
    if (
      getEmailFetchReadFilter(previousFilter) ===
      getEmailFetchReadFilter(currentFilter)
    ) {
      return;
    }
    void refresh(false, undefined, currentFilter);
  }, [currentFilter, refresh]);

  useEffect(() => {
    const response = syncSnapshot.response;
    const hasCompletedSync =
      isInitialImportComplete(
        response,
        syncSnapshot.initialImportWasEligible,
      ) ||
      (response?.account_status === "existing" &&
        response.incremental_sync_status === "completed");
    if (hasCompletedSync) {
      const completionKey = syncSnapshot.initialImportWasEligible
        ? "initial"
        : "incremental";
      void initialEmailSyncRegistry.runCompletionRefresh(
        syncKey,
        completionKey,
        () => refreshRef.current(),
      );
    }
  }, [
    syncKey,
    syncSnapshot.initialImportWasEligible,
    syncSnapshot.response,
  ]);

  const refreshManually = useCallback(() => {
    if (
      syncSnapshot.initialImportWasEligible &&
      syncSnapshot.response?.status === "failed"
    ) {
      if (canRetryFailedInitialImport) {
        initialEmailSyncRegistry.resetStartRequested(syncKey);
        return initialize(true);
      }
      return refresh(true);
    }
    if (
      isInitialImportComplete(
        syncSnapshot.response,
        syncSnapshot.initialImportWasEligible,
      ) ||
      (syncSnapshot.response?.account_status === "existing" &&
        syncSnapshot.response.incremental_sync_status === "completed")
    ) {
      setSyncError("");
      return refresh(true);
    }
    return initialize();
  }, [
    initialize,
    refresh,
    canRetryFailedInitialImport,
    syncKey,
    syncSnapshot.initialImportWasEligible,
    syncSnapshot.response,
  ]);

  useEffect(() => {
    if (!enabled) return;

    const handleFocus = () => void refresh();
    window.addEventListener("focus", handleFocus);

    return () => {
      window.removeEventListener("focus", handleFocus);
    };
  }, [enabled, refresh]);

  const response = syncSnapshot.response;
  const isInitialSyncing =
    syncSnapshot.initialImportWasEligible &&
    (response?.status === "pending" || response?.status === "running");

  return {
    emails,
    setEmails,
    isLoading,
    isInitialSyncing,
    initialSyncFailed:
      syncSnapshot.initialImportWasEligible && response?.status === "failed",
    isRefreshing,
    error: syncError || emailError,
    emailError,
    syncError,
    refresh: refreshManually,
  };
}
