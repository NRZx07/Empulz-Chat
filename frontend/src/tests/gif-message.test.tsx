import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MessageComposer } from "../components/messages/message-composer";
import * as gifApi from "../lib/gif-api";
import { joinTextAndGif, splitTextAndGif } from "../lib/gif-message";

const url = "https://media.example.com/party.gif?x=1";

describe("GIF in a message", () => {
  beforeEach(() => {
    vi.spyOn(gifApi, "getTrendingGifs").mockResolvedValue([
      { id: "g1", title: "Party", previewUrl: url, originalUrl: url } as gifApi.GifItemDto,
    ]);
  });

  it("splits and joins text and GIF", () => {
    expect(splitTextAndGif(joinTextAndGif("hello", url))).toEqual({ text: "hello", gifUrl: url });
    expect(splitTextAndGif(url)).toEqual({ text: "", gifUrl: url });
    expect(splitTextAndGif(`see ${url}`)).toEqual({ text: `see ${url}`, gifUrl: null });
  });

  it("waits in the composer until the user sends it, and can be removed", async () => {
    const onSend = vi.fn();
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
    const pick = async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add files and more" }));
      fireEvent.click(screen.getByRole("menuitem", { name: /insert gif/i }));
      fireEvent.click(await screen.findByTitle("Party"));
    };
    await pick();
    expect(onSend).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove GIF" }));
    expect(screen.queryByTestId("selected-gif")).not.toBeInTheDocument();

    await pick();
    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "hello" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]![0]).toBe(`hello\n${url}`);
    expect(screen.queryByTestId("selected-gif")).not.toBeInTheDocument();
  });

  it("supports GIF alone and GIF + attachment", async () => {
    const onSend = vi.fn();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const reqUrl = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (reqUrl.includes("/attachments/presign")) {
        return new Response(
          JSON.stringify({
            data: { attachmentId: "att-gif-1", uploadUrl: "/api/v1/storage/upload/tok1" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (reqUrl.includes("/storage/upload/tok1")) {
        return new Response(null, { status: 200 });
      }
      if (reqUrl.includes("/attachments/att-gif-1/complete")) {
        return new Response(
          JSON.stringify({
            data: {
              attachment: {
                id: "att-gif-1",
                fileName: "doc.pdf",
                fileSize: 10,
                mimeType: "application/pdf",
                url: "/api/v1/storage/files/ws-1--doc.pdf",
                thumbnailUrl: null,
                quarantineStatus: "clean",
                createdAt: "2026-11-28T10:00:00.000Z",
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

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

    const pickGif = async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add files and more" }));
      fireEvent.click(screen.getByRole("menuitem", { name: /insert gif/i }));
      fireEvent.click(await screen.findByTitle("Party"));
    };

    // 1. GIF alone
    await pickGif();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]![0]).toBe(url);

    // 2. GIF + attachment
    await pickGif();
    const input = screen.getByTestId("attachment-file-input") as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["%PDF"], "doc.pdf", { type: "application/pdf" })] },
    });
    await screen.findByLabelText("doc.pdf uploaded");
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(onSend).toHaveBeenCalledTimes(2);
    expect(onSend.mock.calls[1]![0]).toBe(url);
    expect(onSend.mock.calls[1]![2]).toEqual(["att-gif-1"]);
  });
});
