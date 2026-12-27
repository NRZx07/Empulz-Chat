import React, { useState, useRef } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { signupSchema } from "@empulz/shared";
import { useOfferTheme } from "../hooks/useOfferTheme";
import { useAuthStore, type AuthUser } from "../stores/auth";
import { apiClient } from "../lib/api-client";
import { formatAuthErrorMessage, type FormattedAuthError } from "../lib/error-formatter";
import { sanitizeNext } from "../components/route-guards";
import { AuthAlertBanner, PasswordStrengthMeter } from "../components/auth/auth-shell";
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
  SMALL_TEXT,
  TEXT_ACTION,
} from "../components/marketing/auth-page-styles";

interface SignupResponse {
  accessToken: string;
  user: AuthUser;
}

export function SignupView() {
  useOfferTheme();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const setAuth = useAuthStore((s) => s.setAuth);

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<{
    displayName?: string;
    email?: string;
    password?: string;
  }>({});
  const [formError, setFormError] = useState<FormattedAuthError | null>(null);

  const displayNameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const nextParam = searchParams.get("next");
  const loginLink = nextParam ? `/login?next=${encodeURIComponent(nextParam)}` : "/login";

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    setFormError(null);
    setFieldErrors({});

    // Client-side Zod validation
    const result = signupSchema.safeParse({ displayName, email, password });
    if (!result.success) {
      const issues = result.error.format();
      const newFieldErrors: { displayName?: string; email?: string; password?: string } = {};

      if (issues.displayName?._errors[0]) {
        newFieldErrors.displayName = issues.displayName._errors[0];
      }
      if (issues.email?._errors[0]) {
        newFieldErrors.email = issues.email._errors[0];
      }
      if (issues.password?._errors[0]) {
        newFieldErrors.password = issues.password._errors[0];
      }

      setFieldErrors(newFieldErrors);

      // Focus first invalid field
      if (newFieldErrors.displayName) {
        displayNameRef.current?.focus();
      } else if (newFieldErrors.email) {
        emailRef.current?.focus();
      } else if (newFieldErrors.password) {
        passwordRef.current?.focus();
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const data = await apiClient<SignupResponse>("/auth/signup", {
        method: "POST",
        body: JSON.stringify(result.data),
      });

      setAuth(data.accessToken, data.user);
      const destination = sanitizeNext(nextParam);
      navigate(destination, { replace: true });
    } catch (err) {
      setFormError(formatAuthErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthPageLayout
      title="Join your team."
      accent="Start chatting today."
      tagline="Create your account and get everyone in one place."
      cardTitle="Create account"
      cardSubtitle="It only takes a minute to get started"
    >
      {formError && (
        <div className="auth-scaled shake rounded-lg bg-white/85 ny:bg-[#241c34]">
          <AuthAlertBanner message={formError.message} requestId={formError.requestId} />
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className={FORM}>
        <div className={FIELD_GROUP}>
          <label htmlFor="displayName" className={LABEL}>
            Display name
          </label>
          <input
            ref={displayNameRef}
            id="displayName"
            name="displayName"
            type="text"
            autoComplete="name"
            required
            aria-invalid={!!fieldErrors.displayName}
            aria-describedby={fieldErrors.displayName ? "displayName-error" : undefined}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Alex Rivers"
            className={FIELD}
          />
          {fieldErrors.displayName && (
            <FieldError id="displayName-error">{fieldErrors.displayName}</FieldError>
          )}
        </div>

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
          <label htmlFor="password" className={LABEL}>
            Password (min 10 characters)
          </label>
          <PasswordInput
            ref={passwordRef}
            id="password"
            name="password"
            autoComplete="new-password"
            required
            aria-invalid={!!fieldErrors.password}
            aria-describedby={fieldErrors.password ? "password-error" : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            visible={showPassword}
            onToggle={() => setShowPassword((v) => !v)}
          />
          {password && (
            <div className="auth-scaled enter-fade">
              <PasswordStrengthMeter password={password} />
            </div>
          )}
          {fieldErrors.password && (
            <FieldError id="password-error">{fieldErrors.password}</FieldError>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          aria-busy={isSubmitting}
          className={`${PRIMARY_BUTTON} whitespace-pre`}
        >
          {isSubmitting ? (
            "Creating account..."
          ) : (
            <>
              Create account{"  "}
              <span className="arrow">→</span>
            </>
          )}
        </button>
      </form>

      <p className={`text-center leading-snug ${SMALL_TEXT}`}>
        By creating an account, you agree to our{" "}
        <Link
          to="/termsofconditions"
          target="_blank"
          rel="noopener noreferrer"
          className={TEXT_ACTION}
        >
          Terms and Conditions
        </Link>{" "}
        and{" "}
        <Link to="/privacypolicy" target="_blank" rel="noopener noreferrer" className={TEXT_ACTION}>
          Privacy Policy
        </Link>
        .
      </p>

      <AuthSwitch question="Already have an account?" to={loginLink} label="Sign in" />
    </AuthPageLayout>
  );
}
