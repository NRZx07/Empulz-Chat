import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { AccountMenu } from "../components/workspace/account-menu";
import { queryClient } from "../lib/query-client";
import type { WorkspaceMemberDto } from "../lib/workspace-api";
import { useAuthStore, type AuthUser } from "../stores/auth";

const member = {
  id: "u-1",
  displayName: "Abinash",
  customStatusText: "In a call",
  customStatusEmoji: "📞",
  customStatusExpiresAt: null,
} as WorkspaceMemberDto;

function renderMenu(m = member) {
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AccountMenu workspaceId="ws-1" member={m} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Your account" }));
}

describe("Account menu", () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: { id: "u-1", displayName: "Abinash", email: "abinash@example.com" } as AuthUser,
    });
  });

  it("shows who is signed in and the account options, and closes on Escape", () => {
    renderMenu();
    const menu = screen.getByRole("menu", { name: "Account menu" });
    expect(menu).toHaveTextContent("Abinash");
    expect(menu).toHaveTextContent("abinash@example.com");
    expect(menu).toHaveTextContent("In a call");
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Update your status",
      "My profile",
      "Preferences",
      "Sign out",
    ]);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("hides a status that has expired", () => {
    renderMenu({ ...member, customStatusExpiresAt: "2020-01-01T00:00:00.000Z" });
    expect(screen.getByRole("menu")).not.toHaveTextContent("In a call");
  });
});
