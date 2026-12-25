import { useState } from "react";
import { Fingerprint } from "lucide-react";
import { formatAuthErrorMessage, type FormattedAuthError } from "../../lib/error-formatter";
import { registerPasskey } from "../../lib/passkeys";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { AuthAlertBanner } from "./auth-shell";

interface PasskeyOfferDialogProps {
  open: boolean;
  onSuccess: () => void;
  onSkip: () => void;
}

export function PasskeyOfferDialog({ open, onSuccess, onSkip }: PasskeyOfferDialogProps) {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<FormattedAuthError | null>(null);

  const handleCreate = async () => {
    if (creating) return;
    setError(null);
    setCreating(true);
    try {
      await registerPasskey();
      onSuccess();
    } catch (err) {
      setError(formatAuthErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onSkip();
      }}
    >
      <DialogContent data-testid="passkey-offer-dialog" className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-primary/15 border border-primary/25 text-primary flex items-center justify-center shrink-0">
              <Fingerprint className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <DialogTitle>Sign in faster next time</DialogTitle>
          </div>
          <DialogDescription>
            Use Touch ID, Face ID, or your device fingerprint to sign in with one tap instead of
            typing your password.
          </DialogDescription>
        </DialogHeader>

        {error && <AuthAlertBanner message={error.message} requestId={error.requestId} />}

        <div className="mt-4 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onSkip}
            className="w-full sm:w-auto min-h-[40px] sm:min-h-0"
          >
            Skip for now
          </Button>
          <Button
            type="button"
            isLoading={creating}
            onClick={() => void handleCreate()}
            className="w-full sm:w-auto min-h-[40px] sm:min-h-0"
          >
            Create passkey
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
