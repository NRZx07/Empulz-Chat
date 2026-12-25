import React, { useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { startAuthentication } from "@simplewebauthn/browser";
import { loginSchema } from "@empulz/shared";
import { useAuthStore, type AuthUser } from "../stores/auth";
import { apiClient, ApiError } from "../lib/api-client";
import { cancelAccountDeletion } from "../lib/auth-api";
import { formatAuthErrorMessage, type FormattedAuthError } from "../lib/error-formatter";
import { sanitizeNext } from "../components/route-guards";
import { AuthAlertBanner } from "../components/auth/auth-shell";
import {
  AuthPageLayout,
  AuthSwitch,
  FieldError,
  PasswordInput,
} from "../components/marketing/AuthPageLayout";
import {
  FIELD,
  FIELD_GROUP,
  FORM,
  LABEL,
  PRIMARY_BUTTON,
  TEXT_ACTION,
} from "../components/marketing/auth-page-styles";
import { ASSETS } from "../assets/marketing";

type LoginResponse =
  | {
      mfaRequired?: false;
      accessToken: string;
      user: AuthUser;
    }
  | {
      mfaRequired: true;
      mfaTicket: string;
    };

export function LoginView() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const setAuth = useAuthStore((s) => s.setAuth);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<FormattedAuthError | null>(null);
  const [mfaTicket, setMfaTicket] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [pendingDeletionPrompt, setPendingDeletionPrompt] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const nextParam = searchParams.get("next");
  const signupLink = nextParam ? `/signup?next=${encodeURIComponent(nextParam)}` : "/signup";

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    setFormError(null);
    setFieldErrors({});

    const result = loginSchema.safeParse({ email, password });
    if (!result.success) {
      const issues = result.error.format();
      const newFieldErrors: { email?: string; password?: string } = {};

      if (issues.email?._errors[0]) {
        newFieldErrors.email = issues.email._errors[0];
      }
      if (issues.password?._errors[0]) {
        newFieldErrors.password = issues.password._errors[0];
      }

      setFieldErrors(newFieldErrors);

      if (newFieldErrors.email) {
        emailRef.current?.focus();
      } else if (newFieldErrors.password) {
        passwordRef.current?.focus();
      }
      return;
    }

    setIsSubmitting(true);
    setPendingDeletionPrompt(false);
    try {
      const data = await apiClient<LoginResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify(result.data),
      });

      if ("mfaRequired" in data && data.mfaRequired) {
        setMfaTicket(data.mfaTicket);
        setMfaCode("");
        setUseRecoveryCode(false);
        return;
      }

      setAuth(data.accessToken, data.user);
      navigate(sanitizeNext(nextParam), { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === "ACCOUNT_PENDING_DELETION") {
        setPendingDeletionPrompt(true);
      }
      setFormError(formatAuthErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReactivateAccount = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setFormError(null);
    try {
      await cancelAccountDeletion({ email, password });
      setPendingDeletionPrompt(false);
      const data = await apiClient<LoginResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      if ("mfaRequired" in data && data.mfaRequired) {
        setMfaTicket(data.mfaTicket);
        setMfaCode("");
        setUseRecoveryCode(false);
        return;
      }
      setAuth(data.accessToken, data.user);
      navigate(sanitizeNext(nextParam), { replace: true });
    } catch (err) {
      setFormError(formatAuthErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasskeySignIn = async () => {
    if (isSubmitting) return;
    setFormError(null);
    setIsSubmitting(true);
    try {
      const options = await apiClient<Parameters<typeof startAuthentication>[0]["optionsJSON"]>(
        "/auth/passkeys/auth-options",
        { method: "POST" },
      );
      const authResponse = await startAuthentication({ optionsJSON: options });
      const data = await apiClient<{ accessToken: string; user: AuthUser }>(
        "/auth/passkeys/auth-verify",
        {
          method: "POST",
          body: JSON.stringify({ response: authResponse }),
        },
      );
      setAuth(data.accessToken, data.user);
      navigate(sanitizeNext(nextParam), { replace: true });
    } catch (err) {
      setFormError(formatAuthErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting || !mfaTicket) return;
    setFormError(null);
    setIsSubmitting(true);
    try {
      const data = await apiClient<{ accessToken: string; user: AuthUser }>("/auth/mfa/verify", {
        method: "POST",
        body: JSON.stringify({
          mfaTicket,
          code: mfaCode.trim(),
          isRecoveryCode: useRecoveryCode,
        }),
      });
      setAuth(data.accessToken, data.user);
      navigate(sanitizeNext(nextParam), { replace: true });
    } catch (err) {
      setFormError(formatAuthErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthPageLayout
      title="Welcome back."
      accent="Your team is waiting."
      tagline="Chats, meetings, files and AI Assist, all in one place."
      cardTitle="Empulz Chat"
      cardSubtitle={
        mfaTicket
          ? "Enter your authenticator code or a one-time recovery code"
          : "Sign in to continue to your workspace"
      }
    >
      {formError && (
        <div className="auth-scaled shake rounded-lg bg-white/85 ny:bg-[#241c34]">
          <AuthAlertBanner message={formError.message} requestId={formError.requestId} />
        </div>
      )}

      {mfaTicket ? (
        <form onSubmit={handleMfaSubmit} className={FORM}>
          <div className={FIELD_GROUP}>
            <label htmlFor="mfa-code" className={LABEL}>
              {useRecoveryCode ? "Recovery Code" : "6-Digit Authenticator Code"}
            </label>
            <input
              id="mfa-code"
              name="mfaCode"
              type="text"
              inputMode={useRecoveryCode ? "text" : "numeric"}
              autoComplete="one-time-code"
              required
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value)}
              placeholder={useRecoveryCode ? "ABCD1234EF" : "123456"}
              className={FIELD}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm desk:text-[max(11px,calc(14.928*var(--d)))]">
            <button
              type="button"
              className={TEXT_ACTION}
              onClick={() => {
                setUseRecoveryCode((prev) => !prev);
                setMfaCode("");
                setFormError(null);
              }}
            >
              {useRecoveryCode ? "Use authenticator code" : "Use recovery code"}
            </button>
            <button
              type="button"
              className={TEXT_ACTION}
              onClick={() => {
                setMfaTicket(null);
                setMfaCode("");
                setFormError(null);
              }}
            >
              Back to login
            </button>
          </div>
          <button
            type="submit"
            disabled={isSubmitting}
            aria-busy={isSubmitting}
            className={PRIMARY_BUTTON}
          >
            {isSubmitting ? "Verifying..." : "Verify"}
          </button>
        </form>
      ) : (
        <form onSubmit={handleSubmit} noValidate className={FORM}>
          {pendingDeletionPrompt && (
            <div
              role="alert"
              className="space-y-2 rounded-xl border border-[#c27a10]/50 bg-[#fff3dc] p-3 text-sm text-[#5c3a00]"
            >
              <p>
                Your account is scheduled for deletion. Do you want to cancel deletion and restore
                your account?
              </p>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleReactivateAccount}
                className="min-h-11 rounded-lg bg-[#8a5200] px-3 font-semi text-white hover:brightness-95 disabled:opacity-50"
              >
                Cancel Deletion &amp; Restore Account
              </button>
            </div>
          )}

          <div className={FIELD_GROUP}>
            <label htmlFor="email" className={LABEL}>
              Email address
            </label>
            <input
              ref={emailRef}
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              aria-invalid={!!fieldErrors.email}
              aria-describedby={fieldErrors.email ? "email-error" : undefined}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className={FIELD}
            />
            {fieldErrors.email && <FieldError id="email-error">{fieldErrors.email}</FieldError>}
          </div>

          <div className={FIELD_GROUP}>
            <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm desk:text-[max(11px,calc(14.928*var(--d)))]">
              <label htmlFor="password" className={LABEL}>
                Password
              </label>
              <Link to="/forgot-password" className={TEXT_ACTION}>
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              ref={passwordRef}
              id="password"
              name="password"
              autoComplete="current-password"
              required
              aria-invalid={!!fieldErrors.password}
              aria-describedby={fieldErrors.password ? "password-error" : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              visible={showPassword}
              onToggle={() => setShowPassword((v) => !v)}
            />
            {fieldErrors.password && (
              <FieldError id="password-error">{fieldErrors.password}</FieldError>
            )}
          </div>

          <button
            type="submit"
            aria-label={isSubmitting ? undefined : "Sign In"}
            disabled={isSubmitting}
            aria-busy={isSubmitting}
            className={`${PRIMARY_BUTTON} whitespace-pre`}
          >
            {isSubmitting ? (
              "Signing in..."
            ) : (
              <>
                Sign in{"  "}
                <span className="arrow">→</span>
              </>
            )}
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handlePasskeySignIn()}
            className="lift flex h-11 items-center justify-center gap-[calc(11.483*var(--d))] rounded-full border border-white/90 bg-white/40 text-sm font-semi text-[#2b1b12] hover:bg-white/65 disabled:cursor-wait disabled:opacity-70 desk:h-[calc(59.713*var(--d))] desk:text-[max(12.5px,calc(17.225*var(--d)))] ny:rounded-[calc(16.077*var(--d))] ny:border-white/60 ny:bg-transparent ny:text-white ny:hover:bg-white/10"
          >
            <img src={ASSETS.iconPasskey} alt="" className="w-[calc(22.967*var(--d))] ny:hidden" />
            Sign in with Passkey
          </button>
        </form>
      )}

      <AuthSwitch question="Don't have an account?" to={signupLink} label="Create account" />
    </AuthPageLayout>
  );
}
