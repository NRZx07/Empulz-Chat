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
    sessionStorage.clear();
    isBlocked = false;
    play.mockClear();
    pause.mockClear();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(pause);
  });
  afterEach(() => vi.restoreAllMocks());

  it("is muted when the site opens", () => {
    render(<LandingSound className="" iconClass="" />);
    fireEvent.click(document.body);
    expect(play).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Turn sound on" })).toBeInTheDocument();
  });

  it("starts with the first click when the browser blocks it, and stops on leaving", async () => {
    sessionStorage.setItem("newyear-landing-sound", "on");
    isBlocked = true;
    const { unmount } = render(<LandingSound className="" iconClass="" />);
    expect(await screen.findByRole("button", { name: "Play sound" })).toBeInTheDocument();
    isBlocked = false;
    fireEvent.click(document.body);
    expect(await screen.findByRole("button", { name: "Turn sound off" })).toBeInTheDocument();
    unmount();
    expect(pause).toHaveBeenCalled();
  });

  it("starts from its own button when the browser blocked it", async () => {
    sessionStorage.setItem("newyear-landing-sound", "on");
    isBlocked = true;
    render(<LandingSound className="" iconClass="" />);
    isBlocked = false;
    fireEvent.click(await screen.findByRole("button", { name: "Play sound" }));
    expect(await screen.findByRole("button", { name: "Turn sound off" })).toBeInTheDocument();
  });

  it("stays off for the rest of the visit after turning it off", async () => {
    const { unmount } = render(<LandingSound className="" iconClass="" />);
    fireEvent.click(screen.getByRole("button", { name: "Turn sound on" }));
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
