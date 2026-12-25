import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import type * as SimpleWebAuthnBrowser from "@simplewebauthn/browser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addOptimisticMessage,
  mergePage,
  reconcileFetchedCache,
  resolveOptimisticMessage,
  type MessageDto,
} from "../lib/message-cache";
import { MessageList } from "../components/messages/message-list";
import { ChannelArea } from "../components/workspace/channel-area";
import { OnboardingView } from "../views/onboarding-view";
import { WorkspaceShell } from "../views/workspace-shell";
import { useAuthStore } from "../stores/auth";
import { useUiStore } from "../stores/ui";

const mockBrowserSupportsWebAuthn = vi.fn(() => true);
const mockStartRegistration = vi.fn();

vi.mock("@simplewebauthn/browser", async (importOriginal) => {
  const actual = await importOriginal<typeof SimpleWebAuthnBrowser>();
  return {
    ...actual,
    browserSupportsWebAuthn: () => mockBrowserSupportsWebAuthn(),
    startRegistration: (...args: unknown[]) => mockStartRegistration(...args),
  };
});

function makeMsg(overrides: Partial<MessageDto> = {}): MessageDto {
  return {
    id: "01936b8e-7c00-7000-8000-000000000001",
    channelId: "ch-1",
    authorId: "u-1",
    author: { displayName: "Alice" },
    kind: "user",
    body: "Hello world",
    createdAt: "2026-11-28T10:00:00.000Z",
    editedAt: null,
    deletedAt: null,
    reactions: [],
    mentions: [],
    ...overrides,
  };
}

function makeJsonResponse(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => data,
  } as Response;
}

describe("Task A: reconcileFetchedCache & MessageList sending stability", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps a send confirmed while a catch-up/fetch is in flight", () => {
    const clientMsgId = "client-1";
    const snapshot = addOptimisticMessage(mergePage(undefined, [makeMsg()]), {
      clientMsgId,
      channelId: "ch-1",
      authorId: "u-1",
      authorDisplayName: "Alice",
      body: "In flight send",
    });

    const confirmed = makeMsg({
      id: "01936b8e-7c00-7000-8000-000000000002",
      seq: 2,
      clientMsgId,
      body: "In flight send",
    });
    const latest = resolveOptimisticMessage(snapshot, clientMsgId, confirmed);
    // Stale fetch result only had the initial message
    const fetched = mergePage(snapshot, [makeMsg()], { replaceAll: true });

    const reconciled = reconcileFetchedCache(snapshot, latest, fetched);
    expect(reconciled.messages.some((m) => m.optimisticStatus === "pending")).toBe(false);
    expect(reconciled.messages.map((m) => m.id)).toContain(confirmed.id);
    expect(reconciled.lastSeenSeq).toBe(2);
  });

  it("keeps a realtime message arriving during a fetch and a new pending message", () => {
    const m1 = makeMsg({ id: "01936b8e-7c00-7000-8000-000000000001", seq: 1 });
    const snapshot = mergePage(undefined, [m1]);

    const arrivedDuringFetch = makeMsg({
      id: "01936b8e-7c00-7000-8000-000000000003",
      seq: 3,
      body: "Realtime arrival",
    });
    let latest = mergePage(snapshot, [arrivedDuringFetch]);
    latest = addOptimisticMessage(latest, {
      clientMsgId: "pending-new",
      channelId: "ch-1",
      authorId: "u-1",
      authorDisplayName: "Alice",
      body: "Brand new pending",
    });

    const fetched = mergePage(snapshot, [m1], { replaceAll: true });
    const reconciled = reconcileFetchedCache(snapshot, latest, fetched);

    expect(reconciled.messages.map((m) => m.body)).toEqual([
      "Hello world",
      "Realtime arrival",
      "Brand new pending",
    ]);
  });

  it("shows sending... only after 1s delay and keeps photo element stable across confirmation", async () => {
    vi.useFakeTimers();
    const baseTime = new Date("2026-12-25T10:00:00.000Z");
    vi.setSystemTime(baseTime);

    const clientMsgId = "photo-client-1";
    const att = {
      id: "att-1",
      fileName: "photo.png",
      mimeType: "image/png",
      fileSize: 1024,
      url: "/api/v1/storage/files/photo.png",
      thumbnailUrl: "/api/v1/storage/files/photo-thumb.webp",
      quarantineStatus: "clean" as const,
      createdAt: baseTime.toISOString(),
    };

    const pendingMsg = addOptimisticMessage(undefined, {
      clientMsgId,
      channelId: "ch-1",
      authorId: "u-1",
      authorDisplayName: "Alice",
      body: "",
      attachments: [att],
      createdAt: baseTime.toISOString(),
    }).messages[0]!;

    const { rerender } = render(
      <MessageList
        workspaceId="ws-1"
        messages={[pendingMsg]}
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
        onRetryLoad={vi.fn()}
        onLoadOlder={vi.fn()}
        onRetrySend={vi.fn()}
        onDiscardPending={vi.fn()}
        onSaveEdit={vi.fn()}
        onDeleteMessage={vi.fn()}
        onToggleReaction={vi.fn()}
      />,
    );

    // Not shown immediately
    expect(screen.queryByText("sending...")).not.toBeInTheDocument();
    const imgBefore = screen.getByTestId("attachment-image");

    // Shown after > 1s
    await act(async () => {
      vi.advanceTimersByTime(1100);
    });
    expect(screen.getByText("sending...")).toBeInTheDocument();

    // Confirmed message replaces optimistic id but keeps clientMsgId + attachment
    const confirmedMsg = makeMsg({
      id: "01936b8e-7c00-7000-8000-000000000099",
      clientMsgId,
      body: "",
      attachments: [att],
      createdAt: baseTime.toISOString(),
    });
    rerender(
      <MessageList
        workspaceId="ws-1"
        messages={[confirmedMsg]}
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
        onRetryLoad={vi.fn()}
        onLoadOlder={vi.fn()}
        onRetrySend={vi.fn()}
        onDiscardPending={vi.fn()}
        onSaveEdit={vi.fn()}
        onDeleteMessage={vi.fn()}
        onToggleReaction={vi.fn()}
      />,
    );

    expect(screen.queryByText("sending...")).not.toBeInTheDocument();
    const imgAfter = screen.getByTestId("attachment-image");
    expect(imgAfter).toBe(imgBefore);
  });

  it("does not start a new catch-up on every ChannelArea re-render", async () => {
    let eventsFetchCount = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/events")) {
          eventsFetchCount += 1;
          return makeJsonResponse({ events: [], lastSeenSeq: 1 });
        }
        if (url.includes("/messages")) {
          return makeJsonResponse({ messages: [makeMsg({ seq: 1 })], hasMore: false });
        }
        return makeJsonResponse({ items: [], members: [], pins: [] });
      }),
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(["messages", "ws-1", "ch-1"], {
      messages: [makeMsg({ seq: 1 })],
      hasMore: false,
      lastSeenSeq: 1,
    });

    const channel = {
      id: "ch-1",
      workspaceId: "ws-1",
      name: "general",
      type: "public" as const,
      topic: null,
      isPrivate: false,
      isMember: true,
      archivedAt: null,
      createdBy: "u-1",
      createdAt: "2026-11-28T10:00:00.000Z",
    };

    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ChannelArea workspaceId="ws-1" channel={channel} myRole="member" currentUserId="u-1" />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(eventsFetchCount).toBe(1);
    });

    rerender(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ChannelArea workspaceId="ws-1" channel={channel} myRole="member" currentUserId="u-1" />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(eventsFetchCount).toBe(1);
  });
});

describe("Task B: Passkey offer after joining", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBrowserSupportsWebAuthn.mockReturnValue(true);
    useAuthStore.setState({
      status: "authed",
      accessToken: "tok-1",
      user: {
        id: "u-1",
        email: "alice@example.com",
        displayName: "Alice",
        avatarUrl: null,
        emailVerified: true,
      },
    });
    useUiStore.setState({ toast: null, mainNavFilter: "channel" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubWorkspaceFetch(passkeys: Array<{ id: string }> = []) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/team-codes/redeem") && init?.method === "POST") {
          return makeJsonResponse({
            workspaceId: "ws-1",
            welcomeChannelId: "ch-1",
            role: "member",
            team: null,
          });
        }
        if (url.endsWith("/auth/passkeys") && (!init?.method || init.method === "GET")) {
          return makeJsonResponse({ passkeys });
        }
        if (url.endsWith("/auth/passkeys/register-options")) {
          return makeJsonResponse({ challenge: "c-1" });
        }
        if (url.endsWith("/auth/passkeys/register-verify")) {
          return makeJsonResponse({
            ok: true,
            passkey: {
              id: "pk-1",
              credentialId: "cred-1",
              name: "MacBook Touch ID",
              createdAt: "2026-12-25T10:00:00.000Z",
              lastUsedAt: null,
            },
          });
        }
        if (url.endsWith("/workspaces")) {
          return makeJsonResponse({
            workspaces: [{ id: "ws-1", name: "Acme", slug: "acme", role: "member" }],
          });
        }
        if (url.endsWith("/workspaces/ws-1/channels")) {
          return makeJsonResponse({
            channels: [
              {
                id: "ch-1",
                workspaceId: "ws-1",
                name: "general",
                type: "public",
                topic: null,
                isPrivate: false,
                isMember: true,
                archivedAt: null,
                createdBy: "u-1",
                createdAt: "2026-11-28T10:00:00.000Z",
              },
            ],
          });
        }
        if (url.includes("/messages")) {
          return makeJsonResponse({ messages: [], hasMore: false });
        }
        return makeJsonResponse({ items: [], members: [], presence: {} });
      }),
    );
  }

  function renderJoinFlow(initialEntry: string | { pathname: string; state?: unknown }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/onboarding" element={<OnboardingView />} />
            <Route path="/w/:workspaceId" element={<WorkspaceShell />} />
            <Route path="/w/:workspaceId/c/:channelId" element={<WorkspaceShell />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("shows passkey offer after team code join and Skip closes it with Profile hint", async () => {
    stubWorkspaceFetch([]);
    renderJoinFlow("/onboarding");

    const codeInput = await screen.findByLabelText(/team code/i, { selector: "input" });
    fireEvent.change(codeInput, { target: { value: "ACME-9999" } });
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));

    await waitFor(() => {
      expect(screen.getByText("Sign in faster next time")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Create passkey" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => {
      expect(screen.queryByText("Sign in faster next time")).not.toBeInTheDocument();
    });
    expect(useUiStore.getState().toast?.message).toMatch(/profile/i);
  });

  it("does not show passkey offer when WebAuthn is unsupported or passkey already exists", async () => {
    mockBrowserSupportsWebAuthn.mockReturnValue(false);
    stubWorkspaceFetch([]);
    renderJoinFlow({ pathname: "/w/ws-1/c/ch-1", state: { offerPasskey: true } });

    await waitFor(() => {
      expect(screen.queryByText("Sign in faster next time")).not.toBeInTheDocument();
    });

    mockBrowserSupportsWebAuthn.mockReturnValue(true);
    stubWorkspaceFetch([{ id: "existing-pk" }]);
    renderJoinFlow({ pathname: "/w/ws-1/c/ch-1", state: { offerPasskey: true } });

    await waitFor(() => {
      expect(screen.queryByText("Sign in faster next time")).not.toBeInTheDocument();
    });
  });

  it("keeps dialog open on passkey error, allows Skip, and shows Passkey created on success", async () => {
    stubWorkspaceFetch([]);
    mockStartRegistration.mockRejectedValueOnce(new Error("User cancelled WebAuthn"));
    renderJoinFlow({ pathname: "/w/ws-1/c/ch-1", state: { offerPasskey: true } });

    await waitFor(() => {
      expect(screen.getByText("Sign in faster next time")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Create passkey" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });
    expect(screen.getByText("Sign in faster next time")).toBeInTheDocument();

    mockStartRegistration.mockResolvedValueOnce({ id: "cred-1" });
    fireEvent.click(screen.getByRole("button", { name: "Create passkey" }));
    await waitFor(() => {
      expect(screen.queryByText("Sign in faster next time")).not.toBeInTheDocument();
    });
    expect(useUiStore.getState().toast?.message).toBe("Passkey created");
  });

  it("does not show passkey offer on refresh (no offerPasskey state)", async () => {
    stubWorkspaceFetch([]);
    renderJoinFlow("/w/ws-1/c/ch-1");

    await waitFor(() => {
      expect(screen.queryByText("Sign in faster next time")).not.toBeInTheDocument();
    });
  });
});
