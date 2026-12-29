import { useEffect, useRef } from "react";

/** Closes an open menu on a click outside the element that gets the returned ref, or on Escape. */
export function useDismiss<T extends HTMLElement>(isOpen: boolean, onDismiss: () => void) {
  const ref = useRef<T>(null);
  const onDismissRef = useRef(onDismiss);
  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) onDismissRef.current();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onDismissRef.current();
      // The button that opened the menu
      ref.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return ref;
}
