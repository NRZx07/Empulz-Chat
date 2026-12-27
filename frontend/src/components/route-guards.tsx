import React, { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation, useSearchParams } from "react-router";
import { BRAND_NAME } from "@empulz/shared";
import { useAuthStore } from "../stores/auth";
import { WorkspaceSkeleton } from "./workspace/workspace-skeleton";

export function sanitizeNext(next: string | null | undefined): string {
  if (!next) return "/";
  // Accept ONLY internal paths (starts with single '/', not '//', no scheme/colon)
  if (next.startsWith("/") && !next.startsWith("//") && !next.includes(":")) {
    return next;
  }
  return "/";
}

export function SplashScreen() {
  return (
    <div
      role="status"
      aria-label="Loading application"
      className="flex flex-col items-center justify-center min-h-screen bg-background text-text p-4"
    >
      <div className="flex flex-col items-center gap-4 animate-pulse">
        <div className="h-12 w-12 rounded-xl bg-primary text-primary-foreground flex items-center justify-center text-xl font-black shadow-lg">
          E
        </div>
        <div className="text-sm font-semibold tracking-wide text-muted">{BRAND_NAME}</div>
      </div>
      <span className="sr-only">Loading application state...</span>
    </div>
  );
}

/** How long guest pages wait for the session check before showing anyway. */
const GUEST_PAGE_WAIT_MS = 2500;

/**
 * True while a guest page (landing, login, signup) should keep showing the splash.
 * Turns false once the session check has an answer, fails, or takes too long, so an
 * unreachable API can't block the sign-in page. If the check succeeds later, the
 * auth status changes and the guards redirect as usual.
 */
export function useGuestPageWaiting(): boolean {
  const isChecking = useAuthStore((s) => s.status === "bootstrapping" && !s.sessionCheckFailed);
  const [waitedLongEnough, setWaitedLongEnough] = useState(false);

  useEffect(() => {
    if (!isChecking) return;
    const timer = window.setTimeout(() => setWaitedLongEnough(true), GUEST_PAGE_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [isChecking]);

  return isChecking && !waitedLongEnough;
}

function ServerUnreachable() {
  const bootstrap = useAuthStore((s) => s.bootstrap);

  return (
    <div
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-4 min-h-screen bg-background text-text p-4 text-center"
    >
      <h1 className="text-lg font-semibold">Can&apos;t reach the server</h1>
      <p className="max-w-sm text-sm text-muted">
        We couldn&apos;t check your session. Make sure the server is running, then try again.
      </p>
      <button
        type="button"
        onClick={() => void bootstrap()}
        className="px-4 py-2 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        Try again
      </button>
    </div>
  );
}

export function ProtectedRoute({ children }: { children?: React.ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const sessionCheckFailed = useAuthStore((s) => s.sessionCheckFailed);
  const location = useLocation();

  if (status === "bootstrapping") {
    if (sessionCheckFailed) return <ServerUnreachable />;
    return location.pathname.startsWith("/w/") ? (
      <WorkspaceSkeleton label="Loading application" />
    ) : (
      <SplashScreen />
    );
  }

  if (status === "guest") {
    const currentPath = location.pathname + location.search;
    const safeNext = sanitizeNext(currentPath);
    const target = safeNext === "/" ? "/login" : `/login?next=${encodeURIComponent(safeNext)}`;
    return <Navigate to={target} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}

export function GuestRoute({ children }: { children?: React.ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const isWaiting = useGuestPageWaiting();
  const [searchParams] = useSearchParams();

  if (isWaiting) {
    return <SplashScreen />;
  }

  if (status === "authed") {
    const target = sanitizeNext(searchParams.get("next"));
    return <Navigate to={target} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}
