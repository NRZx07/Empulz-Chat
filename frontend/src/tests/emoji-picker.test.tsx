import { fireEvent, render, screen } from "@testing-library/react";
import { reactionEmojiSchema } from "@empulz/shared";
import { describe, expect, it, vi } from "vitest";
import { ALL_EMOJIS, EmojiPicker, searchEmojis } from "../components/messages/emoji-picker";

const found = (search: string) => searchEmojis(search).map((item) => item.emoji);

describe("Emoji picker", () => {
  it("has every emoji once, each accepted as a reaction", () => {
    expect(ALL_EMOJIS.length).toBeGreaterThan(1900);
    expect(new Set(ALL_EMOJIS.map((item) => item.emoji)).size).toBe(ALL_EMOJIS.length);
    expect(ALL_EMOJIS.filter((item) => !reactionEmojiSchema.safeParse(item.emoji).success)).toEqual(
      [],
    );
  });

  it("finds emojis by name and by related words, best match first", () => {
    expect(found("fire")[0]).toBe("🔥");
    expect(found("tada")).toContain("🎉");
    expect(found("Birthday CAKE")[0]).toBe("🎂");
    expect(found("india")).toContain("🇮🇳");
    expect(found("🍕")).toEqual(["🍕"]);
    expect(found("zzzz")).toEqual([]);
    expect(found(":")).toEqual([]);
  });

  it("searches all groups from any tab, and a tab ends the search", () => {
    const onSelect = vi.fn();
    render(<EmojiPicker onSelect={onSelect} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Flags" }));
    fireEvent.change(screen.getByLabelText("Search emoji"), { target: { value: "pizza" } });
    fireEvent.click(screen.getByRole("button", { name: "Emoji pizza 🍕" }));
    expect(onSelect).toHaveBeenCalledWith("🍕");
    fireEvent.click(screen.getByRole("button", { name: "Popular" }));
    expect(screen.getByLabelText("Search emoji")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Emoji thumbs up 👍" })).toBeInTheDocument();
    expect(document.querySelectorAll("button[data-emoji-idx]")).toHaveLength(60);
  });
});
