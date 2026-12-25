/** A GIF travels as its web address on the last line of a message, after any text. */
const GIF_LAST_LINE = /(?:^|\n)(https?:\/\/\S+\.(?:gif|webp)(?:\?\S*)?)$/i;

export function joinTextAndGif(text: string, gifUrl: string | null | undefined): string {
  return [text.trim(), gifUrl].filter(Boolean).join("\n");
}

export function splitTextAndGif(body: string | null | undefined): {
  text: string;
  gifUrl: string | null;
} {
  const trimmed = (body ?? "").trim();
  const match = GIF_LAST_LINE.exec(trimmed);
  if (!match) return { text: body ?? "", gifUrl: null };
  return { text: trimmed.slice(0, match.index).trimEnd(), gifUrl: match[1]! };
}
