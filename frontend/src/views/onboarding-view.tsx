import React, { useState, useRef } from "react";
import { useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, KeyRound, Link2, Loader2 } from "lucide-react";
import { BRAND_NAME, createWorkspaceSchema } from "@empulz/shared";
import { Button } from "../components/ui/button";
import { ApiError } from "../lib/api-client";
import {
  createWorkspace,
  extractInviteTokenFromInput,
  redeemInviteToken,
  redeemTeamCode,
  setLastWorkspaceId,
  workspaceKeys,
} from "../lib/workspace-api";
import {
  AUTH_ERROR_CLASS,
  AUTH_LABEL_CLASS,
  AuthAlertBanner,
  AuthBrandHeader,
  AuthShell,
  authInputClass,
} from "../components/auth/auth-shell";
import { useAuthStore } from "../stores/auth";

export function OnboardingView() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isSuperAdmin = useAuthStore((s) => Boolean(s.user?.isSuperAdmin));

  // Create workspace state
  const [wsName, setWsName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const wsNameRef = useRef<HTMLInputElement>(null);

  // Join invite state
  const [inviteInput, setInviteInput] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const inviteInputRef = useRef<HTMLInputElement>(null);

  // Team code state
  const [teamCode, setTeamCode] = useState("");
  const [teamCodeError, setTeamCodeError] = useState<string | null>(null);
  const [isRedeemingCode, setIsRedeemingCode] = useState(false);
  const teamCodeRef = useRef<HTMLInputElement>(null);

  const previewSlug = wsName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    setCreateError(null);

    const parsed = createWorkspaceSchema.safeParse({ name: wsName });
    if (!parsed.success) {
      setCreateError(parsed.error.issues[0]?.message ?? "Invalid workspace name");
      wsNameRef.current?.focus();
      return;
    }

    setIsCreating(true);
    try {
      const workspace = await createWorkspace(parsed.data.name);
      await queryClient.invalidateQueries({ queryKey: workspaceKeys.all, refetchType: "all" });
      setLastWorkspaceId(workspace.id);
      navigate(`/w/${workspace.id}`, { replace: true });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create workspace");
    } finally {
      setIsCreating(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isJoining) return;
    setJoinError(null);

    const token = extractInviteTokenFromInput(inviteInput);
    if (!token) {
      setJoinError("Please paste a valid invite link or token");
      inviteInputRef.current?.focus();
      return;
    }

    setIsJoining(true);
    try {
      const res = await redeemInviteToken(token);
      await queryClient.invalidateQueries({ queryKey: workspaceKeys.all, refetchType: "all" });
      setLastWorkspaceId(res.workspaceId);
      navigate(`/w/${res.workspaceId}`, { replace: true, state: { offerPasskey: true } });
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 429) {
        setJoinError(
          err.retryAfter
            ? `Too many attempts. Please try again in ${err.retryAfter} seconds.`
            : "Too many attempts. Please try again later.",
        );
      } else {
        setJoinError("This invite is invalid or expired");
      }
    } finally {
      setIsJoining(false);
    }
  };

  const handleTeamCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRedeemingCode) return;
    setTeamCodeError(null);

    const trimmed = teamCode.trim();
    if (!trimmed) {
      setTeamCodeError("Enter your team code");
      teamCodeRef.current?.focus();
      return;
    }

    setIsRedeemingCode(true);
    try {
      const res = await redeemTeamCode(trimmed);
      await queryClient.invalidateQueries({ queryKey: workspaceKeys.all, refetchType: "all" });
      setLastWorkspaceId(res.workspaceId);
      navigate(
        res.welcomeChannelId
          ? `/w/${res.workspaceId}/c/${res.welcomeChannelId}`
          : `/w/${res.workspaceId}`,
        { replace: true, state: { offerPasskey: true } },
      );
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 429) {
        setTeamCodeError(
          err.retryAfter
            ? `Too many attempts. Please try again in ${err.retryAfter} seconds.`
            : "Too many attempts. Please try again later.",
        );
      } else {
        setTeamCodeError(err instanceof Error ? err.message : "Invalid code");
      }
    } finally {
      setIsRedeemingCode(false);
    }
  };

  return (
    <AuthShell maxWidthClass="max-w-3xl">
      <div className="w-full space-y-8">
        <AuthBrandHeader
          title={`Welcome to ${BRAND_NAME}`}
          badge="onboarding"
          subtitle={
            isSuperAdmin
              ? "Enter your team code, create a new workspace, or join with an invite link."
              : "Enter your team code to join your team, or use an invite link from an admin."
          }
        />

        {/* Primary Card: Enter your team code */}
        <section
          aria-labelledby="team-code-heading"
          className="bg-surface border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 shadow-[var(--shadow-sm)] space-y-5"
        >
          <div className="space-y-2">
            <div className="h-10 w-10 rounded-[var(--radius-control)] bg-[var(--accent-primary-soft)] border border-primary/30 text-primary flex items-center justify-center">
              <KeyRound className="h-5 w-5" />
            </div>
            <h2 id="team-code-heading" className="font-display text-lg font-semibold text-text">
              Enter your team code
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Use the code shared with your team to join the workspace.
            </p>
          </div>

          <form onSubmit={handleTeamCodeSubmit} noValidate className="space-y-4">
            {teamCodeError && teamCodeError.toLowerCase().includes("too many attempts") && (
              <AuthAlertBanner message={teamCodeError} />
            )}

            <div className="space-y-1.5">
              <label htmlFor="onboarding-team-code" className={AUTH_LABEL_CLASS}>
                Team code
              </label>
              <input
                ref={teamCodeRef}
                id="onboarding-team-code"
                type="text"
                value={teamCode}
                onChange={(e) => setTeamCode(e.target.value)}
                placeholder="Enter your team code"
                aria-invalid={!!teamCodeError}
                aria-describedby={teamCodeError ? "onboarding-team-code-error" : undefined}
                className={authInputClass(!!teamCodeError, "font-mono text-xs")}
              />
              {teamCodeError && !teamCodeError.toLowerCase().includes("too many attempts") && (
                <p id="onboarding-team-code-error" role="alert" className={AUTH_ERROR_CLASS}>
                  {teamCodeError}
                </p>
              )}
            </div>

            <Button type="submit" disabled={isRedeemingCode} className="w-full gap-2">
              {isRedeemingCode && <Loader2 className="h-4 w-4 animate-spin" />}
              Continue
            </Button>
          </form>
        </section>

        <div className={`grid grid-cols-1 ${isSuperAdmin ? "md:grid-cols-2" : ""} gap-6`}>
          {/* Card 1: Create a workspace (superadmin only) */}
          {isSuperAdmin && (
            <section
              aria-labelledby="create-workspace-heading"
              className="bg-surface border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 shadow-[var(--shadow-sm)] flex flex-col justify-between space-y-5"
            >
              <div className="space-y-2">
                <div className="h-10 w-10 rounded-[var(--radius-control)] bg-[var(--accent-primary-soft)] border border-primary/30 text-primary flex items-center justify-center">
                  <Building2 className="h-5 w-5" />
                </div>
                <h2
                  id="create-workspace-heading"
                  className="font-display text-lg font-semibold text-text"
                >
                  Create a workspace
                </h2>
                <p className="text-xs text-muted">
                  Start fresh with a new workspace and auto-created{" "}
                  <code className="font-mono text-primary">#general</code> channel.
                </p>
              </div>

              <form onSubmit={handleCreateSubmit} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="onboarding-ws-name" className={AUTH_LABEL_CLASS}>
                    Workspace name
                  </label>
                  <input
                    ref={wsNameRef}
                    id="onboarding-ws-name"
                    type="text"
                    value={wsName}
                    onChange={(e) => setWsName(e.target.value)}
                    placeholder="Acme Engineering"
                    aria-invalid={!!createError}
                    aria-describedby={createError ? "onboarding-create-error" : undefined}
                    className={authInputClass(!!createError)}
                  />
                  {createError && (
                    <p id="onboarding-create-error" role="alert" className={AUTH_ERROR_CLASS}>
                      {createError}
                    </p>
                  )}
                </div>

                <div className="px-3 py-2 rounded-[var(--radius-control)] bg-subtle border border-[var(--border-hairline)] font-mono text-[11.5px] text-primary truncate">
                  empulz.chat/w/{previewSlug || "workspace"}
                </div>

                <Button type="submit" disabled={isCreating} className="w-full gap-2">
                  {isCreating && <Loader2 className="h-4 w-4 animate-spin" />}
                  Create workspace
                </Button>
              </form>
            </section>
          )}

          {/* Card 2: Join with an invite link */}
          <section
            aria-labelledby="join-invite-heading"
            className="bg-surface border border-[var(--border-hairline)] rounded-[var(--radius-card)] p-6 shadow-[var(--shadow-sm)] flex flex-col justify-between space-y-5"
          >
            <div className="space-y-2">
              <div className="h-10 w-10 rounded-[var(--radius-control)] bg-[var(--accent-primary-soft)] border border-primary/30 text-primary flex items-center justify-center">
                <Link2 className="h-5 w-5" />
              </div>
              <h2 id="join-invite-heading" className="font-display text-lg font-semibold text-text">
                Join with an invite link
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Paste a workspace invite link or raw token shared by an admin.
              </p>
            </div>

            <form onSubmit={handleJoinSubmit} noValidate className="space-y-4">
              {joinError && joinError.toLowerCase().includes("too many attempts") && (
                <AuthAlertBanner message={joinError} />
              )}

              <div className="space-y-1.5">
                <label htmlFor="onboarding-invite-token" className={AUTH_LABEL_CLASS}>
                  Invite link or token
                </label>
                <input
                  ref={inviteInputRef}
                  id="onboarding-invite-token"
                  type="text"
                  value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value)}
                  placeholder="http://localhost:5173/invite#t=..."
                  aria-invalid={!!joinError}
                  aria-describedby={joinError ? "onboarding-join-error" : undefined}
                  className={authInputClass(!!joinError, "font-mono text-xs")}
                />
                {joinError && !joinError.toLowerCase().includes("too many attempts") && (
                  <p id="onboarding-join-error" role="alert" className={AUTH_ERROR_CLASS}>
                    {joinError}
                  </p>
                )}
              </div>

              <Button type="submit" variant="outline" disabled={isJoining} className="w-full gap-2">
                {isJoining && <Loader2 className="h-4 w-4 animate-spin" />}
                Join workspace
              </Button>
            </form>
          </section>
        </div>
      </div>
    </AuthShell>
  );
}
