import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ChannelSidebar } from "../components/workspace/channel-sidebar";
import { MessageComposer } from "../components/messages/message-composer";
import { useAuthStore } from "../stores/auth";

describe("Phase 10.3 Channel Categories, Announcement & Slow Mode UI Tests", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      status: "authed",
      user: {
        id: "u-1",
        email: "alice@example.com",
        displayName: "Alice",
        avatarUrl: null,
      },
      accessToken: "token-1",
    });
  });

  it("renders collapsible category accordions, aggregated mention badge when collapsed, and announcement/default icons", () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ChannelSidebar
            workspace={{
              id: "ws-1",
              slug: "acme",
              name: "Acme",
              role: "admin",
              createdAt: new Date().toISOString(),
            }}
            categories={[
              {
                id: "cat-1",
                workspaceId: "ws-1",
                name: "Projects",
                position: 0,
                isCollapsedDefault: false,
                createdAt: new Date().toISOString(),
              },
              {
                id: "cat-2",
                workspaceId: "ws-1",
                name: "Tech",
                position: 1,
                isCollapsedDefault: false,
                createdAt: new Date().toISOString(),
              },
            ]}
            channels={[
              {
                id: "ch-1",
                workspaceId: "ws-1",
                type: "public",
                name: "announcements",
                topic: null,
                categoryId: "cat-1",
                isAnnouncement: true,
                isDefault: true,
                mentionCount: 4,
                hasUnread: true,
                isMember: true,
                createdBy: "u-1",
                archivedAt: null,
                createdAt: new Date().toISOString(),
              },
            ]}
            activeChannelId="ch-1"
            isLoading={false}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByText("Projects")).toBeInTheDocument();
    // Direct messages: below the groups with default channels, above the team groups
    const directMessages = screen.getByRole("button", { name: /^direct message/i });
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(screen.getByText("Projects").compareDocumentPosition(directMessages)).toBe(follows);
    expect(directMessages.compareDocumentPosition(screen.getByText("Tech"))).toBe(follows);
    expect(screen.getByRole("button", { name: "Unreads, 1 new" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mentions & reactions, 4 new" })).toBeInTheDocument();
    expect(screen.getByText("announcements")).toBeInTheDocument();
    expect(screen.getByLabelText("Announcement channel")).toBeInTheDocument();
    expect(screen.getByText("DEF")).toBeInTheDocument();

    // One tile at a time
    const tile = (name: string) => screen.getByRole("button", { name });
    fireEvent.click(tile("Mentions & reactions, 4 new"));
    fireEvent.click(tile("Saved items"));
    expect(tile("Saved items")).toHaveAttribute("aria-pressed", "true");
    expect(tile("Mentions & reactions, 4 new")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(tile("Meetings"));
    expect(tile("Meetings")).toHaveAttribute("aria-pressed", "true");
    expect(tile("Saved items")).toHaveAttribute("aria-pressed", "false");

    // Collapse category -> channel hides & aggregated badge shows on header
    fireEvent.click(screen.getByRole("button", { name: /^projects$/i }));
    expect(screen.queryByText("announcements")).not.toBeInTheDocument();
    expect(screen.getByTestId("category-mention-badge-cat-1")).toHaveTextContent("4");
  });

  it("renders announcement read-only banner for non-admins and slow mode countdown when member sends a message", () => {
    const onSend = vi.fn();

    const { rerender } = render(
      <MessageComposer
        workspaceId="ws-1"
        channelName="announcements"
        isArchived={false}
        isAnnouncement={true}
        canPostInAnnouncement={false}
        isMember={true}
        isJoining={false}
        members={[]}
        typingNames={[]}
        onJoinChannel={async () => {}}
        onSendMessage={onSend}
      />,
    );

    expect(screen.getByTestId("announcement-channel-banner")).toHaveTextContent(
      "Only administrators and moderators can post in this announcement channel",
    );
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

    // Slow mode countdown after sending
    rerender(
      <MessageComposer
        workspaceId="ws-1"
        channelName="slow-chat"
        isArchived={false}
        isAnnouncement={false}
        canPostInAnnouncement={true}
        slowModeSeconds={15}
        isSlowModeExempt={false}
        isMember={true}
        isJoining={false}
        members={[]}
        typingNames={[]}
        onJoinChannel={async () => {}}
        onSendMessage={onSend}
      />,
    );

    const textarea = screen.getByRole("textbox");
    fireEvent.change(textarea, { target: { value: "Hello slow mode" } });
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("slow-mode-banner")).toHaveTextContent(
      "Slow mode is active. You can send another message in 15s",
    );
    expect(screen.getByRole("button", { name: /send message/i })).toBeDisabled();
  });
});
