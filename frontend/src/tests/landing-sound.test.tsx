import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LandingSound } from "../components/newyear/landing-sound";

describe("New Year landing sound", () => {
  let isBlocked = false;
  const play = vi.fn(async function (this: HTMLMediaElement) {
    if (isBlocked) throw new DOMException("blocked", "NotAllowedError");
    fireEvent.play(this);
  });
  const pause = vi.fn(function (this: HTMLMediaElement) {
    fireEvent.pause(this);
  });

  beforeEach(() => {
    localStorage.clear();
    isBlocked = false;
    play.mockClear();
    pause.mockClear();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(pause);
  });
  afterEach(() => vi.restoreAllMocks());

  it("starts with the first click when the browser blocks it, and stops on leaving", async () => {
    isBlocked = true;
    const { unmount } = render(<LandingSound className="" iconClass="" />);
    expect(await screen.findByRole("button", { name: "Turn sound on" })).toBeInTheDocument();
    isBlocked = false;
    fireEvent.click(document.body);
    expect(await screen.findByRole("button", { name: "Turn sound off" })).toBeInTheDocument();
    unmount();
    expect(pause).toHaveBeenCalled();
  });

  it("remembers that the sound was turned off", async () => {
    const { unmount } = render(<LandingSound className="" iconClass="" />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn sound off" }));
    unmount();
    play.mockClear();
    render(<LandingSound className="" iconClass="" />);
    fireEvent.click(document.body);
    expect(play).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Turn sound on" }));
    expect(play).toHaveBeenCalledTimes(1);
  });
});
