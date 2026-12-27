import { create } from "zustand";

/** The look of the whole site. Light and dark mode are a separate setting (see ./theme). */
export type Skin = "default" | "newyear";

const SKIN_KEY = "skin";
const LIGHTS_KEY = "skin-lights";
const OFFERED_KEY = "skin-offered";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage access errors
  }
}

export function getStoredSkin(): Skin | null {
  const stored = read(SKIN_KEY);
  return stored === "default" || stored === "newyear" ? stored : null;
}

/** True for someone who has never picked a theme and has not been offered one yet. */
export function shouldOfferSkin(): boolean {
  return getStoredSkin() === null && read(OFFERED_KEY) === null;
}

export function markSkinOffered(): void {
  write(OFFERED_KEY, "yes");
}

/** Mirrors public/theme-init.js, which does the same before the first paint. */
export function applySkin(skin: Skin, lights: boolean): void {
  const root = document.documentElement;
  if (skin === "default") {
    delete root.dataset.skin;
    delete root.dataset.lights;
    return;
  }
  root.dataset.skin = skin;
  root.dataset.lights = lights ? "on" : "off";
}

export interface SkinState {
  skin: Skin;
  /** The "Lights" switch of the dark New Year chat. Off dims the background picture. */
  lights: boolean;
  pickerOpen: boolean;
  setSkin: (skin: Skin) => void;
  setLights: (lights: boolean) => void;
  openPicker: () => void;
  closePicker: () => void;
}

export const useSkinStore = create<SkinState>((set, get) => ({
  skin: getStoredSkin() ?? "default",
  lights: read(LIGHTS_KEY) !== "off",
  pickerOpen: false,
  setSkin: (skin) => {
    write(SKIN_KEY, skin);
    applySkin(skin, get().lights);
    set({ skin });
  },
  setLights: (lights) => {
    write(LIGHTS_KEY, lights ? "on" : "off");
    applySkin(get().skin, lights);
    set({ lights });
  },
  openPicker: () => set({ pickerOpen: true }),
  closePicker: () => set({ pickerOpen: false }),
}));
