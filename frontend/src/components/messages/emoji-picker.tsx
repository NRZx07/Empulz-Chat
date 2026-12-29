import React, { useEffect, useMemo, useRef, useState } from "react";
import { EMOJI_DATA } from "./emoji-data";

interface EmojiEntry {
  emoji: string;
  name: string;
  words: string;
}

type EmojiGroup = keyof typeof EMOJI_DATA;

const EMOJIS_BY_GROUP = Object.fromEntries(
  Object.entries(EMOJI_DATA).map(([group, lines]) => [
    group,
    lines
      .trim()
      .split("\n")
      .map((line): EmojiEntry => {
        const [emoji = "", name = "", words = ""] = line.split("|");
        return { emoji, name, words };
      }),
  ]),
) as Record<EmojiGroup, EmojiEntry[]>;

export const ALL_EMOJIS: readonly EmojiEntry[] = Object.values(EMOJIS_BY_GROUP).flat();

const POPULAR_EMOJIS = (
  "😀 😂 🥹 😊 😉 😍 🤔 😮 😢 😭 😎 🤩 " +
  "🥳 🤯 😴 😅 🙃 😇 🤝 🙏 👍 👎 👏 🙌 " +
  "👋 💪 ✌️ 🤞 🫶 👌 🫡 👀 ❤️ 🧡 💛 💚 " +
  "💙 💜 🔥 ✨ 🎉 🚀 💯 ✅ ❌ ⚠️ 💡 📌 " +
  "🎯 🏆 ☕ 🍕 🐛 🛠️ 📝 📣 🔒 ⚡ 🌟 📅"
)
  .split(" ")
  .flatMap((emoji) => ALL_EMOJIS.find((item) => item.emoji === emoji) ?? []);

const TABS: ReadonlyArray<{ key: "Popular" | EmojiGroup; icon: string }> = [
  { key: "Popular", icon: "⭐" },
  { key: "Smileys & Emotion", icon: "😀" },
  { key: "People & Body", icon: "👋" },
  { key: "Animals & Nature", icon: "🐻" },
  { key: "Food & Drink", icon: "🍔" },
  { key: "Travel & Places", icon: "🚗" },
  { key: "Activities", icon: "⚽" },
  { key: "Objects", icon: "💡" },
  { key: "Symbols", icon: "❤️" },
  { key: "Flags", icon: "🏁" },
];

/** Each typed word must start a word of the emoji. Matches on the name come first. */
export function searchEmojis(search: string): EmojiEntry[] {
  const query = search.trim().toLowerCase();
  const terms = query.split(/[\s_:-]+/).filter(Boolean);
  const matches = (text: string) => {
    const padded = ` ${text.replace(/[-:]/g, " ")}`;
    return terms.every((term) => padded.includes(` ${term}`));
  };
  const rank = (item: EmojiEntry) => {
    if (item.name === query || item.emoji === query) return 0;
    if (terms.length === 0) return 3;
    if (matches(item.name)) return 1;
    return matches(`${item.name} ${item.words}`) ? 2 : 3;
  };
  return ALL_EMOJIS.map((item) => ({ item, rank: rank(item) }))
    .filter((result) => result.rank < 3)
    .sort((a, b) => a.rank - b.rank)
    .map((result) => result.item);
}

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  onClose: () => void;
  align?: "left" | "right";
}

export function EmojiPicker({ onSelect, onClose, align = "right" }: EmojiPickerProps) {
  const [category, setCategory] = useState<(typeof TABS)[number]["key"]>("Popular");
  const [search, setSearch] = useState("");
  const [focusedIndex, setFocusedIndex] = useState(0);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  // Close on a click anywhere else. The button that opened the picker toggles it by itself.
  useEffect(() => {
    const handlePointerDown = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (pickerRef.current?.contains(target) || target.closest("[data-emoji-toggle]")) return;
      onClose();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => document.removeEventListener("pointerdown", handlePointerDown, true);
  }, [onClose]);

  // A search looks through every emoji, whichever tab is open
  const isSearching = search.trim() !== "";
  const visibleEmojis = useMemo(() => {
    if (isSearching) return searchEmojis(search);
    return category === "Popular" ? POPULAR_EMOJIS : EMOJIS_BY_GROUP[category];
  }, [category, search, isSearching]);

  const cols = 8;

  const focusButtonAt = (index: number) => {
    setFocusedIndex(index);
    const buttons = gridRef.current?.querySelectorAll<HTMLButtonElement>("button[data-emoji-idx]");
    buttons?.[index]?.focus();
  };

  const handleGridKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (visibleEmojis.length === 0) return;

    if (e.key === "ArrowRight") {
      e.preventDefault();
      focusButtonAt((focusedIndex + 1) % visibleEmojis.length);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      focusButtonAt((focusedIndex - 1 + visibleEmojis.length) % visibleEmojis.length);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      focusButtonAt(Math.min(visibleEmojis.length - 1, focusedIndex + cols));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusButtonAt(Math.max(0, focusedIndex - cols));
    } else if (e.key === "Enter") {
      const target = visibleEmojis[focusedIndex];
      if (target) {
        e.preventDefault();
        onSelect(target.emoji);
      }
    }
  };

  return (
    <div
      ref={pickerRef}
      role="dialog"
      aria-label="Emoji picker"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
      }}
      className={`w-72 rounded-[var(--radius-card)] border border-[var(--border-hairline)] bg-surface shadow-lg p-2.5 z-30 ${
        align === "right" ? "right-0" : "left-0"
      }`}
    >
      <div className="flex items-center justify-between mb-2 border-b border-[var(--border-hairline)] pb-1.5">
        {TABS.map(({ key, icon }) => {
          const isActive = !isSearching && category === key;
          return (
            <button
              key={key}
              type="button"
              aria-label={key}
              aria-pressed={isActive}
              title={key}
              onClick={() => {
                setCategory(key);
                setSearch("");
                setFocusedIndex(0);
                gridRef.current?.scrollTo?.(0, 0);
              }}
              className={`h-[26px] w-[26px] flex items-center justify-center rounded-md text-sm cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
                isActive ? "bg-[var(--bg-active)]" : "hover:bg-[var(--bg-hover)]"
              }`}
            >
              {icon}
            </button>
          );
        })}
      </div>

      <input
        type="search"
        aria-label="Search emoji"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setFocusedIndex(0);
        }}
        placeholder="Search all emojis..."
        className="w-full px-2.5 py-1.5 mb-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      />

      <div
        ref={gridRef}
        role="grid"
        aria-label="Emoji options"
        onKeyDown={handleGridKeyDown}
        className="grid grid-cols-8 gap-1 max-h-44 overflow-y-auto"
      >
        {visibleEmojis.length === 0 ? (
          <p className="col-span-8 text-center text-xs text-[var(--text-muted)] py-3">
            No matching emojis
          </p>
        ) : (
          visibleEmojis.map((item, idx) => (
            <button
              key={item.emoji}
              type="button"
              data-emoji-idx={idx}
              aria-label={`Emoji ${item.name} ${item.emoji}`}
              title={item.name}
              onClick={() => onSelect(item.emoji)}
              className={`h-7 w-7 flex items-center justify-center rounded-md text-base hover:bg-[var(--bg-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
                idx === focusedIndex ? "bg-[var(--bg-hover)]" : ""
              }`}
            >
              {item.emoji}
            </button>
          ))
        )}
      </div>
    </div>
  );
}
