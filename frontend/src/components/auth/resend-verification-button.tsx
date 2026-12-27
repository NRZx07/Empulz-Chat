import { useState } from "react";
import { requestEmailVerification } from "../../lib/auth-api";
import { formatAuthErrorMessage } from "../../lib/error-formatter";
import { useUiStore } from "../../stores/ui";

/** Shown on the profile page while the email address is not verified. */
export function ResendVerificationButton() {
  const showToast = useUiStore((s) => s.showToast);
  const [isSending, setIsSending] = useState(false);

  const resend = async () => {
    setIsSending(true);
    try {
      const res = await requestEmailVerification();
      showToast(res.message || "Verification email sent.", "info");
    } catch (err) {
      showToast(formatAuthErrorMessage(err).message, "error");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <button
      type="button"
      disabled={isSending}
      onClick={() => void resend()}
      className="text-xs font-semibold text-primary hover:underline cursor-pointer disabled:opacity-60"
    >
      {isSending ? "Sending..." : "Resend Verification Email"}
    </button>
  );
}
