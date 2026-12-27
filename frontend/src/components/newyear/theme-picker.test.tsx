import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSkinStore } from "../../stores/skin";
import { LandingView } from "../../views/landing-view";
import { LoginView } from "../../views/login-view";
import { ThemePicker } from "./theme-picker";

describe("Theme picker", () => {
  beforeEach(() => {
    // jsdom has no modal dialogs
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
    localStorage.clear();
    sessionStorage.clear();
    delete document.documentElement.dataset.skin;
    useSkinStore.setState({ skin: "default", lights: true, pickerOpen: true });
  });

  it("applies and remembers the New Year theme", () => {
    render(<ThemePicker />);
    expect(screen.getByRole("radio", { name: /new year theme/i })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: /switch to new year theme/i }));

    expect(document.documentElement.dataset.skin).toBe("newyear");
    expect(localStorage.getItem("skin")).toBe("newyear");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("is offered once to a new visitor, and never to someone who picked a theme", () => {
    vi.useFakeTimers();
    const visit = () => {
      useSkinStore.setState({ skin: "default", pickerOpen: false });
      const page = render(<LandingView />, { wrapper: MemoryRouter });
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      page.unmount();
      return useSkinStore.getState().pickerOpen;
    };
    expect(visit()).toBe(true);
    expect(visit()).toBe(false);

    localStorage.clear();
    localStorage.setItem("skin", "default");
    expect(visit()).toBe(false);
    vi.useRealTimers();
  });

  it("goes back to the default theme", () => {
    useSkinStore.getState().setSkin("newyear");
    render(<ThemePicker />);
    fireEvent.click(screen.getByRole("radio", { name: /default theme/i }));
    fireEvent.click(screen.getByRole("button", { name: /use default theme/i }));

    expect(document.documentElement.dataset.skin).toBeUndefined();
    expect(localStorage.getItem("skin")).toBe("default");
  });

  it("stays closed by default and opens when requested", () => {
    useSkinStore.setState({ pickerOpen: false });
    render(<ThemePicker />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    act(() => {
      useSkinStore.getState().openPicker();
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("keeps the current theme on Maybe Later and closes the dialog", () => {
    render(<ThemePicker />);
    fireEvent.click(screen.getByRole("button", { name: /maybe later/i }));

    expect(useSkinStore.getState().skin).toBe("default");
    expect(localStorage.getItem("skin")).toBeNull();
    expect(useSkinStore.getState().pickerOpen).toBe(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("swaps the landing page and keeps the sign-in form working", () => {
    const { unmount } = render(<LandingView />, { wrapper: MemoryRouter });
    expect(screen.getByRole("heading", { name: /chat\. collaborate\./i })).toBeInTheDocument();
    unmount();

    useSkinStore.setState({ skin: "newyear" });
    const landing = render(<LandingView />, { wrapper: MemoryRouter });
    expect(screen.getByRole("heading", { name: /your team is waiting/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign In" })).toHaveAttribute("href", "/login");
    landing.unmount();

    render(<LoginView />, { wrapper: MemoryRouter });
    expect(screen.getByLabelText("Email address")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign In" })).toBeEnabled();
  });

  it("opens the theme picker from the landing page button next to Sign In", () => {
    useSkinStore.setState({ skin: "default", pickerOpen: false });
    render(
      <>
        <LandingView />
        <ThemePicker />
      </>,
      { wrapper: MemoryRouter },
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /change theme/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
