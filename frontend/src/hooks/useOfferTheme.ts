import { useEffect } from "react";
import { markSkinOffered, shouldOfferSkin, useSkinStore } from "../stores/skin";

const OFFER_DELAY_MS = 900;

/** Shows the theme popup once to a new visitor, just after the page has appeared. */
export function useOfferTheme(): void {
  const openPicker = useSkinStore((s) => s.openPicker);
  useEffect(() => {
    if (!shouldOfferSkin()) return;
    const timer = window.setTimeout(() => {
      markSkinOffered();
      openPicker();
    }, OFFER_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [openPicker]);
}
