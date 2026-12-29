import { useEffect, useRef, useState } from "react";
import { Link2, Text } from "lucide-react";
import { toSafeHttpUrl } from "../../lib/markdown-lite";
import { Button } from "../ui/button";

/** Web address as typed ("example.com") to a full link. Null when it is not one. */
export function toWebLink(raw: string): string | null {
  const typed = raw.trim();
  if (!typed || /\s/.test(typed)) return null;
  const href = toSafeHttpUrl(/^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
  if (!href) return null;
  const { hostname, username } = new URL(href);
  return !username && (hostname.includes(".") || hostname === "localhost") ? href : null;
}

const FIELD_CLASS =
  "flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-[var(--glass-edge)] bg-[var(--bg-canvas)] px-3 text-muted transition-colors focus-within:border-primary";
const INPUT_CLASS =
  "h-10 min-w-0 flex-1 bg-transparent text-[13px] text-text placeholder:text-muted focus:outline-none";

/** Text and address of a link in the message. */
export function LinkForm({
  initialText,
  initialUrl,
  onApply,
  onRemove,
  onClose,
}: {
  initialText: string;
  initialUrl: string;
  onApply: (text: string, href: string) => void;
  /** Only for a link that is already in the message */
  onRemove?: () => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [url, setUrl] = useState(initialUrl);
  const [hasError, setHasError] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);

  // The toolbar button closes the form by itself
  useEffect(() => {
    const handlePointerDown = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (formRef.current?.contains(target) || target.closest("[data-link-toggle]")) return;
      onClose();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => document.removeEventListener("pointerdown", handlePointerDown, true);
  }, [onClose]);

  const apply = () => {
    const href = toWebLink(url);
    if (!href) return setHasError(true);
    onApply(text.trim() || url.trim(), href);
  };

  return (
    <div
      ref={formRef}
      role="dialog"
      aria-label="Add a link"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        } else if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
          event.preventDefault();
          apply();
        }
      }}
      className="glass-popover flex w-[420px] max-w-full flex-col gap-2.5 rounded-2xl p-3.5"
    >
      <div className="flex gap-2.5">
        <label className={FIELD_CLASS}>
          <Text className="h-4 w-4 shrink-0" aria-hidden="true" />
          <input
            type="text"
            aria-label="Text to display"
            placeholder="Enter text to display"
            autoFocus={!initialText}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className={INPUT_CLASS}
          />
        </label>
        {/* Keeps both fields equally wide */}
        {onRemove ? (
          <Button type="button" variant="ghost" onClick={onRemove} className="h-10 w-20 px-0">
            Remove
          </Button>
        ) : (
          <span className="w-20 shrink-0" />
        )}
      </div>
      <div className="flex gap-2.5">
        <label className={FIELD_CLASS}>
          <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <input
            type="url"
            aria-label="Link address"
            aria-invalid={hasError}
            aria-describedby={hasError ? "link-form-error" : undefined}
            placeholder="Enter or paste link"
            autoFocus={Boolean(initialText)}
            value={url}
            onChange={(event) => {
              setUrl(event.target.value);
              setHasError(false);
            }}
            className={INPUT_CLASS}
          />
        </label>
        <Button
          type="button"
          variant="outline"
          disabled={!url.trim()}
          onClick={apply}
          className="h-10 w-20 rounded-xl px-0"
        >
          Apply
        </Button>
      </div>
      {hasError && (
        <p id="link-form-error" role="alert" className="px-1 text-xs font-medium text-danger">
          Enter a web address, like example.com
        </p>
      )}
    </div>
  );
}
