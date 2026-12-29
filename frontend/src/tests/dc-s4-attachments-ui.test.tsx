import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { resetUndoSendStoreForTests, setUndoSendDelayMsForTests } from "../lib/undo-send";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { ChannelArea } from "../components/workspace/channel-area";
import { messageKeys, type MessageDto } from "../lib/message-cache";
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

function makeMessage(overrides: Partial<MessageDto> = {}): MessageDto {
  return {
    id: "01936b8e-7c00-7000-8000-000000000001",
    channelId: "ch-1",
    authorId: "u-1",
    author: { displayName: "Alice Tester" },
    kind: "user",
    body: "Initial message",
    createdAt: "2026-11-28T10:00:00.000Z",
    editedAt: null,
    deletedAt: null,
    reactions: [],
    mentions: [],
    attachments: [],
    unfurls: [],
    ...overrides,
  };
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

describe("DC-S4b File & Image Attachments Web UI Tests", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient.clear();
    resetUndoSendStoreForTests();
    setUndoSendDelayMsForTests(0);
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
    useRealtimeStore.setState({
      status: "open",
      reconnectSeq: 0,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uploads an image and PDF via presign -> PUT -> complete, submits attachmentIds, and renders gallery/lightbox + file card", async () => {
    const initialMsg = makeMessage();
    queryClient.setQueryData(messageKeys.channel("ws-1", "ch-1"), {
      messages: [initialMsg],
      hasMore: false,
    });

    const uploadCalls: Array<{ url: string; method?: string; contentType?: string }> = [];
    let postedPayload: Record<string, unknown> | null = null;

    const fetchMock = vi
      .fn()
      .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        const method = init?.method ?? "GET";

        if (url.endsWith("/workspaces/ws-1/members")) {
          return makeJsonResponse({
            members: [{ id: USER_1.id, displayName: USER_1.displayName }],
          });
        }
        if (url.includes("/workspaces/ws-1/channels/ch-1/messages?")) {
          return makeJsonResponse({ messages: [initialMsg], hasMore: false });
        }
        if (url.endsWith("/workspaces/ws-1/channels/ch-1/read")) {
          return makeJsonResponse({ marked: true });
        }

        if (url.endsWith("/workspaces/ws-1/attachments/presign") && method === "POST") {
          const body = JSON.parse(String(init?.body ?? "{}")) as { fileName: string };
          const isImg = body.fileName.endsWith(".png");
          return makeJsonResponse(
            {
              data: {
                uploadUrl: isImg
                  ? "/api/v1/storage/upload/tok-img"
                  : "/api/v1/storage/upload/tok-pdf",
                attachmentId: isImg ? "att-img-1" : "att-pdf-1",
                storageKey: isImg ? "ws-1--1--diagram.png" : "ws-1--2--specs.pdf",
              },
            },
            201,
          );
        }

        if (url.startsWith("/api/v1/storage/upload/") && method === "PUT") {
          const headers = new Headers(init?.headers as HeadersInit | undefined);
          uploadCalls.push({
            url,
            method,
            contentType: headers.get("Content-Type") ?? undefined,
          });
          return makeJsonResponse({ data: { uploaded: true, bytesWritten: 16 } }, 200);
        }

        if (url.endsWith("/workspaces/ws-1/attachments/att-img-1/complete") && method === "POST") {
          return makeJsonResponse({
            data: {
              attachment: {
                id: "att-img-1",
                fileName: "diagram.png",
                fileSize: 2048,
                mimeType: "image/png",
                url: "/api/v1/storage/files/ws-1--1--diagram.png",
                createdAt: "2026-11-28T10:05:00.000Z",
              },
            },
          });
        }

        if (url.endsWith("/workspaces/ws-1/attachments/att-pdf-1/complete") && method === "POST") {
          return makeJsonResponse({
            data: {
              attachment: {
                id: "att-pdf-1",
                fileName: "specs.pdf",
                fileSize: 4096,
                mimeType: "application/pdf",
                url: "/api/v1/storage/files/ws-1--2--specs.pdf",
                createdAt: "2026-11-28T10:05:00.000Z",
              },
            },
          });
        }

        if (url.endsWith("/workspaces/ws-1/channels/ch-1/messages") && method === "POST") {
          postedPayload = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
          return makeJsonResponse(
            {
              message: makeMessage({
                id: "01936b8e-7c00-7000-8000-000000000002",
                clientMsgId: String(postedPayload.clientMsgId),
                body: String(postedPayload.body),
                createdAt: "2026-11-28T10:06:00.000Z",
                attachments: [
                  {
                    id: "att-img-1",
                    fileName: "diagram.png",
                    fileSize: 2048,
                    mimeType: "image/png",
                    url: "/api/v1/storage/files/ws-1--1--diagram.png",
                    createdAt: "2026-11-28T10:05:00.000Z",
                  },
                  {
                    id: "att-pdf-1",
                    fileName: "specs.pdf",
                    fileSize: 4096,
                    mimeType: "application/pdf",
                    url: "/api/v1/storage/files/ws-1--2--specs.pdf",
                    createdAt: "2026-11-28T10:05:00.000Z",
                  },
                ],
              }),
            },
            201,
          );
        }

        return makeJsonResponse({});
      });
    vi.stubGlobal("fetch", fetchMock);

    renderChannelArea();

    const attachBtn = await screen.findByTestId("attachment-button");
    expect(attachBtn).toBeEnabled();

    const fileInput = screen.getByTestId("attachment-file-input") as HTMLInputElement;
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], "diagram.png", {
      type: "image/png",
    });
    const pdfFile = new File(["%PDF-1.4 demo"], "specs.pdf", {
      type: "application/pdf",
    });

    fireEvent.change(fileInput, { target: { files: [pngFile, pdfFile] } });

    await waitFor(() => {
      expect(screen.getAllByTestId("pending-attachment-chip")).toHaveLength(2);
      expect(screen.getByLabelText("diagram.png uploaded")).toBeInTheDocument();
      expect(screen.getByLabelText("specs.pdf uploaded")).toBeInTheDocument();
    });

    expect(uploadCalls).toEqual([
      { url: "/api/v1/storage/upload/tok-img", method: "PUT", contentType: "image/png" },
      { url: "/api/v1/storage/upload/tok-pdf", method: "PUT", contentType: "application/pdf" },
    ]);

    const textarea = screen.getByLabelText("Message #general");
    fireEvent.change(textarea, { target: { value: "Here are the latest files" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(postedPayload).not.toBeNull();
      expect(postedPayload?.attachmentIds).toEqual(["att-img-1", "att-pdf-1"]);
    });

    expect(screen.queryByTestId("pending-attachments")).not.toBeInTheDocument();

    const imgEl = await screen.findByTestId("attachment-image");
    expect(imgEl.tagName).toBe("IMG");
    expect(imgEl).toHaveAttribute("src", "/api/v1/storage/files/ws-1--1--diagram.png");
    expect(imgEl).toHaveAttribute("loading", "lazy");

    const fileCard = screen.getByTestId("attachment-file-card");
    expect(fileCard).toHaveTextContent("specs.pdf");
    const downloadLink = screen.getByRole("link", { name: "Download specs.pdf" });
    expect(downloadLink).toHaveAttribute("href", "/api/v1/storage/files/ws-1--2--specs.pdf");
    expect(downloadLink).toHaveAttribute("download", "specs.pdf");

    // Clicking image opens lightbox modal
    fireEvent.click(imgEl);
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toHaveTextContent("diagram.png");
    });

    expect(fetchMock).toHaveBeenCalled();
  });

  it("allows removing a pending attachment chip before sending and rejects unsafe javascript URLs", async () => {
    const msgWithUnsafeAttachment = makeMessage({
      attachments: [
        {
          id: "att-bad-img",
          fileName: "xss.png",
          fileSize: 512,
          mimeType: "image/png",
          url: "javascript:alert(1)",
          createdAt: "2026-11-28T10:01:00.000Z",
        },
        {
          id: "att-safe-txt",
          fileName: "notes.txt",
          fileSize: 512,
          mimeType: "text/plain",
          url: "/api/v1/storage/files/ws-1--3--notes.txt",
          createdAt: "2026-11-28T10:01:00.000Z",
        },
      ],
    });
    queryClient.setQueryData(messageKeys.channel("ws-1", "ch-1"), {
      messages: [msgWithUnsafeAttachment],
      hasMore: false,
    });

    let sentBody: Record<string, unknown> | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        const method = init?.method ?? "GET";
        if (url.endsWith("/workspaces/ws-1/members")) {
          return makeJsonResponse({
            members: [{ id: USER_1.id, displayName: USER_1.displayName }],
          });
        }
        if (url.includes("/workspaces/ws-1/channels/ch-1/messages?")) {
          return makeJsonResponse({ messages: [msgWithUnsafeAttachment], hasMore: false });
        }
        if (url.endsWith("/workspaces/ws-1/attachments/presign") && method === "POST") {
          return makeJsonResponse(
            {
              data: {
                uploadUrl: "/api/v1/storage/upload/tok-txt",
                attachmentId: "att-tmp-1",
                storageKey: "ws-1--tmp--notes.txt",
              },
            },
            201,
          );
        }
        if (url.startsWith("/api/v1/storage/upload/") && method === "PUT") {
          return makeJsonResponse({ data: { uploaded: true, bytesWritten: 5 } }, 200);
        }
        if (url.endsWith("/workspaces/ws-1/attachments/att-tmp-1/complete") && method === "POST") {
          return makeJsonResponse({
            data: {
              attachment: {
                id: "att-tmp-1",
                fileName: "notes.txt",
                fileSize: 5,
                mimeType: "text/plain",
                url: "/api/v1/storage/files/ws-1--tmp--notes.txt",
                createdAt: "2026-11-28T10:05:00.000Z",
              },
            },
          });
        }
        if (url.endsWith("/workspaces/ws-1/channels/ch-1/messages") && method === "POST") {
          sentBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
          return makeJsonResponse({
            message: makeMessage({
              id: "01936b8e-7c00-7000-8000-000000000003",
              clientMsgId: String(sentBody.clientMsgId),
              body: String(sentBody.body),
              createdAt: "2026-11-28T10:07:00.000Z",
            }),
          });
        }
        return makeJsonResponse({});
      }),
    );

    renderChannelArea();

    // Unsafe javascript: image must not render
    expect(await screen.findByTestId("attachment-file-card")).toHaveTextContent("notes.txt");
    expect(screen.queryByTestId("attachment-image")).not.toBeInTheDocument();

    const fileInput = screen.getByTestId("attachment-file-input") as HTMLInputElement;
    const txtFile = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [txtFile] } });

    await waitFor(() => {
      expect(screen.getByLabelText("notes.txt uploaded")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Remove notes.txt" }));
    expect(screen.queryByTestId("pending-attachments")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Message #general"), {
      target: { value: "Plain message only" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(sentBody).not.toBeNull();
      expect(sentBody?.attachmentIds).toBeUndefined();
    });
  });

  it("sends an attachment without text, supports empty-type/video/audio/svg files, and renders safe previews only", async () => {
    let sentBody: Record<string, unknown> | null = null;
    let uploadContentType: string | null = null;
    let presignMimeType: string | null = null;

    vi.spyOn(globalThis, "fetch").mockImplementation(
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
        const method = init?.method ?? "GET";
        if (url.endsWith("/workspaces/ws-1/channels/ch-1/messages?limit=50")) {
          return makeJsonResponse({
            messages: [
              makeMessage({
                id: "01936b8e-7c00-7000-8000-000000000010",
                body: "",
                attachments: [
                  {
                    id: "att-svg",
                    fileName: "icon.svg",
                    fileSize: 100,
                    mimeType: "image/svg+xml",
                    url: "/api/v1/storage/files/ws-1--icon.svg",
                    thumbnailUrl: null,
                    quarantineStatus: "clean",
                    createdAt: "2026-11-28T10:00:00.000Z",
                  },
                  {
                    id: "att-mp4",
                    fileName: "clip.mp4",
                    fileSize: 2048,
                    mimeType: "video/mp4",
                    url: "/api/v1/storage/files/ws-1--clip.mp4",
                    thumbnailUrl: null,
                    quarantineStatus: "clean",
                    createdAt: "2026-11-28T10:00:00.000Z",
                  },
                  {
                    id: "att-mp3",
                    fileName: "song.mp3",
                    fileSize: 1024,
                    mimeType: "audio/mpeg",
                    url: "/api/v1/storage/files/ws-1--song.mp3",
                    thumbnailUrl: null,
                    quarantineStatus: "clean",
                    createdAt: "2026-11-28T10:00:00.000Z",
                  },
                ],
              }),
            ],
            nextCursor: null,
            lastSeenSeq: 1,
          });
        }
        if (url.endsWith("/workspaces/ws-1/attachments/presign") && method === "POST") {
          const parsed = JSON.parse(String(init?.body ?? "{}")) as { mimeType: string };
          presignMimeType = parsed.mimeType;
          return makeJsonResponse({
            data: {
              attachmentId: "att-noext",
              uploadUrl: "https://s3.example.test/upload-noext",
              storageKey: "ws-1--noext",
            },
          });
        }
        if (url.startsWith("https://s3.example.test/upload-noext") && method === "PUT") {
          const headers = new Headers(init?.headers);
          uploadContentType = headers.get("Content-Type");
          return new Response(null, { status: 200 });
        }
        if (url.endsWith("/workspaces/ws-1/attachments/att-noext/complete") && method === "POST") {
          return makeJsonResponse({
            data: {
              attachment: {
                id: "att-noext",
                fileName: "README",
                fileSize: 12,
                mimeType: "application/octet-stream",
                url: "/api/v1/storage/files/ws-1--noext",
                thumbnailUrl: null,
                quarantineStatus: "clean",
                createdAt: "2026-11-28T10:00:00.000Z",
              },
            },
          });
        }
        if (url.endsWith("/workspaces/ws-1/channels/ch-1/messages") && method === "POST") {
          sentBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
          return makeJsonResponse({
            message: makeMessage({
              id: "01936b8e-7c00-7000-8000-000000000011",
              clientMsgId: String(sentBody.clientMsgId),
              body: String(sentBody.body),
              attachments: [
                {
                  id: "att-noext",
                  fileName: "README",
                  fileSize: 12,
                  mimeType: "application/octet-stream",
                  url: "/api/v1/storage/files/ws-1--noext",
                  thumbnailUrl: null,
                  quarantineStatus: "clean",
                  createdAt: "2026-11-28T10:00:00.000Z",
                },
              ],
            }),
          });
        }
        return makeJsonResponse({});
      }),
    );

    renderChannelArea();

    // SVG must render as a file chip, NOT an <img> preview
    expect(await screen.findByTestId("attachment-file-card")).toHaveTextContent("icon.svg");
    expect(screen.queryByTestId("attachment-image")).not.toBeInTheDocument();
    expect(screen.getByTestId("attachment-video")).toBeInTheDocument();
    expect(screen.getByTestId("attachment-audio")).toBeInTheDocument();

    // File input has no accept filter
    const fileInput = screen.getByTestId("attachment-file-input") as HTMLInputElement;
    expect(fileInput.hasAttribute("accept")).toBe(false);

    // Upload a file with empty browser MIME type -> sends application/octet-stream to both presign & PUT
    const noTypeFile = new File(["binary-data"], "README", { type: "" });
    fireEvent.change(fileInput, { target: { files: [noTypeFile] } });

    await waitFor(() => {
      expect(screen.getByLabelText("README uploaded")).toBeInTheDocument();
    });
    expect(presignMimeType).toBe("application/octet-stream");
    expect(uploadContentType).toBe("application/octet-stream");

    // Send button is enabled with empty text when attachment is ready
    const sendBtn = screen.getByRole("button", { name: "Send message" });
    expect(sendBtn).not.toBeDisabled();
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(sentBody).not.toBeNull();
      expect(sentBody?.body).toBe("");
      expect(sentBody?.attachmentIds).toEqual(["att-noext"]);
    });
  });

  it("caps picking at 15 files with scrollable pending area and count, allows 15 more after send, and renders 1/2/6/15 photo grids with +N expansion", async () => {
    let uploadSeq = 0;
    const makeImgAtt = (n: number) => ({
      id: `img-${n}`,
      fileName: `photo-${n}.png`,
      fileSize: 100,
      mimeType: "image/png",
      url: `/api/v1/storage/files/ws-1--photo-${n}.png`,
      thumbnailUrl: null,
      quarantineStatus: "clean" as const,
      createdAt: "2026-11-28T10:00:00.000Z",
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
        const method = init?.method ?? "GET";
        if (url.endsWith("/workspaces/ws-1/channels/ch-1/messages?limit=50")) {
          return makeJsonResponse({
            messages: [
              makeMessage({
                id: "msg-1-photo",
                body: "One photo",
                attachments: [makeImgAtt(1)],
                createdAt: "2026-11-28T10:01:00.000Z",
              }),
              makeMessage({
                id: "msg-2-photos",
                body: "Two photos",
                attachments: [makeImgAtt(1), makeImgAtt(2)],
                createdAt: "2026-11-28T10:02:00.000Z",
              }),
              makeMessage({
                id: "msg-6-photos",
                body: "Six photos",
                attachments: Array.from({ length: 6 }, (_, i) => makeImgAtt(i + 1)),
                createdAt: "2026-11-28T10:03:00.000Z",
              }),
              makeMessage({
                id: "msg-15-photos",
                body: "Fifteen photos",
                attachments: Array.from({ length: 15 }, (_, i) => makeImgAtt(i + 1)),
                createdAt: "2026-11-28T10:04:00.000Z",
              }),
            ],
            nextCursor: null,
            lastSeenSeq: 4,
          });
        }
        if (url.endsWith("/workspaces/ws-1/attachments/presign") && method === "POST") {
          uploadSeq += 1;
          return makeJsonResponse({
            data: {
              attachmentId: `up-${uploadSeq}`,
              uploadUrl: `/api/v1/storage/upload/tok-${uploadSeq}`,
              storageKey: `ws-1--up-${uploadSeq}`,
            },
          });
        }
        if (url.includes("/storage/upload/tok-") && method === "PUT") {
          return new Response(null, { status: 200 });
        }
        const m = /\/attachments\/(up-\d+)\/complete$/.exec(url);
        if (m && method === "POST") {
          const id = m[1]!;
          return makeJsonResponse({
            data: {
              attachment: {
                id,
                fileName: `${id}.png`,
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
        if (url.endsWith("/workspaces/ws-1/channels/ch-1/messages") && method === "POST") {
          const parsed = JSON.parse(String(init?.body ?? "{}")) as {
            clientMsgId: string;
            body: string;
          };
          return makeJsonResponse({
            message: makeMessage({
              id: `sent-${parsed.clientMsgId}`,
              clientMsgId: parsed.clientMsgId,
              body: parsed.body,
            }),
          });
        }
        return makeJsonResponse({});
      }),
    );

    renderChannelArea();

    // 1 photo is NOT in a grid; 2, 6, and 15 photos ARE in grids
    const grids = await screen.findAllByTestId("attachment-image-grid");
    expect(grids).toHaveLength(3);
    const tileCounts = grids
      .map((g) => g.querySelectorAll('[data-testid="attachment-image"]').length)
      .sort((a, b) => a - b);
    expect(tileCounts).toEqual([2, 6, 6]);

    // 15-photo grid shows +9 on the 6th tile and expands to all 15 on click
    const moreBtn = screen.getByTestId("attachment-image-more");
    const fifteenGrid = moreBtn.closest('[data-testid="attachment-image-grid"]')!;
    expect(moreBtn).toHaveTextContent("+9");
    fireEvent.click(moreBtn);
    await waitFor(() => {
      expect(fifteenGrid.querySelectorAll('[data-testid="attachment-image"]')).toHaveLength(15);
    });
    expect(screen.queryByTestId("attachment-image-more")).not.toBeInTheDocument();

    // Pick 17 files -> first 15 added with notice, scrollable pending area, and 15/15 count
    const fileInput = screen.getByTestId("attachment-file-input") as HTMLInputElement;
    const seventeen = Array.from(
      { length: 17 },
      (_, i) => new File(["img"], `pick-${i}.png`, { type: "image/png" }),
    );
    fireEvent.change(fileInput, { target: { files: seventeen } });

    expect(
      await screen.findByText(/Only the first 15 file\(s\) were added \(max 15\)/i),
    ).toBeInTheDocument();
    expect(screen.getByTestId("pending-attachments-count")).toHaveTextContent("15/15");
    expect(screen.getByTestId("pending-attachments")).toHaveClass("overflow-y-auto");
    await waitFor(() => {
      expect(screen.getAllByLabelText(/uploaded$/)).toHaveLength(15);
    });

    // Send, then add 15 more
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => {
      expect(screen.queryByTestId("pending-attachments")).not.toBeInTheDocument();
    });

    const nextFifteen = Array.from(
      { length: 15 },
      (_, i) => new File(["img"], `next-${i}.png`, { type: "image/png" }),
    );
    fireEvent.change(fileInput, { target: { files: nextFifteen } });
    expect(await screen.findByTestId("pending-attachments-count")).toHaveTextContent("15/15");
    await waitFor(() => {
      expect(screen.getAllByLabelText(/uploaded$/)).toHaveLength(15);
    });
  });
});
