import { create } from "zustand";

const MAX_HIDDEN = 5000;
const storageKey = (userId: string) => `empulz:hidden-messages:${userId}`;

function load(userId: string): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(userId)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

interface HiddenMessagesState {
  byUser: Record<string, string[]>;
  ensureLoaded: (userId: string) => void;
  hide: (userId: string, messageId: string) => void;
  restore: (userId: string, messageId: string) => void;
}

/** Messages a user chose to "delete from me". Kept in this browser; nobody else is affected. */
export const useHiddenMessagesStore = create<HiddenMessagesState>((set, get) => {
  const save = (userId: string, ids: string[]) => {
    set((s) => ({ byUser: { ...s.byUser, [userId]: ids } }));
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify(ids));
    } catch {
      // Storage is full or blocked: the message stays hidden until the page reloads
    }
  };
  const current = (userId: string) => get().byUser[userId] ?? load(userId);
  return {
    byUser: {},
    ensureLoaded: (userId) => {
      if (!get().byUser[userId]) {
        set((s) => ({ byUser: { ...s.byUser, [userId]: load(userId) } }));
      }
    },
    hide: (userId, messageId) =>
      save(
        userId,
        [...current(userId).filter((id) => id !== messageId), messageId].slice(-MAX_HIDDEN),
      ),
    restore: (userId, messageId) =>
      save(
        userId,
        current(userId).filter((id) => id !== messageId),
      ),
  };
});
