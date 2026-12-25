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
});
