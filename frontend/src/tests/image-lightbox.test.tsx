import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MessageAttachments } from "../components/messages/message-attachments";
import type { AttachmentDto } from "../lib/message-cache";

const photo = (id: string, extra: object = {}) =>
  ({
    id,
    fileName: `${id}.png`,
    fileSize: 1024,
    mimeType: "image/png",
    url: `/files/${id}.png`,
    ...extra,
  }) as AttachmentDto;

describe("Photo viewer", () => {
  it("moves between the photos of a message with the arrows and the keyboard", () => {
    render(
      <MessageAttachments
        hasText={false}
        attachments={[
          photo("a"),
          photo("bad", { quarantineStatus: "infected" }),
          photo("b"),
          photo("c"),
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Preview b.png" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("b.png2 of 3");
    fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
    expect(dialog).toHaveTextContent("c.png3 of 3");
    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    expect(dialog).toHaveTextContent("a.png1 of 3");
    fireEvent.keyDown(dialog, { key: "ArrowLeft" });
    expect(dialog).toHaveTextContent("c.png3 of 3");
  });

  it("has no arrows for a single photo", () => {
    render(<MessageAttachments hasText={false} attachments={[photo("a")]} />);
    fireEvent.click(screen.getByRole("button", { name: "Preview a.png" }));
    expect(screen.queryByRole("button", { name: "Next photo" })).not.toBeInTheDocument();
  });
});
