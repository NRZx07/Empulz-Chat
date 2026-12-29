import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { WorkspaceShell } from "../views/workspace-shell";
import { queryClient } from "../lib/query-client";
import {
  messageKeys,
  threadKeys,
  type ChannelMessageCache,
  type ThreadCache,
} from "../lib/message-cache";
import type { ChannelDto, WorkspaceDto } from "../lib/workspace-api";
import { useAuthStore } from "../stores/auth";
import { handleRealtimeFrame } from "../stores/realtime";
import { useUiStore } from "../stores/ui";

const USER_1 = {
  id: "u-1",
  email: "alice@example.com",
  displayName: "Alice Tester",
  avatarUrl: null,
};

const USER_2 = {
  id: "u-2",
  email: "bob@example.com",
  displayName: "Bob Builder",
  avatarUrl: null,
};

const WS_ID = "01936b8e-7c00-7000-8000-000000000010";
const CH_ID = "01936b8e-7c00-7000-8000-000000000020";
const MSG_PARENT_1 = "01936b8e-7c00-7000-8000-000000000100";
const MSG_PARENT_2 = "01936b8e-7c00-7000-8000-000000000101";
const MSG_REPLY_1 = "01936b8e-7c00-7000-8000-000000000200";
const MSG_REPLY_2 = "01936b8e-7c00-7000-8000-000000000201";

function makeJsonResponse(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => data,
  } as Response;
}

const WORKSPACE_FIXTURE: WorkspaceDto = {
  id: WS_ID,
  slug: "acme",
  name: "Acme Labs",
  role: "member",
  createdAt: "2026-11-01T00:00:00.000Z",
};

const CHANNEL_FIXTURE: ChannelDto = {
  id: CH_ID,
  workspaceId: WS_ID,
  type: "public",
  name: "general",
  topic: "General discussion",
  createdBy: USER_2.id,
  archivedAt: null,
  createdAt: "2026-11-01T00:00:00.000Z",
  isMember: true,
  hasUnread: false,
  mentionCount: 0,
  lastMessageId: MSG_PARENT_2,
  lastMessageAt: "2026-11-29T07:00:00.000Z",
  lastReadMessageId: MSG_PARENT_2,
};

const INITIAL_MESSAGES = [
  {
    id: MSG_PARENT_1,
    channelId: CH_ID,
    authorId: USER_1.id,
    author: { displayName: USER_1.displayName },
    kind: "user" as const,
    body: "Parent with replies",
    parentId: null,
    replyCount: 1,
    lastReplyAt: new Date(Date.now() - 120_000).toISOString(),
    createdAt: "2026-11-29T06:50:00.000Z",
    editedAt: null,
    deletedAt: null,
    reactions: [],
    mentions: [],
    attachments: [],
    unfurls: [],
  },
  {
    id: MSG_PARENT_2,
    channelId: CH_ID,
    authorId: USER_2.id,
    author: { displayName: USER_2.displayName },
    kind: "user" as const,
    body: "Message without replies yet",
    parentId: null,
    replyCount: 0,
    lastReplyAt: null,
    createdAt: "2026-11-29T07:00:00.000Z",
    editedAt: null,
    deletedAt: null,
    reactions: [],
    mentions: [],
    attachments: [],
    unfurls: [],
  },
];

function renderShell() {
  return render(
    <MemoryRouter initialEntries={[`/w/${WS_ID}/c/${CH_ID}`]}>
      <QueryClientProvider client={queryClient}>
        <Routes>
          <Route path="/w/:workspaceId/c/:channelId" element={<WorkspaceShell />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("Phase 3.1 Message Threads Web UI Tests", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient.clear();
    useAuthStore.setState({ status: "authed", user: USER_1, accessToken: "token" });
    useUiStore.setState({
      sidebarOpen: true,
      drawerOpen: false,
      activeThreadParentId: null,
      searchOpen: false,
      toast: null,
      pendingInviteToken: null,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubDefaultFetch(options?: {
    onPostMessage?: (payload: Record<string, unknown>) => unknown;
  }) {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        const u = String(url);
        if (u === "/api/v1/workspaces") {
          return makeJsonResponse({ workspaces: [WORKSPACE_FIXTURE] });
        }
        if (u === `/api/v1/workspaces/${WS_ID}/channels`) {
          return makeJsonResponse({ channels: [CHANNEL_FIXTURE] });
        }
        if (u === `/api/v1/workspaces/${WS_ID}/members`) {
          return makeJsonResponse({
            members: [
              {
                id: USER_1.id,
                displayName: USER_1.displayName,
                role: "member",
                joinedAt: "2026-11-01",
              },
              {
                id: USER_2.id,
                displayName: USER_2.displayName,
                role: "member",
                joinedAt: "2026-11-01",
              },
            ],
          });
        }
        if (u === `/api/v1/workspaces/${WS_ID}/presence`) {
          return makeJsonResponse({ online: [USER_1.id] });
        }
        if (u.includes(`/messages/${MSG_PARENT_1}/thread`)) {
          return makeJsonResponse({
            parentMessage: INITIAL_MESSAGES[0],
            replies: [
              {
                id: MSG_REPLY_1,
                channelId: CH_ID,
                authorId: USER_2.id,
                author: { displayName: USER_2.displayName },
                kind: "user",
                body: "Existing reply in thread",
                parentId: MSG_PARENT_1,
                replyCount: 0,
                lastReplyAt: null,
                createdAt: "2026-11-29T06:55:00.000Z",
                editedAt: null,
                deletedAt: null,
                reactions: [],
                mentions: [],
              },
            ],
            nextCursor: null,
          });
        }
        if (u.includes(`/messages/${MSG_PARENT_2}/thread`)) {
          return makeJsonResponse({
            parentMessage: INITIAL_MESSAGES[1],
            replies: [],
            nextCursor: null,
          });
        }
        if (u.includes(`/channels/${CH_ID}/messages`) && (!init?.method || init.method === "GET")) {
          return makeJsonResponse({ messages: INITIAL_MESSAGES, hasMore: false });
        }
        if (u.includes(`/channels/${CH_ID}/messages`) && init?.method === "POST") {
          const parsed = JSON.parse(String(init.body)) as Record<string, unknown>;
          const created = options?.onPostMessage?.(parsed) ?? {
            id: MSG_REPLY_2,
            channelId: CH_ID,
            authorId: USER_1.id,
            clientMsgId: parsed.clientMsgId,
            author: { displayName: USER_1.displayName },
            kind: "user",
            body: parsed.body,
            parentId: parsed.parentId ?? null,
            replyCount: 0,
            lastReplyAt: null,
            createdAt: new Date().toISOString(),
            editedAt: null,
            deletedAt: null,
            reactions: [],
            mentions: [],
          };
          return makeJsonResponse({ message: created }, 201);
        }
        return makeJsonResponse({});
      }),
    );
  }

  it("renders reply count pill and opens ThreadDrawer when clicked, then sends reply and updates parent count", async () => {
    const postPayloads: Array<Record<string, unknown>> = [];
    stubDefaultFetch({
      onPostMessage: (payload) => {
        postPayloads.push(payload);
        return undefined;
      },
    });

    renderShell();

    // Reply pill renders for MSG_PARENT_1
    const replyPill = await screen.findByTestId(`thread-reply-pill-${MSG_PARENT_1}`);
    expect(replyPill).toHaveTextContent("1 reply");
    expect(replyPill).toHaveTextContent("2m ago");
    expect(screen.queryByTestId(`thread-reply-pill-${MSG_PARENT_2}`)).not.toBeInTheDocument();

    // Click reply pill -> opens ThreadDrawer in Zone 4
    fireEvent.click(replyPill);

    const drawer = await screen.findByTestId("thread-drawer");
    expect(await within(drawer).findByText("Existing reply in thread")).toBeInTheDocument();

    // Compose and send reply inside ThreadDrawer
    const threadInput = within(drawer).getByLabelText("Reply in thread");
    fireEvent.change(threadInput, { target: { value: "New reply from UI" } });
    fireEvent.click(within(drawer).getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(postPayloads).toHaveLength(1);
    });
    expect(postPayloads[0]).toMatchObject({
      body: "New reply from UI",
      parentId: MSG_PARENT_1,
    });

    // Reply appears in thread drawer and parent count updates to 2 replies
    expect(await within(drawer).findByText("New reply from UI")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId(`thread-reply-pill-${MSG_PARENT_1}`)).toHaveTextContent(
        "2 replies",
      );
    });

    // Pressing Escape closes the ThreadDrawer
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("thread-drawer")).not.toBeInTheDocument();
    });
  });

  it("opens ThreadDrawer from hover 'Reply in thread' action on another user's message and syncs WS thread frames", async () => {
    stubDefaultFetch();
    renderShell();

    await screen.findByText("Message without replies yet");

    // Hover action toolbar contains "Reply in thread" buttons for both messages
    const replyButtons = screen.getAllByRole("button", { name: "Reply in thread" });
    expect(replyButtons).toHaveLength(2);

    // Click "Reply in thread" on Bob's message (MSG_PARENT_2)
    fireEvent.click(replyButtons[1]!);

    const drawer = await screen.findByTestId("thread-drawer");
    expect(await within(drawer).findByText("Message without replies yet")).toBeInTheDocument();
    expect(within(drawer).getByText("No replies yet. Start the thread below.")).toBeInTheDocument();

    // Simulate incoming WS message.created (with parentId) and message.thread_reply
    const wsReply = {
      id: "01936b8e-7c00-7000-8000-000000000300",
      channelId: CH_ID,
      authorId: USER_2.id,
      author: { displayName: USER_2.displayName },
      kind: "user" as const,
      body: "Live WS reply",
      parentId: MSG_PARENT_2,
      replyCount: 0,
      lastReplyAt: null,
      createdAt: new Date().toISOString(),
      editedAt: null,
      deletedAt: null,
      reactions: [],
      mentions: [],
    };

    handleRealtimeFrame({
      v: 1,
      type: "message.created",
      workspaceId: WS_ID,
      channelId: CH_ID,
      ts: wsReply.createdAt,
      data: wsReply,
    });

    handleRealtimeFrame({
      v: 1,
      type: "message.thread_reply",
      workspaceId: WS_ID,
      channelId: CH_ID,
      ts: wsReply.createdAt,
      data: {
        parentId: MSG_PARENT_2,
        replyCount: 1,
        lastReplyAt: wsReply.createdAt,
        reply: wsReply,
      },
    });

    // Main channel cache must NOT contain the thread reply directly, only updated replyCount on MSG_PARENT_2
    const mainCache = queryClient.getQueryData<ChannelMessageCache>(
      messageKeys.channel(WS_ID, CH_ID),
    );
    expect(mainCache?.messages.some((m) => m.id === wsReply.id)).toBe(false);
    expect(mainCache?.messages.find((m) => m.id === MSG_PARENT_2)?.replyCount).toBe(1);

    // Thread drawer cache contains the live WS reply
    const threadCache = queryClient.getQueryData<ThreadCache>(
      threadKeys.detail(WS_ID, CH_ID, MSG_PARENT_2),
    );
    expect(threadCache?.replies.some((r) => r.id === wsReply.id)).toBe(true);
    expect(await within(drawer).findByText("Live WS reply")).toBeInTheDocument();
  });

  it("renders attachments (photo grid +N, video, audio, file chip, quarantined) and GIFs (alone and with text) in thread parent and replies", async () => {
    const gifUrl = "https://media.example.com/thread.gif?x=1";
    const makeImg = (n: number) => ({
      id: `t-img-${n}`,
      fileName: `t-photo-${n}.png`,
      fileSize: 120,
      mimeType: "image/png",
      url: `/api/v1/storage/files/ws-1--t-photo-${n}.png`,
      thumbnailUrl: null,
      quarantineStatus: "clean" as const,
      createdAt: "2026-11-28T10:00:00.000Z",
    });

    const parentWithMedia = {
      ...INITIAL_MESSAGES[0]!,
      body: `Parent caption\n${gifUrl}`,
      attachments: Array.from({ length: 8 }, (_, i) => makeImg(i + 1)),
      replyCount: 2,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        const u = String(url);
        if (u === "/api/v1/workspaces") {
          return makeJsonResponse({ workspaces: [WORKSPACE_FIXTURE] });
        }
        if (u === `/api/v1/workspaces/${WS_ID}/channels`) {
          return makeJsonResponse({ channels: [CHANNEL_FIXTURE] });
        }
        if (u === `/api/v1/workspaces/${WS_ID}/members`) {
          return makeJsonResponse({
            members: [
              {
                id: USER_1.id,
                displayName: USER_1.displayName,
                role: "member",
                joinedAt: "2026-11-01",
              },
            ],
          });
        }
        if (u === `/api/v1/workspaces/${WS_ID}/presence`) {
          return makeJsonResponse({ online: [USER_1.id] });
        }
        if (u.endsWith(`/workspaces/${WS_ID}/channels/${CH_ID}/messages?limit=50`)) {
          return makeJsonResponse({
            messages: [parentWithMedia],
            nextCursor: null,
            lastSeenSeq: 1,
          });
        }
        if (u.includes(`/messages/${MSG_PARENT_1}/thread`)) {
          return makeJsonResponse({
            parentMessage: parentWithMedia,
            replies: [
              {
                ...INITIAL_MESSAGES[0]!,
                id: "r-media",
                parentId: MSG_PARENT_1,
                body: "",
                attachments: [
                  {
                    id: "r-vid",
                    fileName: "reply.mp4",
                    fileSize: 2048,
                    mimeType: "video/mp4",
                    url: "/api/v1/storage/files/ws-1--reply.mp4",
                    thumbnailUrl: null,
                    quarantineStatus: "clean",
                    createdAt: "2026-11-28T10:01:00.000Z",
                  },
                  {
                    id: "r-aud",
                    fileName: "reply.mp3",
                    fileSize: 1024,
                    mimeType: "audio/mpeg",
                    url: "/api/v1/storage/files/ws-1--reply.mp3",
                    thumbnailUrl: null,
                    quarantineStatus: "clean",
                    createdAt: "2026-11-28T10:01:00.000Z",
                  },
                  {
                    id: "r-doc",
                    fileName: "reply.pdf",
                    fileSize: 512,
                    mimeType: "application/pdf",
                    url: "/api/v1/storage/files/ws-1--reply.pdf",
                    thumbnailUrl: null,
                    quarantineStatus: "clean",
                    createdAt: "2026-11-28T10:01:00.000Z",
                  },
                  {
                    id: "r-inf",
                    fileName: "evil.html",
                    fileSize: 64,
                    mimeType: "text/html",
                    url: "/api/v1/storage/files/ws-1--evil.html",
                    thumbnailUrl: null,
                    quarantineStatus: "infected",
                    createdAt: "2026-11-28T10:01:00.000Z",
                  },
                ],
              },
              {
                ...INITIAL_MESSAGES[0]!,
                id: "r-gif-only",
                parentId: MSG_PARENT_1,
                body: gifUrl,
                attachments: [],
              },
            ],
            nextCursor: null,
          });
        }
        return makeJsonResponse({});
      }),
    );

    renderShell();
    fireEvent.click(await screen.findByTestId(`thread-reply-pill-${MSG_PARENT_1}`));

    const drawer = await screen.findByTestId("thread-drawer");
    const grid = await within(drawer).findByTestId("attachment-image-grid");
    expect(grid.querySelectorAll('[data-testid="attachment-image"]')).toHaveLength(6);

    const moreBtn = within(drawer).getByTestId("attachment-image-more");
    expect(moreBtn).toHaveTextContent("+2");
    fireEvent.click(moreBtn);
    await waitFor(() => {
      expect(grid.querySelectorAll('[data-testid="attachment-image"]')).toHaveLength(8);
    });

    expect(within(drawer).getByTestId("attachment-video")).toBeInTheDocument();
    expect(within(drawer).getByTestId("attachment-audio")).toBeInTheDocument();
    expect(within(drawer).getByTestId("attachment-file-card")).toHaveTextContent("reply.pdf");
    expect(within(drawer).getByTestId("attachment-quarantined")).toHaveTextContent(
      "Quarantined (blocked)",
    );
    expect(within(drawer).getAllByAltText("GIF preview")).toHaveLength(2);
    expect(within(drawer).getByText("Parent caption")).toBeInTheDocument();
  });

  it("counts own thread reply once whether live WS event arrives before or after postMessage resolves", async () => {
    let resolvePost!: (res: Response) => void;
    let replySeq = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string, init?: RequestInit) => {
        const u = String(url);
        const method = init?.method ?? "GET";
        if (u === "/api/v1/workspaces") {
          return Promise.resolve(makeJsonResponse({ workspaces: [WORKSPACE_FIXTURE] }));
        }
        if (u === `/api/v1/workspaces/${WS_ID}/channels`) {
          return Promise.resolve(makeJsonResponse({ channels: [CHANNEL_FIXTURE] }));
        }
        if (u === `/api/v1/workspaces/${WS_ID}/members`) {
          return Promise.resolve(
            makeJsonResponse({
              members: [
                {
                  id: USER_1.id,
                  displayName: USER_1.displayName,
                  role: "member",
                  joinedAt: "2026-11-01",
                },
              ],
            }),
          );
        }
        if (u === `/api/v1/workspaces/${WS_ID}/presence`) {
          return Promise.resolve(makeJsonResponse({ online: [USER_1.id] }));
        }
        if (u.includes(`/messages/${MSG_PARENT_2}/thread`)) {
          return Promise.resolve(
            makeJsonResponse({
              parentMessage: { ...INITIAL_MESSAGES[1]!, replyCount: 0 },
              replies: [],
              nextCursor: null,
            }),
          );
        }
        if (u.includes(`/channels/${CH_ID}/messages`) && method === "GET") {
          return Promise.resolve(
            makeJsonResponse({
              messages: [{ ...INITIAL_MESSAGES[1]!, replyCount: 0 }],
              hasMore: false,
            }),
          );
        }
        if (u.endsWith(`/workspaces/${WS_ID}/channels/${CH_ID}/messages`) && method === "POST") {
          replySeq += 1;
          return new Promise<Response>((resolve) => {
            resolvePost = resolve;
          });
        }
        return Promise.resolve(makeJsonResponse({}));
      }),
    );

    renderShell();
    await screen.findByText("Message without replies yet");
    fireEvent.click(screen.getByRole("button", { name: "Reply in thread" }));
    const drawer = await screen.findByTestId("thread-drawer");
    await within(drawer).findByText("No replies yet. Start the thread below.");
    const replyBox = within(drawer).getByLabelText("Reply in thread");

    // Case A: live WS event arrives BEFORE postMessage resolves
    fireEvent.change(replyBox, { target: { value: "First reply" } });
    fireEvent.click(within(drawer).getByRole("button", { name: "Send message" }));

    const reply1 = {
      ...INITIAL_MESSAGES[1]!,
      id: "reply-ws-first",
      parentId: MSG_PARENT_2,
      body: "First reply",
      replyCount: 0,
      createdAt: "2026-11-29T07:01:00.000Z",
    };

    handleRealtimeFrame({
      v: 1,
      type: "message.thread_reply",
      workspaceId: WS_ID,
      channelId: CH_ID,
      ts: reply1.createdAt,
      data: {
        parentId: MSG_PARENT_2,
        replyCount: 1,
        lastReplyAt: reply1.createdAt,
        reply: reply1,
      },
    });

    resolvePost(makeJsonResponse({ message: reply1 }, 201));

    await waitFor(() => {
      expect(screen.getByTestId(`thread-reply-pill-${MSG_PARENT_2}`)).toHaveTextContent("1 reply");
    });
    expect(within(drawer).getByText("1 reply")).toBeInTheDocument();

    // Case B: postMessage resolves BEFORE live WS event arrives (even without replyCount in WS)
    fireEvent.change(replyBox, { target: { value: "Second reply" } });
    fireEvent.click(within(drawer).getByRole("button", { name: "Send message" }));

    const reply2 = {
      ...INITIAL_MESSAGES[1]!,
      id: `reply-http-first-${replySeq}`,
      parentId: MSG_PARENT_2,
      body: "Second reply",
      replyCount: 0,
      createdAt: "2026-11-29T07:02:00.000Z",
    };
    resolvePost(makeJsonResponse({ message: reply2 }, 201));

    await waitFor(() => {
      expect(screen.getByTestId(`thread-reply-pill-${MSG_PARENT_2}`)).toHaveTextContent(
        "2 replies",
      );
    });

    handleRealtimeFrame({
      v: 1,
      type: "message.thread_reply",
      workspaceId: WS_ID,
      channelId: CH_ID,
      ts: reply2.createdAt,
      data: {
        parentId: MSG_PARENT_2,
        lastReplyAt: reply2.createdAt,
        reply: reply2,
      },
    });

    expect(screen.getByTestId(`thread-reply-pill-${MSG_PARENT_2}`)).toHaveTextContent("2 replies");
    expect(within(drawer).getByText("2 replies")).toBeInTheDocument();
  });
});
