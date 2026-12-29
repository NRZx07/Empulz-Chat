import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { MessageComposer } from "../components/messages/message-composer";
import { ChannelArea } from "../components/workspace/channel-area";
import { ThreadDrawer } from "../components/chat/thread-drawer";
import { useGlobalFileDropGuard } from "../lib/file-drop";
import { queryClient } from "../lib/query-client";
import type { ChannelDto } from "../lib/workspace-api";
import { useAuthStore } from "../stores/auth";
import { useRealtimeStore } from "../stores/realtime";
import { useUiStore } from "../stores/ui";

const USER_1 = {
  id: "u-1",
  email: "alice@example.com",
  displayName: "Alice Tester",
  avatarUrl: null,
};

const BASE_CHANNEL: ChannelDto = {
  id: "ch-1",
  workspaceId: "ws-1",
  type: "public",
  name: "general",
  topic: "General chat",
  createdBy: "u-1",
  archivedAt: null,
  createdAt: "2026-11-28T09:00:00.000Z",
  isMember: true,
};

function makeJsonResponse(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => data,
  } as Response;
}

function mockAttachmentUploadFetch() {
  let seq = 0;
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
    const method = init?.method ?? "GET";

    if (url.endsWith("/workspaces/ws-1/channels/ch-1/messages?limit=50")) {
      return makeJsonResponse({ messages: [], nextCursor: null, lastSeenSeq: 1 });
    }
    if (url.includes("/threads/") && method === "GET") {
      return makeJsonResponse({
        parentMessage: {
          id: "msg-parent",
          channelId: "ch-1",
          authorId: "u-1",
          author: { displayName: "Alice Tester" },
          kind: "user",
          body: "Root message",
          createdAt: "2026-11-28T10:00:00.000Z",
          editedAt: null,
          deletedAt: null,
          reactions: [],
          mentions: [],
          attachments: [],
          unfurls: [],
        },
        replies: [],
        nextCursor: null,
      });
    }
    if (url.endsWith("/workspaces/ws-1/attachments/presign") && method === "POST") {
      seq += 1;
      const body = JSON.parse(String(init?.body ?? "{}")) as { fileName: string; mimeType: string };
      return makeJsonResponse({
        data: {
          attachmentId: `att-${seq}`,
          uploadUrl: `/api/v1/storage/upload/tok-${seq}`,
          storageKey: `ws-1--${seq}--${body.fileName}`,
        },
      });
    }
    if (url.includes("/storage/upload/tok-") && method === "PUT") {
      return new Response(null, { status: 200 });
    }
    const completeMatch = /\/attachments\/(att-\d+)\/complete$/.exec(url);
    if (completeMatch && method === "POST") {
      const id = completeMatch[1]!;
      return makeJsonResponse({
        data: {
          attachment: {
            id,
            fileName: `file-${id}.png`,
            fileSize: 100,
            mimeType: "image/png",
            url: `/api/v1/storage/files/ws-1--${id}.png`,
            thumbnailUrl: null,
            quarantineStatus: "clean",
            createdAt: "2026-11-28T10:00:00.000Z",
          },
        },
      });
    }
    return makeJsonResponse({});
  });
}

function createClipboardEvent(opts: {
  files?: File[];
  plain?: string;
  html?: string;
}): ClipboardEvent {
  const evt = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
  const files = opts.files ?? [];
  const dataMap: Record<string, string> = {
    "text/plain": opts.plain ?? "",
    "text/html": opts.html ?? "",
  };
  Object.defineProperty(evt, "clipboardData", {
    value: {
      files,
      types: [
        ...(files.length > 0 ? ["Files"] : []),
        ...(opts.plain ? ["text/plain"] : []),
        ...(opts.html ? ["text/html"] : []),
      ],
      getData: (type: string) => dataMap[type] ?? "",
    },
  });
  return evt;
}

function createFileDragEvent(
  type: string,
  opts: { files?: File[]; types?: string[]; isDirectory?: boolean } = {},
) {
  const evt = new Event(type, { bubbles: true, cancelable: true }) as DragEvent;
  const files = opts.files ?? [];
  const types = opts.types ?? ["Files"];
  const items = opts.isDirectory
    ? [
        {
          kind: "file",
          webkitGetAsEntry: () => ({ isDirectory: true }),
        },
      ]
    : files.map((file) => ({
        kind: "file",
        webkitGetAsEntry: () => ({ isDirectory: false }),
        getAsFile: () => file,
      }));
  Object.defineProperty(evt, "dataTransfer", {
    value: {
      files,
      types,
      items,
    },
  });
  return evt;
}

function renderChannelArea(channel = BASE_CHANNEL) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ChannelArea
          workspaceId="ws-1"
          channel={channel}
          myRole="member"
          currentUserId={USER_1.id}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Paste and Drag-and-Drop Attachments", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient.clear();
    useAuthStore.setState({
      status: "authed",
      user: USER_1,
      accessToken: "mem-token",
    });
    useUiStore.setState({
      sidebarOpen: true,
      drawerOpen: false,
      toast: null,
      pendingInviteToken: null,
    });
    useRealtimeStore.setState({ status: "open", reconnectSeq: 0 });
  });

  it("handles clipboard paste rules: image only, image+html, Finder file+name, Excel text+html+image, text only, and sequential pastes", async () => {
    const fetchSpy = mockAttachmentUploadFetch();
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
        onSendMessage={() => {}}
      />,
    );

    const textbox = screen.getByRole("textbox", { name: "Message #general" });

    // 1. Image only -> attaches
    const img1 = new File(["img1"], "clip1.png", { type: "image/png" });
    const paste1 = createClipboardEvent({ files: [img1] });
    textbox.dispatchEvent(paste1);
    expect(paste1.defaultPrevented).toBe(true);
    await screen.findByText("clip1.png");

    // 2. Second image pasted sequentially -> keeps both (latest handleFilesSelected)
    const img2 = new File(["img2"], "clip2.png", { type: "image/png" });
    const paste2 = createClipboardEvent({ files: [img2] });
    textbox.dispatchEvent(paste2);
    expect(paste2.defaultPrevented).toBe(true);
    await screen.findByText("clip2.png");
    expect(screen.getByText("clip1.png")).toBeInTheDocument();

    // 3. Image + text/html (no text/plain) -> attaches
    const img3 = new File(["img3"], "web-img.png", { type: "image/png" });
    const paste3 = createClipboardEvent({
      files: [img3],
      html: '<img src="https://example.com/a.png" />',
    });
    textbox.dispatchEvent(paste3);
    expect(paste3.defaultPrevented).toBe(true);
    await screen.findByText("web-img.png");

    // 4. Finder-style file + text/plain filename (no text/html) -> attaches, does not type filename
    const pdf = new File(["%PDF"], "notes.pdf", { type: "application/pdf" });
    const paste4 = createClipboardEvent({ files: [pdf], plain: "notes.pdf" });
    textbox.dispatchEvent(paste4);
    expect(paste4.defaultPrevented).toBe(true);
    await screen.findByText("notes.pdf");

    // 5. Excel-style text/plain + text/html + image -> text wins, image is NOT attached
    const callsBeforeExcel = fetchSpy.mock.calls.filter(([u]) =>
      String(u).includes("/attachments/presign"),
    ).length;
    const excelImg = new File(["img"], "excel-snap.png", { type: "image/png" });
    const paste5 = createClipboardEvent({
      files: [excelImg],
      plain: "A1\tB1",
      html: "<table><tr><td>A1</td><td>B1</td></tr></table>",
    });
    textbox.dispatchEvent(paste5);
    expect(screen.queryByText("excel-snap.png")).not.toBeInTheDocument();
    const callsAfterExcel = fetchSpy.mock.calls.filter(([u]) =>
      String(u).includes("/attachments/presign"),
    ).length;
    expect(callsAfterExcel).toBe(callsBeforeExcel);

    // 6. Text only -> normal paste (no upload)
    const paste6 = createClipboardEvent({ plain: "hello world" });
    textbox.dispatchEvent(paste6);
    expect(
      fetchSpy.mock.calls.filter(([u]) => String(u).includes("/attachments/presign")).length,
    ).toBe(callsBeforeExcel);
  });

  it("attaches on window paste when channel is open and focus is not in an input/editor/dialog, and cleans up on unmount", async () => {
    mockAttachmentUploadFetch();
    const { unmount } = renderChannelArea();

    await screen.findByRole("textbox", { name: "Message #general" });

    // Paste on document.body (outside input/contenteditable) -> attaches
    const img = new File(["img"], "nofocus.png", { type: "image/png" });
    const pasteEvt = createClipboardEvent({ files: [img] });
    window.dispatchEvent(pasteEvt);
    expect(pasteEvt.defaultPrevented).toBe(true);
    await screen.findByText("nofocus.png");

    // Unmount removes listener
    unmount();
    const afterUnmount = createClipboardEvent({
      files: [new File(["img"], "after.png", { type: "image/png" })],
    });
    window.dispatchEvent(afterUnmount);
    expect(afterUnmount.defaultPrevented).toBe(false);
  });

  it("drops files on message area, composer, and thread once each, shows/hides overlay, and rejects folders or >5 files", async () => {
    const fetchSpy = mockAttachmentUploadFetch();
    renderChannelArea();

    const mainEl = await screen.findByRole("main");
    const composerBox = screen.getByRole("textbox", { name: "Message #general" });

    // Drag over shows overlay, Escape hides it
    fireEvent(mainEl, createFileDragEvent("dragenter", { types: ["Files"] }));
    expect(screen.getByTestId("file-drop-overlay")).toHaveTextContent("Drop files to attach");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("file-drop-overlay")).not.toBeInTheDocument();

    // Non-Files drag (e.g. text) does not show overlay
    fireEvent(mainEl, createFileDragEvent("dragenter", { types: ["text/plain"] }));
    expect(screen.queryByTestId("file-drop-overlay")).not.toBeInTheDocument();

    // Drop on message area attaches once
    const f1 = new File(["a"], "area.png", { type: "image/png" });
    fireEvent(mainEl, createFileDragEvent("drop", { files: [f1] }));
    await screen.findByText("area.png");
    expect(
      fetchSpy.mock.calls.filter(([u]) => String(u).includes("/attachments/presign")),
    ).toHaveLength(1);

    // Drop on composer attaches once (not twice)
    const f2 = new File(["b"], "comp.png", { type: "image/png" });
    fireEvent(composerBox, createFileDragEvent("drop", { files: [f2] }));
    await screen.findByText("comp.png");
    expect(
      fetchSpy.mock.calls.filter(([u]) => String(u).includes("/attachments/presign")),
    ).toHaveLength(2);

    // Drop folder -> shows notice and does not upload
    fireEvent(mainEl, createFileDragEvent("drop", { isDirectory: true }));
    expect(await screen.findByText("Folders can't be attached")).toBeInTheDocument();
    expect(
      fetchSpy.mock.calls.filter(([u]) => String(u).includes("/attachments/presign")),
    ).toHaveLength(2);

    // Drop > 15 files (17 total) -> enforces 15-file cap (2 already attached, 13 added)
    const batch = Array.from(
      { length: 15 },
      (_, i) => new File(["x"], `batch-${i}.png`, { type: "image/png" }),
    );
    fireEvent(mainEl, createFileDragEvent("drop", { files: batch }));
    await waitFor(() => {
      expect(screen.getByText(/Only the first 13 file\(s\) were added/i)).toBeInTheDocument();
    });
    expect(
      fetchSpy.mock.calls.filter(([u]) => String(u).includes("/attachments/presign")),
    ).toHaveLength(15);
    expect(screen.getByTestId("pending-attachments-count")).toHaveTextContent("15/15");
  });

  it("pasting 17 files adds the first 15 with the notice", async () => {
    const fetchSpy = mockAttachmentUploadFetch();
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
        onSendMessage={() => {}}
      />,
    );

    const textbox = screen.getByRole("textbox", { name: "Message #general" });
    const seventeen = Array.from(
      { length: 17 },
      (_, i) => new File(["x"], `paste-${i}.png`, { type: "image/png" }),
    );
    textbox.dispatchEvent(createClipboardEvent({ files: seventeen }));

    expect(
      await screen.findByText(/Only the first 15 file\(s\) were added \(max 15\)/i),
    ).toBeInTheDocument();
    expect(screen.getByTestId("pending-attachments-count")).toHaveTextContent("15/15");
    expect(
      fetchSpy.mock.calls.filter(([u]) => String(u).includes("/attachments/presign")),
    ).toHaveLength(15);
  });

  it("drops files on thread drawer into thread composer only", async () => {
    const fetchSpy = mockAttachmentUploadFetch();
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ThreadDrawer
            workspaceId="ws-1"
            channel={BASE_CHANNEL}
            parentId="msg-parent"
            currentUserId={USER_1.id}
            members={[]}
            onClose={() => {}}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const drawer = await screen.findByTestId("thread-drawer");
    fireEvent(drawer, createFileDragEvent("dragenter", { types: ["Files"] }));
    expect(screen.getByTestId("file-drop-overlay")).toHaveTextContent("Drop files to attach");

    const f = new File(["t"], "thread-file.png", { type: "image/png" });
    fireEvent(drawer, createFileDragEvent("drop", { files: [f] }));
    await screen.findByText("thread-file.png");
    expect(
      fetchSpy.mock.calls.filter(([u]) => String(u).includes("/attachments/presign")),
    ).toHaveLength(1);
  });

  it("prevents browser file navigation when dropping elsewhere in the app", () => {
    function OutsideApp() {
      useGlobalFileDropGuard();
      return <div data-testid="outside">Outside</div>;
    }
    render(<OutsideApp />);

    const fileEvt = createFileDragEvent("drop", {
      files: [new File(["x"], "outside.png", { type: "image/png" })],
    });
    window.dispatchEvent(fileEvt);
    expect(fileEvt.defaultPrevented).toBe(true);

    const textEvt = createFileDragEvent("drop", { types: ["text/plain"] });
    window.dispatchEvent(textEvt);
    expect(textEvt.defaultPrevented).toBe(false);
  });

  it("does not attach or upload on paste or drop in edit mode", () => {
    const fetchSpy = mockAttachmentUploadFetch();
    render(
      <MessageComposer
        mode="edit"
        workspaceId="ws-1"
        channelName="general"
        initialBody="Existing text"
        isArchived={false}
        isMember={true}
        isJoining={false}
        members={[]}
        typingNames={[]}
        onJoinChannel={async () => {}}
        onSendMessage={() => {}}
        onSaveEdit={() => {}}
      />,
    );

    const textbox = screen.getByRole("textbox", { name: "Message #general" });
    const img = new File(["x"], "edit.png", { type: "image/png" });
    const pasteEvt = createClipboardEvent({ files: [img] });
    textbox.dispatchEvent(pasteEvt);
    expect(pasteEvt.defaultPrevented).toBe(true);

    const dropEvt = createFileDragEvent("drop", { files: [img] });
    textbox.dispatchEvent(dropEvt);

    expect(screen.queryByText("edit.png")).not.toBeInTheDocument();
    expect(
      fetchSpy.mock.calls.filter(([u]) => String(u).includes("/attachments/presign")),
    ).toHaveLength(0);
  });

  it("shows no overlay and attaches nothing when posting is not allowed (archived channel)", async () => {
    const fetchSpy = mockAttachmentUploadFetch();
    renderChannelArea({
      ...BASE_CHANNEL,
      archivedAt: "2026-11-29T00:00:00.000Z",
    });

    const mainEl = await screen.findByRole("main");
    fireEvent(mainEl, createFileDragEvent("dragenter", { types: ["Files"] }));
    expect(screen.queryByTestId("file-drop-overlay")).not.toBeInTheDocument();

    const f = new File(["x"], "archived.png", { type: "image/png" });
    fireEvent(mainEl, createFileDragEvent("drop", { files: [f] }));
    expect(screen.queryByText("archived.png")).not.toBeInTheDocument();
    expect(
      fetchSpy.mock.calls.filter(([u]) => String(u).includes("/attachments/presign")),
    ).toHaveLength(0);
  });
});
