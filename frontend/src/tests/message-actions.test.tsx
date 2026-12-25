import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MessageActions } from "../components/messages/message-actions";
import { useHiddenMessagesStore } from "../stores/hidden-messages";

const base = {
  isPinned: false,
  isSaved: false,
  isOwn: false,
  floating: false,
  forceVisible: false,
};

describe("Message actions", () => {
  it("offers both ways to delete, and only the private one without permission", () => {
    const onDeleteForMe = vi.fn();
    const onDeleteForEveryone = vi.fn();
    const { rerender } = render(
      <MessageActions
        {...base}
        onDeleteForMe={onDeleteForMe}
        onDeleteForEveryone={onDeleteForEveryone}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete message" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete from everyone" }));
    expect(onDeleteForEveryone).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    rerender(<MessageActions {...base} onDeleteForMe={onDeleteForMe} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete message" }));
    expect(screen.queryByRole("menuitem", { name: "Delete from everyone" })).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete from me" }));
    expect(onDeleteForMe).toHaveBeenCalledTimes(1);
  });

  it("lists the other actions under More and closes on an outside click", () => {
    const noop = () => {};
    const onRemind = vi.fn();
    render(
      <MessageActions
        {...base}
        onMarkUnread={noop}
        onToggleSave={noop}
        onForward={noop}
        onRemind={onRemind}
        onCopy={noop}
        onReplyPrivately={noop}
      />,
    );
    const more = screen.getByRole("button", { name: "More actions" });
    fireEvent.click(more);
    expect(
      within(screen.getByRole("menu"))
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Mark as unread", "Save item", "Forward", "Remind me", "Copy", "Reply privately"]);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.click(more);
    fireEvent.click(screen.getByRole("menuitem", { name: "Remind me" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "In 1 hour" }));
    expect(onRemind).toHaveBeenCalledWith({ delaySeconds: 3600 }, "1 hour");
  });
});

describe("Delete from me", () => {
  beforeEach(() => {
    localStorage.clear();
    useHiddenMessagesStore.setState({ byUser: {} });
  });

  it("is remembered per user and can be undone", () => {
    const store = useHiddenMessagesStore.getState();
    store.hide("u-1", "m-1");
    store.hide("u-1", "m-2");
    useHiddenMessagesStore.setState({ byUser: {} });
    store.ensureLoaded("u-1");
    store.ensureLoaded("u-2");
    expect(useHiddenMessagesStore.getState().byUser).toEqual({ "u-1": ["m-1", "m-2"], "u-2": [] });
    store.restore("u-1", "m-1");
    expect(useHiddenMessagesStore.getState().byUser["u-1"]).toEqual(["m-2"]);
  });
});
