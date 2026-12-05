
import type {
  CalendarEventConfirmationPayload,
  EmailThread,
} from "@/Types/email";

export class ApiError extends Error {
  readonly status: number;

  constructor(
    message: string,
    status: number,
  ) {
    super(message);
    this.status = status;
    this.name = "ApiError";
  }
}

export interface WatchRegistrationResponse {
  status: "subscribed";
  data: {
    historyId: string;
    expiration: string;
  };
}

export interface InitialEmailSyncResponse {
  status: InitialEmailSyncState;
  account_status: "new" | "existing";
  sync_mode: "initial" | "incremental";
  stored_email_count: number;
  incremental_sync_status: "running" | "completed" | "failed" | null;
  imported_count?: number;
  skipped_count?: number;
  history_id?: string | null;
}

export interface DemoLoginResponse {
  access_token: string;
  token_type: "bearer";
  email: string;
}

export type InitialEmailSyncState =
  | "not_started"
  | "pending"
  | "running"
  | "completed"
  | "already_completed"
  | "failed";


export const getApiBaseUrl = () =>
  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000")
    .replace(/\/+$/, "")
    .replace(/\/api(?:\/v1)?$/i, "");

export async function warmBackendServices(): Promise<void> {
  const response = await fetch(`${getApiBaseUrl()}/warmup`, {
    method: "GET",
    cache: "no-store",
    credentials: "omit",
    keepalive: true,
  });

  if (!response.ok) {
    throw new Error(
      `Backend service warm-up failed with status ${response.status}.`,
    );
  }
}

/**
 * Build a URL without duplicating /api or /api/v1.
 */
const getEndpoint = (baseUrl: string, path: string) =>
  `${baseUrl.replace(/\/+$/, "").replace(/\/api(?:\/v1)?$/i, "")}${path}`;

/**
 * Safely extract an error message from a backend response.
 */
const readErrorMessage = async (response: Response) => {
  const body = await response.text();

  if (!body) {
    return "The server returned no error details.";
  }

  let payload: unknown;

  try {
    payload = JSON.parse(body) as unknown;
  } catch {
    return "The server returned an unreadable error response.";
  }

  if (typeof payload !== "object" || payload === null) {
    return "The server returned no error details.";
  }

  const redactCredentials = (message: string) =>
    message.replace(/Bearer\s+\S+/gi, "Bearer [redacted]").slice(0, 1000);

  if ("detail" in payload && typeof payload.detail === "string") {
    return redactCredentials(payload.detail);
  }

  if ("detail" in payload && Array.isArray(payload.detail)) {
    const messages = payload.detail.flatMap((issue) => {
      if (
        typeof issue !== "object" ||
        issue === null ||
        !("msg" in issue) ||
        typeof issue.msg !== "string"
      ) {
        return [];
      }

      const location =
        "loc" in issue && Array.isArray(issue.loc)
          ? issue.loc
              .filter(
                (part: unknown): part is string =>
                  typeof part === "string" || typeof part === "number",
              )
              .join(".")
          : "";

      return [
        redactCredentials(
          location ? `${location}: ${issue.msg}` : issue.msg,
        ),
      ];
    });

    if (messages.length > 0) {
      return messages.join("; ");
    }
  }

  if ("message" in payload && typeof payload.message === "string") {
    return redactCredentials(payload.message);
  }

  return "The server returned no error details.";
};

/**
 * Shared HTTP request helper.
 */
const request = async (
  baseUrl: string,
  path: string,
  init?: RequestInit,
): Promise<Response> => {
  const headers = new Headers(init?.headers);

  const response = await fetch(getEndpoint(baseUrl, path), {
    ...init,
    credentials: "include",
    headers,
  });

  if (!response.ok) {
    const details = await readErrorMessage(response);

    throw new ApiError(
      `Request failed with status ${response.status}: ${details}`,
      response.status,
    );
  }

  return response;
};

export async function loginWithDemo(baseUrl: string): Promise<DemoLoginResponse> {
  const response = await request(baseUrl, "/api/auth/demo", {
    method: "POST",
  });
  const payload: unknown = await response.json();
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("access_token" in payload) ||
    typeof payload.access_token !== "string" ||
    !payload.access_token.trim() ||
    !("email" in payload) ||
    typeof payload.email !== "string" ||
    !payload.email.trim() ||
    !("token_type" in payload) ||
    payload.token_type !== "bearer"
  ) {
    throw new Error("The demo login response was invalid.");
  }

  return {
    access_token: payload.access_token,
    token_type: payload.token_type,
    email: payload.email,
  };
}

const isStringOrNull = (value: unknown): value is string | null =>
  value === null || typeof value === "string";

/**
 * Validate the email list response.
 */
const getEmailThreadValidationError = (
  value: unknown,
): string | null => {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return "record must be an object";
  }

  if (!("id" in value) || typeof value.id !== "string") {
    return "id must be a string";
  }

  if (!("sender" in value) || typeof value.sender !== "string") {
    return "sender must be a string";
  }

  if (!("subject" in value) || typeof value.subject !== "string") {
    return "subject must be a string";
  }

  if (!("thread_id" in value) || !isStringOrNull(value.thread_id)) {
    return "thread_id must be a string or null";
  }

  if (!("preview" in value) || typeof value.preview !== "string") {
    return "preview must be a string";
  }

  if (!("received_at" in value) || !isStringOrNull(value.received_at)) {
    return "received_at must be a string or null";
  }

  if (!("category" in value) || !isStringOrNull(value.category)) {
    return "category must be a string or null";
  }

  if (!("priority" in value) || !isStringOrNull(value.priority)) {
    return "priority must be a string or null";
  }

  if (!("is_archived" in value) || typeof value.is_archived !== "boolean") {
    return "is_archived must be a boolean";
  }

  if ("is_read" in value && typeof value.is_read !== "boolean") {
    return "is_read must be a boolean";
  }

  return null;
};

export interface FetchEmailsOptions {
  is_read?: boolean;
  unread?: boolean;
  status?: "read" | "unread" | "all";
}

/**
 * GET /api/v1/emails
 *
 * Fetch the authenticated user's emails.
 */
export async function fetchEmails(
  baseUrl: string,
  token: string,
  options?: FetchEmailsOptions | null,
  signal?: AbortSignal,
): Promise<EmailThread[]> {
  if (typeof token !== "string" || !token.trim()) {
    throw new Error(
      "An active Google access token is required to load emails.",
    );
  }

  const searchParams = new URLSearchParams();
  if (options?.is_read !== undefined) {
    searchParams.set("is_read", String(options.is_read));
  } else if (options?.unread !== undefined) {
    searchParams.set("unread", String(options.unread));
  } else if (options?.status && options.status !== "all") {
    searchParams.set("status", options.status);
  }

  const query = searchParams.toString();
  const path = query ? `/api/v1/emails?${query}` : "/api/v1/emails";

  const response = await request(baseUrl, path, {
    cache: "no-store",
    signal,
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const payload: unknown = await response.json();

  let emails: unknown[];

  if (Array.isArray(payload)) {
    emails = payload;
  } else if (
    typeof payload === "object" &&
    payload !== null &&
    "data" in payload
  ) {
    if (!Array.isArray(payload.data)) {
      throw new Error(
        'The email list response was invalid: field "data" must be an array.',
      );
    }

    emails = payload.data;
  } else {
    throw new Error(
      'The email list response was invalid: field "data" must be an array.',
    );
  }

  let firstInvalidRecord: string | null = null;

  emails.forEach((email, index) => {
    const validationError = getEmailThreadValidationError(email);

    if (validationError && firstInvalidRecord === null) {
      firstInvalidRecord = `record ${index}: ${validationError}`;
    }
  });

  if (firstInvalidRecord !== null) {
    throw new Error(
      `The email list response was invalid: ${firstInvalidRecord}.`,
    );
  }

  return emails as EmailThread[];
}

/**
 * POST /api/v1/emails/sync-initial
 *
 * Start the authenticated user's initial Gmail import. The 202 response
 * describes the current state; completion is read from the status endpoint.
 */
const parseInitialEmailSyncResponse = (
  payload: unknown,
): InitialEmailSyncResponse => {
  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload) ||
    !("status" in payload) ||
    (payload.status !== "not_started" &&
      payload.status !== "pending" &&
      payload.status !== "running" &&
      payload.status !== "completed" &&
      payload.status !== "already_completed" &&
      payload.status !== "failed")
  ) {
    throw new Error("The initial email sync response was invalid.");
  }

  const response = payload as Record<string, unknown>;
  if (
    (response.account_status !== "new" &&
      response.account_status !== "existing") ||
    (response.sync_mode !== "initial" &&
      response.sync_mode !== "incremental") ||
    typeof response.stored_email_count !== "number" ||
    !Number.isInteger(response.stored_email_count) ||
    response.stored_email_count < 0 ||
    (response.incremental_sync_status !== null &&
      response.incremental_sync_status !== "running" &&
      response.incremental_sync_status !== "completed" &&
      response.incremental_sync_status !== "failed")
  ) {
    throw new Error("The initial email sync response was invalid.");
  }
  const result: InitialEmailSyncResponse = {
    status: payload.status,
    account_status: response.account_status,
    sync_mode: response.sync_mode,
    stored_email_count: response.stored_email_count,
    incremental_sync_status: response.incremental_sync_status,
  };

  for (const count of ["imported_count", "skipped_count"] as const) {
    if (
      count in response &&
      (typeof response[count] !== "number" ||
        !Number.isInteger(response[count]) ||
        response[count] < 0)
    ) {
      throw new Error("The initial email sync response was invalid.");
    }
    if (typeof response[count] === "number") {
      result[count] = response[count];
    }
  }

  if (
    "history_id" in response &&
    response.history_id !== null &&
    typeof response.history_id !== "string"
  ) {
    throw new Error("The initial email sync response was invalid.");
  }

  if ("history_id" in response) {
    result.history_id =
      typeof response.history_id === "string" || response.history_id === null
        ? response.history_id
        : null;
  }

  return result;
};

export async function syncInitialEmails(
  baseUrl: string,
  token: string,
  signal?: AbortSignal,
): Promise<InitialEmailSyncResponse> {
  if (!token.trim()) {
    throw new Error(
      "An active Google access token is required to sync emails.",
    );
  }

  const response = await request(baseUrl, "/api/v1/emails/sync-initial", {
    method: "POST",
    signal,
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const payload: unknown = await response.json();
  return parseInitialEmailSyncResponse(payload);
}

/**
 * GET /api/v1/emails/sync-initial/status
 *
 * Read the authenticated user's persisted initial sync state.
 */
export async function getInitialEmailSyncStatus(
  baseUrl: string,
  token: string,
  signal?: AbortSignal,
): Promise<InitialEmailSyncResponse> {
  if (!token.trim()) {
    throw new Error(
      "An active Google access token is required to check sync status.",
    );
  }

  const response = await request(
    baseUrl,
    "/api/v1/emails/sync-initial/status",
    {
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );

  const payload: unknown = await response.json();
  return parseInitialEmailSyncResponse(payload);
}

/**
 * GET /api/v1/emails/{email_id}/body
 *
 * Fetch the plain-text and HTML body of an email.
 */
export async function fetchEmailBody(
  baseUrl: string,
  emailId: string,
  token: string,
  signal?: AbortSignal,
) {
  if (!token.trim()) {
    throw new Error("An active Google access token is required.");
  }

  const response = await request(
    baseUrl,
    `/api/v1/emails/${encodeURIComponent(emailId)}/body`,
    {
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );

  const payload: unknown = await response.json();

  if (
    typeof payload !== "object" ||
    payload === null ||
    !("body" in payload) ||
    typeof payload.body !== "string" ||
    !("body_html" in payload) ||
    typeof payload.body_html !== "string"
  ) {
    throw new Error("The email body response was invalid.");
  }

  return {
    body: payload.body,
    body_html: payload.body_html,
    replies: "replies" in payload && Array.isArray(payload.replies)
      ? payload.replies as EmailThread["replies"]
      : [],
  };
}

/**
 * POST /api/v1/emails/watch
 *
 * Register a Gmail push-notification watch.
 */
export async function registerWatch(
  baseUrl: string,
  token: string,
  signal?: AbortSignal,
): Promise<WatchRegistrationResponse> {
  if (!token.trim()) {
    throw new Error("An active Google access token is required.");
  }

  const response = await request(baseUrl, "/api/v1/emails/watch", {
    method: "POST",
    signal,
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const payload: unknown = await response.json();

  if (
    typeof payload !== "object" ||
    payload === null ||
    !("status" in payload) ||
    payload.status !== "subscribed" ||
    !("data" in payload) ||
    typeof payload.data !== "object" ||
    payload.data === null ||
    !("historyId" in payload.data) ||
    typeof payload.data.historyId !== "string" ||
    !("expiration" in payload.data) ||
    typeof payload.data.expiration !== "string"
  ) {
    throw new Error(
      "The Gmail watch registration response was invalid.",
    );
  }

  return {
    status: "subscribed",
    data: {
      historyId: payload.data.historyId,
      expiration: payload.data.expiration,
    },
  };
}

/**
 * POST /api/v1/actions/schedule
 *
 * Generate a schedule from an email.
 */
export function extractSchedule(
  baseUrl: string,
  token: string,
  emailId: string,
  receivedAt: string,
) {
  return request(baseUrl, "/api/v1/actions/schedule", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email_id: emailId,
      received_at: receivedAt,
    }),
  });
}
/**
 * POST /api/v1/actions/calendar/confirm
 *
 * Confirm a calendar event.
 */
export function scheduleExtractedCalendarEvent(
  baseUrl: string,
  token: string,
  payload: {
    date: string;
    time: string;
    timezone?: string | null;
    topic: string;
    start_time?: string;
    end_time?: string;
  },
) {
  if (!token.trim()) {
    throw new Error("An active Google access token is required.");
  }
  return request(baseUrl, "/api/v1/actions/calendar/event", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export function confirmCalendarEvent(
  baseUrl: string,
  token: string,
  payload: CalendarEventConfirmationPayload,
): Promise<Response> {
  if (!token.trim()) {
    throw new Error("An active Google access token is required.");
  }
  return request(
    baseUrl,
    "/api/v1/actions/calendar/confirm",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );
}

/**
 * POST /api/v1/actions/draft
 *
 * Generate a reply draft for an email.
 *
 * NOTE:
 * This preserves the existing request payload. If your backend requires
 * the Google token or additional fields, update this function to match
 * the actual backend handler schema.
 */
export function draftReply(
  baseUrl: string,
  token: string,
  emailId: string,
) {
  return request(baseUrl, "/api/v1/actions/draft", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email_id: emailId,
    }),
  });
}

/**
 * POST /api/v1/actions/send
 *
 * Send a reply to an email.
 */
export function sendReply(
  baseUrl: string,
  token: string,
  emailId: string,
  body: string,
  priority?: "URGENT" | "MED" | "LOW" | null,
  actionType: "reply" | "forward" = "reply",
  recipientEmail?: string,
) {
  if (!token.trim()) {
    throw new Error("An active Google access token is required.");
  }

  return request(baseUrl, "/api/v1/actions/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email_id: emailId,
      body,
      priority: priority || null,
      action_type: actionType,
      recipient_email: recipientEmail || null,
    }),
  }).then(async (response) => {
    const payload: unknown = await response.json();
    if (
      typeof payload !== "object" ||
      payload === null ||
      !("reply" in payload)
    ) {
      throw new Error("The send reply response did not include a persisted reply.");
    }
    return payload as {
      status: "sent" | "forwarded";
      message_id: string;
      reply: NonNullable<EmailThread["replies"]>[number];
    };
  });
}

export interface UpdateEmailReadStatusResponse {
  status: string;
  email_id?: string;
  id?: string;
  is_read: boolean;
}

/**
 * Update the read status of an email.
 * POST /api/v1/emails/{email_id}/read or /unread
 */
export async function updateEmailReadStatus(
  baseUrl: string,
  token: string,
  emailId: string,
  isRead: boolean,
): Promise<UpdateEmailReadStatusResponse> {
  if (!token.trim()) {
    throw new Error("An active Google access token is required.");
  }

  const endpoint = isRead
    ? `/api/v1/emails/${encodeURIComponent(emailId)}/read`
    : `/api/v1/emails/${encodeURIComponent(emailId)}/unread`;

  const response = await request(baseUrl, endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ is_read: isRead }),
  });

  const payload: unknown = await response.json();
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("is_read" in payload) ||
    typeof (payload as { is_read: unknown }).is_read !== "boolean"
  ) {
    throw new Error("The read status update response was invalid.");
  }

  return payload as UpdateEmailReadStatusResponse;
}

export const markEmailRead = (
  baseUrl: string,
  token: string,
  emailId: string,
) => updateEmailReadStatus(baseUrl, token, emailId, true);

export const markEmailUnread = (
  baseUrl: string,
  token: string,
  emailId: string,
) => updateEmailReadStatus(baseUrl, token, emailId, false);
