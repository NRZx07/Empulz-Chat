import { useRef } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MessageComposer } from "../components/messages/message-composer";
import { MessageList } from "../components/messages/message-list";
import { MessagePopups } from "../components/messages/message-popups";
import type { MessageDto } from "../lib/message-cache";
import { getMessagePreview, showIncomingMessagePopup } from "../lib/message-popup";
import { queryClient } from "../lib/query-client";
import { workspaceKeys } from "../lib/workspace-api";
import { usePointerMotion } from "../hooks/usePointerMotion";
import { useUiStore } from "../stores/ui";

function renderComposer(onSend = vi.fn()) {
  render(
    <MessageComposer
      workspaceId="ws-1"
      channelName="general"
      isArchived={false}
      isMember={true}
      isJoining={false}
      members={[]}
      typingNames={[]}
      onJoinChannel={async () => {}}
      onSendMessage={onSend}
    />,
  );
  return onSend;
}

const message = {
  id: "m-1",
  channelId: "ch-1",
  authorId: "u-2",
  author: { displayName: "Priya Rao" },
  kind: "user",
  body: "**Hello** team",
  mentions: [],
  reactions: [],
  createdAt: new Date().toISOString(),
  editedAt: null,
  deletedAt: null,
} as MessageDto;

describe("Composer", () => {
  it("starts a new bullet on Shift+Enter and does not name the channel in the box", async () => {
    renderComposer();
    const box = screen.getByRole("textbox");
    expect(box.innerHTML).not.toContain("#general");
    fireEvent.change(box, { target: { value: "first" } });
    fireEvent.click(screen.getByRole("button", { name: "Toggle bullet list" }));
    expect(box.querySelectorAll("li")).toHaveLength(1);
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    expect(box.querySelectorAll("ul > li")).toHaveLength(2);
    // An empty bullet ends the list
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    expect(box.querySelectorAll("ul > li")).toHaveLength(1);
  });

  it("closes the emoji picker on an outside click and toggles it from its button", () => {
    renderComposer();
    const toggle = screen.getByRole("button", { name: /insert emoji/i });
    fireEvent.click(toggle);
    fireEvent.pointerDown(screen.getByLabelText("Search emoji"));
    expect(screen.getByRole("dialog", { name: "Emoji picker" })).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog", { name: "Emoji picker" })).not.toBeInTheDocument();

    fireEvent.click(toggle);
    fireEvent.pointerDown(toggle);
    fireEvent.click(toggle);
    expect(screen.queryByRole("dialog", { name: "Emoji picker" })).not.toBeInTheDocument();
  });
});

describe("New message popup", () => {
  const prefKey = workspaceKeys.channelNotificationPreference("ws-1", "ch-1");

  beforeEach(() => {
    queryClient.clear();
    useUiStore.getState().clearMessagePopups();
  });

  it("shows who wrote and what they wrote", async () => {
    queryClient.setQueryData(prefKey, { level: "all", mutedUntil: null });
    render(<MessagePopups />, { wrapper: MemoryRouter });
    await act(() => showIncomingMessagePopup("ws-1", "ch-1", message, "u-1"));
    expect(screen.getByText("Priya Rao")).toBeInTheDocument();
    expect(screen.getByText("Hello team")).toBeInTheDocument();
  });

  it("stays quiet for muted and mentions-only channels", async () => {
    queryClient.setQueryData(prefKey, { level: "muted", mutedUntil: null });
    await showIncomingMessagePopup("ws-1", "ch-1", message, "u-1");
    queryClient.setQueryData(prefKey, { level: "mentions_only", mutedUntil: null });
    await showIncomingMessagePopup("ws-1", "ch-1", message, "u-1");
    expect(useUiStore.getState().messagePopups).toHaveLength(0);
    await showIncomingMessagePopup("ws-1", "ch-1", { ...message, mentions: ["u-1"] }, "u-1");
    expect(useUiStore.getState().messagePopups).toHaveLength(1);
  });

  it("never reveals a one-time message", () => {
    expect(getMessagePreview({ ...message, isOneTimeView: true })).toBe("Sent a one-time message");
  });
});

describe("Artwork that follows the mouse", () => {
  function Page() {
    const ref = useRef<HTMLDivElement>(null);
    usePointerMotion(ref);
    return (
      <div ref={ref}>
        <div data-testid="layer" data-depth="20" />
      </div>
    );
  }

  it("moves layers with the mouse", async () => {
    render(<Page />);
    const layer = screen.getByTestId("layer");
    fireEvent(window, new MouseEvent("pointermove", { clientX: window.innerWidth, clientY: 0 }));
    await waitFor(() => expect(layer.style.transform).toMatch(/translate3d\([1-9]/));
  });

  it("stays still when the user prefers reduced motion", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(<Page />);
    fireEvent(window, new MouseEvent("pointermove", { clientX: window.innerWidth, clientY: 0 }));
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(screen.getByTestId("layer").style.transform).toBe("");
    vi.unstubAllGlobals();
  });
});

describe("Messages sent one after another", () => {
  it("are one box for the same person, and a new box for someone else", () => {
    const at = (second: number) => new Date(2026, 11, 25, 18, 34, second).toISOString();
    const make = (id: string, authorId: string, second: number) =>
      ({
        ...message,
        id,
        authorId,
        author: { displayName: authorId },
        createdAt: at(second),
      }) as MessageDto;
    const noop = () => {};
    const noopAsync = async () => {};
    const { container } = render(
      <MessageList
        messages={[make("a", "u-2", 1), make("b", "u-2", 2), make("c", "u-3", 3)]}
        hasMore={false}
        isLoading={false}
        isError={false}
        isLoadingOlder={false}
        currentUserId="u-1"
        myRole="member"
        isArchived={false}
        members={[]}
        initialLastReadId={null}
        hasInitialUnread={false}
        onRetryLoad={noop}
        onLoadOlder={noopAsync}
        onRetrySend={noop}
        onDiscardPending={noop}
        onSaveEdit={noopAsync}
        onDeleteMessage={noopAsync}
        onToggleReaction={noop}
      />,
    );
    const box = (id: string) => container.querySelector(`[data-message-id="${id}"]`);
    expect(box("a")).toHaveAttribute("data-continues");
    expect(box("b")).toHaveAttribute("data-grouped");
    expect(box("b")).not.toHaveAttribute("data-continues");
    expect(box("c")).not.toHaveAttribute("data-grouped");
  });
});
