import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReactorsPanel } from "../components/messages/reactors-panel";
import type { CachedMessage } from "../lib/message-cache";
import * as messagesApi from "../lib/messages-api";
import { queryClient } from "../lib/query-client";

const message = {
  id: "m-1",
  channelId: "ch-1",
  reactions: [{ emoji: "❤️", count: 2, reactedByMe: true }],
} as CachedMessage;

describe("Who reacted", () => {
  beforeEach(() => queryClient.clear());

  it("lists the names and lets the user remove their own reaction", async () => {
    vi.spyOn(messagesApi, "listMessageReactors").mockResolvedValue([
      { emoji: "❤️", userId: "u-1", displayName: "Abinash", avatarUrl: null },
      { emoji: "❤️", userId: "u-2", displayName: "Tauqeer Khan", avatarUrl: null },
    ]);
    const onToggle = vi.fn();
    render(
      <QueryClientProvider client={queryClient}>
        <ReactorsPanel
          workspaceId="ws-1"
          message={message}
          emoji="❤️"
          currentUserId="u-1"
          onToggle={onToggle}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Tauqeer Khan")).toBeInTheDocument();
    expect(screen.getByText("You")).toBeInTheDocument();
    expect(screen.getByText("2 reactions")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove your ❤️" }));
    expect(onToggle).toHaveBeenCalledWith("❤️");
  });
});
