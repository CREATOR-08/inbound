"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Welcome from "@/components/intro.tsx/Welcome";
import EmailIntelligence from "@/components/intro.tsx/EmailIntelligence";
import PriorityInbox from "@/components/intro.tsx/PriorityInbox";
import GetStarted from "@/components/intro.tsx/GetStarted";
import Inbox from "./HomePage.tsx/Inbox";
import { authClient } from "@/lib/auth-client";
import { getApiBaseUrl, loginWithDemo, type DemoLoginResponse } from "@/lib/api";

type OnboardingStep = 1 | 2 | 3 | 4;
const DEMO_MODE_STORAGE_KEY = "inbound.demo-mode";
const DEMO_MODE_CHANGE_EVENT = "inbound:demo-mode-change";

type DemoModeState = "hydrating" | "enabled" | "disabled";

const getDemoModeSnapshot = (): DemoModeState =>
  window.localStorage.getItem(DEMO_MODE_STORAGE_KEY) === "true"
    ? "enabled"
    : "disabled";

const getDemoModeServerSnapshot = (): DemoModeState => "hydrating";

const subscribeToDemoMode = (onChange: () => void) => {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === DEMO_MODE_STORAGE_KEY || event.key === null) onChange();
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(DEMO_MODE_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(DEMO_MODE_CHANGE_EVENT, onChange);
  };
};

const setPersistedDemoMode = (enabled: boolean) => {
  if (enabled) {
    window.localStorage.setItem(DEMO_MODE_STORAGE_KEY, "true");
  } else {
    window.localStorage.removeItem(DEMO_MODE_STORAGE_KEY);
  }
  window.dispatchEvent(new Event(DEMO_MODE_CHANGE_EVENT));
};

export default function Page() {
  const [step, setStep] = useState<OnboardingStep>(1);
  const [signOutError, setSignOutError] = useState("");
  const [demoSession, setDemoSession] = useState<DemoLoginResponse | null>(null);
  const [demoRestoreError, setDemoRestoreError] = useState("");
  const session = authClient.useSession();
  const authenticatedUserId = session.data?.user?.id;
  const demoModeState = useSyncExternalStore(
    subscribeToDemoMode,
    getDemoModeSnapshot,
    getDemoModeServerSnapshot,
  );

  useEffect(() => {
    if (session.isPending || demoModeState === "hydrating") return;
    if (authenticatedUserId) {
      setPersistedDemoMode(false);
      return;
    }
    if (demoModeState !== "enabled" || demoSession) return;

    let active = true;
    void loginWithDemo(getApiBaseUrl())
      .then((restoredSession) => {
        if (!active) return;
        setDemoSession(restoredSession);
        setDemoRestoreError("");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setPersistedDemoMode(false);
        setStep(4);
        setDemoRestoreError(
          error instanceof Error
            ? `Could not restore the demo session. ${error.message}`
            : "Could not restore the demo session. Please try again.",
        );
      });

    return () => {
      active = false;
    };
  }, [
    authenticatedUserId,
    demoModeState,
    demoSession,
    session.isPending,
  ]);

  if (
    session.isPending ||
    demoModeState === "hydrating" ||
    (demoModeState === "enabled" && !demoSession)
  ) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#030407] text-sm text-gray-400">
        Checking your session...
      </main>
    );
  }

  function handleDemoLogin(demoLogin: DemoLoginResponse) {
    setPersistedDemoMode(true);
    setDemoSession(demoLogin);
    setDemoRestoreError("");
  }

  async function handleSignOut() {
    if (demoSession && demoModeState === "enabled") {
      setPersistedDemoMode(false);
      setDemoSession(null);
      setSignOutError("");
      return;
    }

    const { error } = await authClient.signOut();

    if (error) {
      setSignOutError(error.message ?? "Unable to sign out. Please try again.");
      return;
    }

    setSignOutError("");
    setStep(4); // Direct them straight to login step if they sign out
  }

  // 3. User is Authenticated -> Render Inbox directly
  if (session.data?.user) {
    return (
      <Inbox
        user={session.data.user}
        onSignOut={handleSignOut}
        signOutError={signOutError}
      />
    );
  }

  if (demoSession) {
    return (
      <Inbox
        user={{ name: "Demo Account", email: demoSession.email }}
        demoAccessToken={demoSession.access_token}
        onSignOut={handleSignOut}
        signOutError={signOutError}
      />
    );
  }

  // 4. User is Not Authenticated -> Show Onboarding Steps
  if (step === 1) {
    return (
      <Welcome
        onNext={() => setStep(2)}
        onSkip={() => setStep(4)}
      />
    );
  }

  if (step === 2) {
    return (
      <EmailIntelligence
        onNext={() => setStep(3)}
        onBack={() => setStep(1)}
      />
    );
  }

  if (step === 3) {
    return (
      <PriorityInbox
        onNext={() => setStep(4)}
        onBack={() => setStep(2)}
      />
    );
  }

  return (
    <GetStarted
      onBack={() => setStep(3)}
      initialErrorMessage={demoRestoreError}
      onAuthSuccess={handleDemoLogin}
    />
  );
}