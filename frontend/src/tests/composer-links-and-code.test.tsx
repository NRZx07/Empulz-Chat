import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { toWebLink } from "../components/messages/link-form";
import { MessageComposer } from "../components/messages/message-composer";
import { parseMarkdownToTipTapContent, serializeTipTapToMarkdown } from "../lib/tiptap-markdown";

function renderComposer() {
  const onSendMessage = vi.fn();
  render(
    <MessageComposer
      workspaceId="ws-1"
      channelName="general"
      isArchived={false}
      isMember
      isJoining={false}
      members={[]}
      typingNames={[]}
      onJoinChannel={async () => {}}
      onSendMessage={onSendMessage}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Toggle formatting toolbar" }));
  const box = screen.getByRole("textbox", { name: "Message #general" });
  const send = () => {
    fireEvent.keyDown(box, { key: "Enter" });
    return onSendMessage.mock.calls.at(-1)?.[0] as string | undefined;
  };
  return {
    box,
    send,
    press: (name: string) => fireEvent.click(screen.getByRole("button", { name })),
  };
}

describe("Composer links, code blocks and numbered lists", () => {
  it("adds a link from its text and address, and refuses what is not an address", () => {
    const { send, press } = renderComposer();
    press("Link");
    fireEvent.change(screen.getByLabelText("Text to display"), { target: { value: "Our [site]" } });
    fireEvent.change(screen.getByLabelText("Link address"), {
      target: { value: "javascript:alert(1)" },
    });
    press("Apply");
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a web address");
    fireEvent.change(screen.getByLabelText("Link address"), {
      target: { value: "example.com/a_(b)" },
    });
    press("Apply");
    expect(screen.queryByRole("dialog", { name: "Add a link" })).not.toBeInTheDocument();
    expect(send()).toBe("[Our (site)](https://example.com/a_%28b%29)");
  });

  it("numbers every line of a list", () => {
    const { box, send, press } = renderComposer();
    fireEvent.change(box, { target: { value: "first" } });
    press("Numbered list");
    expect(box.querySelectorAll("ol > li")).toHaveLength(1);
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    expect(box.querySelectorAll("ol > li")).toHaveLength(2);
    expect(send()).toMatch(/^1\. first\n2\./);
  });

  it("turns text into a code block and back, and does not send an empty one", () => {
    const { box, send, press } = renderComposer();
    press("Code block");
    expect(send()).toBeUndefined();
    press("Code block");
    fireEvent.change(box, { target: { value: "const a = 1;" } });
    press("Code block");
    expect(box.querySelector("pre code")).toHaveTextContent("const a = 1;");
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    expect(box.querySelectorAll("pre")).toHaveLength(1);
    expect(send()).toBe("```\nconst a = 1;\n\n```");
  });

  it("keeps a message the same when it is opened for editing and saved", () => {
    for (const body of [
      "see [the **docs](https://example.com/a?b=1) now",
      "**[bold link](https://example.com/)** and https://example.com/x",
      "[bad](javascript:alert(1))",
      "1. one\n2. two\n3. three",
      "```js\nlet a;\n\nlet b;\n```",
    ]) {
      expect(serializeTipTapToMarkdown(parseMarkdownToTipTapContent(body))).toBe(body);
    }
  });

  it("completes addresses and rejects other text", () => {
    expect(toWebLink(" example.com ")).toBe("https://example.com/");
    expect(toWebLink("http://localhost:5173/x")).toBe("http://localhost:5173/x");
    for (const bad of ["", "hello", "two words.com", "me@example.com", "ftp://example.com"]) {
      expect(toWebLink(bad)).toBeNull();
    }
  });
});
