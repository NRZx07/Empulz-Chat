import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { AppRoutes } from "../routes";
import { OnboardingView } from "../views/onboarding-view";
import { WorkspaceShell } from "../views/workspace-shell";
import { WorkspaceSettingsView } from "../views/workspace-settings-view";
import { ChannelArea } from "../components/workspace/channel-area";
import { ChannelSidebar } from "../components/workspace/channel-sidebar";
import { queryClient } from "../lib/query-client";
import {
  LAST_WORKSPACE_KEY,
  workspaceKeys,
  type ChannelDto,
  type WorkspaceDto,
} from "../lib/workspace-api";
import { useAuthStore } from "../stores/auth";
import { useUiStore } from "../stores/ui";

const USER_1 = {
  id: "u-1",
  email: "alice@example.com",
  displayName: "Alice Tester",
  avatarUrl: null,
  isSuperAdmin: true,
};

function makeJsonResponse(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => data,
  } as Response;
}

function makeErrorResponse(status: number, code: string, message: string) {
  return makeJsonResponse({ error: { code, message, requestId: `req-${status}` } }, status);
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-probe">{location.pathname}</div>;
}

function renderWithQuery(ui: React.ReactElement) {
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("DC-2c Workspaces, Invites, Channels, DMs UI", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient.clear();
    localStorage.clear();
    sessionStorage.clear();
    useAuthStore.setState({
      status: "authed",
      user: USER_1,
      accessToken: "mem-access-token",
    });
    useUiStore.setState({
      sidebarOpen: true,
      drawerOpen: false,
      toast: null,
      pendingInviteToken: null,
    });
    window.history.replaceState(null, "", "/");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("Onboarding flow", () => {
    it("creates a workspace and navigates to /w/:workspaceId", async () => {
      const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === "/api/v1/workspaces" && init?.method === "POST") {
          expect(JSON.parse(String(init.body))).toEqual({ name: "Acme Engineering" });
          return makeJsonResponse(
            {
              workspace: {
                id: "ws-new",
                name: "Acme Engineering",
                slug: "acme-engineering",
                role: "superadmin",
              },
            },
            201,
          );
        }
        if (url.includes("/messages") && !url.includes("/members")) {
          return makeJsonResponse({ messages: [], hasMore: false });
        }
        if (url.includes("/members")) {
          return makeJsonResponse({ members: [] });
        }
        return makeErrorResponse(404, "NOT_FOUND", "Not found");
      });
      vi.stubGlobal("fetch", fetchMock);

      renderWithQuery(
        <MemoryRouter initialEntries={["/onboarding"]}>
          <Routes>
            <Route path="/onboarding" element={<OnboardingView />} />
            <Route path="/w/:workspaceId" element={<LocationProbe />} />
            <Route path="/w/:workspaceId/c/:channelId" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>,
      );

      fireEvent.change(screen.getByLabelText(/workspace name/i), {
        target: { value: "Acme Engineering" },
      });
      fireEvent.click(screen.getByRole("button", { name: /^create workspace$/i }));

      expect(await screen.findByTestId("location-probe")).toHaveTextContent("/w/ws-new");
      expect(localStorage.getItem(LAST_WORKSPACE_KEY)).toBe("ws-new");
    });

    it("redeems an invite link or raw token and navigates to /w/:workspaceId", async () => {
      const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === "/api/v1/invites/redeem" && init?.method === "POST") {
          expect(JSON.parse(String(init.body))).toEqual({ token: "secret-inv-tok" });
          return makeJsonResponse({
            workspaceId: "ws-joined",
            role: "member",
            alreadyMember: false,
          });
        }
        if (url.includes("/messages") && !url.includes("/members")) {
          return makeJsonResponse({ messages: [], hasMore: false });
        }
        if (url.includes("/members")) {
          return makeJsonResponse({ members: [] });
        }
        return makeErrorResponse(404, "NOT_FOUND", "Not found");
      });
      vi.stubGlobal("fetch", fetchMock);

      renderWithQuery(
        <MemoryRouter initialEntries={["/onboarding"]}>
          <Routes>
            <Route path="/onboarding" element={<OnboardingView />} />
            <Route path="/w/:workspaceId" element={<LocationProbe />} />
            <Route path="/w/:workspaceId/c/:channelId" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>,
      );

      fireEvent.change(screen.getByLabelText(/invite link or token/i), {
        target: { value: "http://localhost:5173/invite#t=secret-inv-tok" },
      });
      fireEvent.click(screen.getByRole("button", { name: /^join workspace$/i }));

      expect(await screen.findByTestId("location-probe")).toHaveTextContent("/w/ws-joined");
    });
  });

  describe("Invite fragment lifecycle and security", () => {
    it("reads #t=<token>, clears hash via replaceState, never touches Web Storage, preserves across guest login, and requires Join click", async () => {
      useAuthStore.setState({ status: "guest", user: null, accessToken: null });
      const replaceSpy = vi.spyOn(window.history, "replaceState");

      let redeemCalls = 0;
      const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === "/api/v1/auth/login" && init?.method === "POST") {
          return makeJsonResponse({ user: USER_1, accessToken: "fresh-jwt" });
        }
        if (url === "/api/v1/invites/redeem" && init?.method === "POST") {
          redeemCalls += 1;
          expect(JSON.parse(String(init.body))).toEqual({ token: "frag-tok-777" });
          return makeJsonResponse({
            workspaceId: "ws-invited",
            role: "member",
            alreadyMember: false,
          });
        }
        if (url === "/api/v1/workspaces") {
          return makeJsonResponse({
            workspaces: [
              { id: "ws-invited", name: "Invited Co", slug: "invited-co", role: "member" },
            ],
          });
        }
        if (url === "/api/v1/workspaces/ws-invited/channels") {
          return makeJsonResponse({
            channels: [
              {
                id: "ch-gen",
                workspaceId: "ws-invited",
                type: "public",
                name: "general",
                topic: null,
                createdBy: "u-owner",
                archivedAt: null,
                createdAt: "2026-01-01T00:00:00Z",
                isMember: true,
              },
            ],
          });
        }
        if (url.includes("/messages") && !url.includes("/members")) {
          return makeJsonResponse({ messages: [], hasMore: false });
        }
        if (url.includes("/members")) {
          return makeJsonResponse({ members: [] });
        }
        return makeErrorResponse(404, "NOT_FOUND", "Not found");
      });
      vi.stubGlobal("fetch", fetchMock);

      renderWithQuery(
        <MemoryRouter initialEntries={["/invite#t=frag-tok-777"]}>
          <AppRoutes />
        </MemoryRouter>,
      );

      // Should clear URL fragment and redirect guest to login
      expect(await screen.findByRole("button", { name: /^sign in$/i })).toBeInTheDocument();
      expect(replaceSpy).toHaveBeenCalled();

      // Token must NOT be stored in localStorage or sessionStorage
      expect(JSON.stringify(localStorage)).not.toContain("frag-tok-777");
      expect(JSON.stringify(sessionStorage)).not.toContain("frag-tok-777");
      expect(useUiStore.getState().pendingInviteToken).toBe("frag-tok-777");
      expect(redeemCalls).toBe(0);

      // Log in through LoginView
      fireEvent.change(screen.getByLabelText(/email address/i), {
        target: { value: "alice@example.com" },
      });
      fireEvent.change(screen.getByLabelText(/^password/i), {
        target: { value: "StrongPassword123!" },
      });
      fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));

      // Prompted to join workspace; NOT redeemed automatically on load
      expect(await screen.findByRole("heading", { name: /join workspace\?/i })).toBeInTheDocument();
      expect(redeemCalls).toBe(0);

      // Explicit Join click triggers redemption
      fireEvent.click(screen.getByRole("button", { name: /^join$/i }));
      await waitFor(() => expect(redeemCalls).toBe(1));
      expect(await screen.findByLabelText(/message #general/i)).toBeInTheDocument();
    });

    it("shows invalid/expired message when redeem fails", async () => {
      const fetchMock = vi.fn().mockImplementation(async (url: string) => {
        if (url === "/api/v1/invites/redeem") {
          return makeErrorResponse(404, "NOT_FOUND", "Invite expired");
        }
        if (url.includes("/messages") && !url.includes("/members")) {
          return makeJsonResponse({ messages: [], hasMore: false });
        }
        if (url.includes("/members")) {
          return makeJsonResponse({ members: [] });
        }
        return makeErrorResponse(404, "NOT_FOUND", "Not found");
      });
      vi.stubGlobal("fetch", fetchMock);

      renderWithQuery(
        <MemoryRouter initialEntries={["/invite#t=bad-token"]}>
          <AppRoutes />
        </MemoryRouter>,
      );

      fireEvent.click(await screen.findByRole("button", { name: /^join$/i }));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        /this invite is invalid or expired/i,
      );
    });
  });

  describe("Create-channel validation and dialog accessibility", () => {
    const workspace: WorkspaceDto = {
      id: "ws-1",
      name: "Core",
      slug: "core",
      role: "admin",
      createdAt: "2026-01-01T00:00:00Z",
    };

    it("hides Create new channel and Create channel buttons for members", () => {
      renderWithQuery(
        <MemoryRouter>
          <ChannelSidebar
            workspace={{ ...workspace, role: "member" }}
            channels={[]}
            isLoading={false}
          />
        </MemoryRouter>,
      );

      expect(screen.queryByRole("button", { name: /create new channel/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^create channel$/i })).not.toBeInTheDocument();
    });

    it("rejects uppercase, spaces, and leading dash via shared Zod schema, and exposes accessible dialog + Esc close", async () => {
      renderWithQuery(
        <MemoryRouter>
          <ChannelSidebar workspace={workspace} channels={[]} isLoading={false} />
        </MemoryRouter>,
      );

      fireEvent.click(screen.getByRole("button", { name: /create channel/i }));

      const dialog = await screen.findByRole("dialog", { name: /create channel/i });
      expect(dialog).toBeInTheDocument();

      const nameInput = within(dialog).getByLabelText(/channel name/i);
      const submitBtn = within(dialog).getByRole("button", { name: /^create channel$/i });

      for (const badName of ["UpperCase", "has space", "-leading-dash"]) {
        fireEvent.change(nameInput, { target: { value: badName } });
        fireEvent.click(submitBtn);
        expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
        expect(nameInput).toHaveAttribute("aria-invalid", "true");
      }

      // Esc key closes Radix Dialog cleanly
      fireEvent.keyDown(dialog, { key: "Escape", code: "Escape" });
      await waitFor(() => {
        expect(screen.queryByRole("dialog", { name: /create channel/i })).not.toBeInTheDocument();
      });
    });

    it("lists members under the Direct message dropdown and opens a DM with the clicked one", async () => {
      const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === "/api/v1/workspaces/ws-1/members") {
          return makeJsonResponse({
            members: [{ id: "u-2", displayName: "Bob Builder", avatarUrl: null, role: "member" }],
          });
        }
        if (url === "/api/v1/workspaces/ws-1/dms" && init?.method === "POST") {
          expect(JSON.parse(String(init.body))).toEqual({ userId: "u-2" });
          return makeJsonResponse({
            channel: {
              id: "dm-123",
              workspaceId: "ws-1",
              type: "dm",
              name: null,
              topic: null,
              createdBy: "u-1",
              archivedAt: null,
              createdAt: "2026-01-01T00:00:00Z",
              isMember: true,
              otherUser: { id: "u-2", displayName: "Bob Builder", avatarUrl: null },
            },
          });
        }
        if (url.includes("/messages") && !url.includes("/members")) {
          return makeJsonResponse({ messages: [], hasMore: false });
        }
        if (url.includes("/members")) {
          return makeJsonResponse({ members: [] });
        }
        return makeErrorResponse(404, "NOT_FOUND", "Not found");
      });
      vi.stubGlobal("fetch", fetchMock);

      renderWithQuery(
        <MemoryRouter initialEntries={["/w/ws-1"]}>
          <Routes>
            <Route
              path="/w/:workspaceId"
              element={<ChannelSidebar workspace={workspace} channels={[]} isLoading={false} />}
            />
            <Route path="/w/:workspaceId/c/:channelId" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>,
      );

      const toggle = await screen.findByRole("button", { name: /^direct message \(1\)/i });
      expect(screen.queryByRole("button", { name: /bob builder/i })).not.toBeInTheDocument();
      fireEvent.click(toggle);
      fireEvent.click(screen.getByRole("button", { name: /bob builder/i }));

      expect(await screen.findByTestId("location-probe")).toHaveTextContent("/w/ws-1/c/dm-123");
    });

    it("keeps unread, group and former-member chats reachable from the Direct message dropdown", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockImplementation(async (url: string) =>
          url === "/api/v1/workspaces/ws-1/members"
            ? makeJsonResponse({
                members: [
                  { id: "u-2", displayName: "Bob Builder", avatarUrl: null, role: "member" },
                ],
              })
            : makeErrorResponse(404, "NOT_FOUND", "Not found"),
        ),
      );
      const dm = (id: string, extra: object) =>
        ({
          id,
          workspaceId: "ws-1",
          type: "dm",
          isMember: true,
          otherUser: null,
          ...extra,
        }) as ChannelDto;
      renderWithQuery(
        <MemoryRouter>
          <ChannelSidebar
            workspace={workspace}
            channels={[
              dm("dm-bob", {
                hasUnread: true,
                otherUser: { id: "u-2", displayName: "Bob Builder" },
              }),
              dm("dm-group", { isGroupDm: true, name: "Launch crew" }),
              dm("dm-left", { otherUser: { id: "u-9", displayName: "Lena Left" } }),
            ]}
            isLoading={false}
          />
        </MemoryRouter>,
      );

      expect(screen.getByLabelText("1 unread direct message")).toBeInTheDocument();
      fireEvent.click(await screen.findByRole("button", { name: /^direct message \(1\)/i }));
      const hrefs = [/bob builder/i, /launch crew/i, /lena left/i].map((name) =>
        screen.getByRole("link", { name }).getAttribute("href"),
      );
      expect(hrefs).toEqual(["/w/ws-1/c/dm-bob", "/w/ws-1/c/dm-group", "/w/ws-1/c/dm-left"]);
    });
  });

  describe("Role-based visibility and channel controls", () => {
    it("shows/hides Invites tab, Remove buttons, and Role selects according to member/admin/owner role", async () => {
      const members = [
        {
          id: "u-1",
          displayName: "Alice",
          email: "alice@example.com",
          avatarUrl: null,
          role: "member",
        },
        {
          id: "u-admin",
          displayName: "Admin User",
          email: "admin@example.com",
          avatarUrl: null,
          role: "admin",
        },
        {
          id: "u-other",
          displayName: "Other Member",
          email: "other@example.com",
          avatarUrl: null,
          role: "member",
        },
      ];

      let currentRole: "member" | "admin" | "superadmin" = "member";
      const fetchMock = vi.fn().mockImplementation(async (url: string) => {
        if (url === "/api/v1/workspaces") {
          return makeJsonResponse({
            workspaces: [{ id: "ws-1", name: "Core", slug: "core", role: currentRole }],
          });
        }
        if (url === "/api/v1/workspaces/ws-1/members") {
          return makeJsonResponse({ members });
        }
        if (url === "/api/v1/workspaces/ws-1/invites") {
          return makeJsonResponse({ invites: [] });
        }
        if (url.includes("/messages") && !url.includes("/members")) {
          return makeJsonResponse({ messages: [], hasMore: false });
        }
        if (url.includes("/members")) {
          return makeJsonResponse({ members: [] });
        }
        return makeErrorResponse(404, "NOT_FOUND", "Not found");
      });
      vi.stubGlobal("fetch", fetchMock);

      // 1. Member view
      const { unmount } = renderWithQuery(
        <MemoryRouter initialEntries={["/w/ws-1/settings"]}>
          <Routes>
            <Route path="/w/:workspaceId/settings" element={<WorkspaceSettingsView />} />
          </Routes>
        </MemoryRouter>,
      );

      await screen.findByText("Other Member");
      expect(screen.queryByRole("tab", { name: /invites/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^remove$/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: /^role for/i })).not.toBeInTheDocument();
      unmount();

      // 2. Admin view
      queryClient.clear();
      currentRole = "admin";
      const adminRender = renderWithQuery(
        <MemoryRouter initialEntries={["/w/ws-1/settings"]}>
          <Routes>
            <Route path="/w/:workspaceId/settings" element={<WorkspaceSettingsView />} />
          </Routes>
        </MemoryRouter>,
      );

      await screen.findByText("Other Member");
      expect(screen.getByRole("tab", { name: /invites/i })).toBeInTheDocument();
      // Admin can remove member (Other Member), NOT Admin User or self -> exactly 1 Remove button
      expect(screen.getAllByRole("button", { name: /^remove$/i })).toHaveLength(1);
      expect(screen.queryByRole("combobox", { name: /^role for/i })).not.toBeInTheDocument();
      adminRender.unmount();

      // 3. Superadmin view
      queryClient.clear();
      currentRole = "superadmin";
      const saRender = renderWithQuery(
        <MemoryRouter initialEntries={["/w/ws-1/settings"]}>
          <Routes>
            <Route path="/w/:workspaceId/settings" element={<WorkspaceSettingsView />} />
          </Routes>
        </MemoryRouter>,
      );

      await screen.findByText("Other Member");
      expect(screen.getByRole("tab", { name: /invites/i })).toBeInTheDocument();
      // Superadmin sees role selects and remove buttons for non-self members (2 others)
      expect(screen.getAllByRole("combobox", { name: /^role for/i })).toHaveLength(2);
      expect(screen.getAllByRole("button", { name: /^remove$/i })).toHaveLength(2);
      // Delete workspace button is visible for superadmin
      expect(screen.getByRole("button", { name: /delete workspace/i })).toBeInTheDocument();

      // Clicking Delete workspace opens confirmation dialog requiring "I want to delete Core"
      fireEvent.click(screen.getByRole("button", { name: /delete workspace/i }));
      const delDialog = await screen.findByRole("dialog", { name: /delete workspace/i });
      const confirmBtn = within(delDialog).getByRole("button", { name: /permanently delete/i });
      expect(confirmBtn).toBeDisabled();
      fireEvent.change(within(delDialog).getByLabelText(/confirmation/i), {
        target: { value: "I want to delete Core" },
      });
      expect(confirmBtn).toBeEnabled();
      saRender.unmount();

      // 4. Last superadmin cannot see Leave workspace button; admin cannot see Admin invite option
      queryClient.clear();
      currentRole = "superadmin";
      const soleSuperRender = renderWithQuery(
        <MemoryRouter initialEntries={["/w/ws-1/settings"]}>
          <Routes>
            <Route path="/w/:workspaceId/settings" element={<WorkspaceSettingsView />} />
          </Routes>
        </MemoryRouter>,
      );
      await screen.findByText("Other Member");
      expect(screen.queryByRole("button", { name: /leave workspace/i })).not.toBeInTheDocument();
      soleSuperRender.unmount();

      queryClient.clear();
      currentRole = "admin";
      renderWithQuery(
        <MemoryRouter initialEntries={["/w/ws-1/settings"]}>
          <Routes>
            <Route path="/w/:workspaceId/settings" element={<WorkspaceSettingsView />} />
          </Routes>
        </MemoryRouter>,
      );
      await screen.findByText("Other Member");
      expect(screen.getByRole("button", { name: /leave workspace/i })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("tab", { name: /invites/i }));
      const roleSelect = await screen.findByLabelText(/^role$/i);
      expect(within(roleSelect).queryByRole("option", { name: /admin/i })).not.toBeInTheDocument();
      expect(within(roleSelect).getByRole("option", { name: /member/i })).toBeInTheDocument();
    });

    it("hides Leave channel for #general and DMs, and shows it for regular channels", () => {
      const base = {
        workspaceId: "ws-1",
        topic: null,
        createdBy: "u-other",
        archivedAt: null,
        createdAt: "2026-01-01T00:00:00Z",
        isMember: true as const,
      };

      const general: ChannelDto = { ...base, id: "c-gen", type: "public", name: "general" };
      const random: ChannelDto = { ...base, id: "c-rnd", type: "public", name: "random" };
      const dm: ChannelDto = {
        ...base,
        id: "c-dm",
        type: "dm",
        name: null,
        dmHash: "dm-hash-1",
        otherUser: { id: "u-2", displayName: "Bob" },
      };

      const { rerender } = renderWithQuery(
        <MemoryRouter>
          <ChannelArea workspaceId="ws-1" myRole="member" currentUserId="u-1" channel={general} />
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByTestId("channel-settings-menu-button"));
      expect(screen.queryByRole("menuitem", { name: /leave channel/i })).not.toBeInTheDocument();

      rerender(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>
            <ChannelArea workspaceId="ws-1" myRole="member" currentUserId="u-1" channel={dm} />
          </MemoryRouter>
        </QueryClientProvider>,
      );
      expect(screen.queryByRole("menuitem", { name: /leave channel/i })).not.toBeInTheDocument();

      rerender(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>
            <ChannelArea workspaceId="ws-1" myRole="member" currentUserId="u-1" channel={random} />
          </MemoryRouter>
        </QueryClientProvider>,
      );
      expect(screen.getByRole("menuitem", { name: /leave channel/i })).toBeInTheDocument();
      // Member who is not creator cannot archive #random
      expect(
        screen.queryByRole("menuitem", { name: /^archive channel$/i }),
      ).not.toBeInTheDocument();
    });
  });

  describe("Workspace switching, 403 eviction, keyboard nav, and empty states", () => {
    it("clears previous workspace cache on switch and supports arrow-key navigation on WorkspaceRail", async () => {
      const fetchMock = vi.fn().mockImplementation(async (url: string) => {
        if (url === "/api/v1/workspaces") {
          return makeJsonResponse({
            workspaces: [
              { id: "ws-1", name: "Alpha One", slug: "alpha-one", role: "superadmin" },
              { id: "ws-2", name: "Beta Two", slug: "beta-two", role: "member" },
            ],
          });
        }
        if (url === "/api/v1/workspaces/ws-1/channels") {
          return makeJsonResponse({ channels: [] });
        }
        if (url === "/api/v1/workspaces/ws-2/channels") {
          return makeJsonResponse({
            channels: [
              {
                id: "c-beta-gen",
                workspaceId: "ws-2",
                type: "public",
                name: "general",
                topic: null,
                createdBy: "u-owner",
                archivedAt: null,
                createdAt: "2026-01-01T00:00:00Z",
                isMember: true,
              },
            ],
          });
        }
        if (url.includes("/messages") && !url.includes("/members")) {
          return makeJsonResponse({ messages: [], hasMore: false });
        }
        if (url.includes("/members")) {
          return makeJsonResponse({ members: [] });
        }
        return makeErrorResponse(404, "NOT_FOUND", "Not found");
      });
      vi.stubGlobal("fetch", fetchMock);

      // Seed a cached sub-resource query for ws-1
      queryClient.setQueryData(workspaceKeys.members("ws-1"), [{ id: "u-1" }]);
      expect(queryClient.getQueryData(workspaceKeys.members("ws-1"))).toBeDefined();

      renderWithQuery(
        <MemoryRouter initialEntries={["/w/ws-1"]}>
          <Routes>
            <Route path="/w/:workspaceId" element={<WorkspaceShell />} />
            <Route path="/w/:workspaceId/c/:channelId" element={<WorkspaceShell />} />
          </Routes>
        </MemoryRouter>,
      );

      // Empty workspace (no channels) renders graceful fallback instead of erroring
      expect(await screen.findByText(/no channels yet, create one/i)).toBeInTheDocument();

      const ws1Link = screen.getByRole("link", { name: /alpha one/i });
      const ws2Link = screen.getByRole("link", { name: /beta two/i });
      expect(ws1Link).toHaveAttribute("aria-current", "page");

      // Keyboard ArrowDown moves focus to Beta Two
      ws1Link.focus();
      fireEvent.keyDown(ws1Link, { key: "ArrowDown" });
      expect(ws2Link).toHaveFocus();

      // Switch to ws-2 -> clears ws-1 cache
      fireEvent.click(ws2Link);
      await waitFor(() => {
        expect(queryClient.getQueryData(workspaceKeys.members("ws-1"))).toBeUndefined();
      });
    });

    it("shows toast and redirects when active workspace returns 403", async () => {
      const fetchMock = vi.fn().mockImplementation(async (url: string) => {
        if (url === "/api/v1/workspaces") {
          return makeJsonResponse({
            workspaces: [{ id: "ws-1", name: "Alpha", slug: "alpha", role: "member" }],
          });
        }
        if (url === "/api/v1/workspaces/ws-1/channels") {
          return makeErrorResponse(403, "FORBIDDEN", "Access removed");
        }
        if (url.includes("/messages") && !url.includes("/members")) {
          return makeJsonResponse({ messages: [], hasMore: false });
        }
        if (url.includes("/members")) {
          return makeJsonResponse({ members: [] });
        }
        return makeErrorResponse(404, "NOT_FOUND", "Not found");
      });
      vi.stubGlobal("fetch", fetchMock);

      renderWithQuery(
        <MemoryRouter initialEntries={["/w/ws-1"]}>
          <AppRoutes />
        </MemoryRouter>,
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(
        /workspace is unavailable or access was removed/i,
      );
    });
  });

  describe("Team codes, locked channels, team selector, and quick tour", () => {
    it("redeems a team code from OnboardingView and navigates to the workspace", async () => {
      const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === "/api/v1/team-codes/redeem" && init?.method === "POST") {
          expect(JSON.parse(String(init.body))).toEqual({ code: "tech-code-123" });
          return makeJsonResponse({
            workspaceId: "ws-default",
            welcomeChannelId: "c-welcome",
            role: "member",
            team: "tech",
          });
        }
        return makeErrorResponse(404, "NOT_FOUND", "Not found");
      });
      vi.stubGlobal("fetch", fetchMock);

      renderWithQuery(
        <MemoryRouter initialEntries={["/onboarding"]}>
          <Routes>
            <Route path="/onboarding" element={<OnboardingView />} />
            <Route path="/w/:workspaceId" element={<LocationProbe />} />
            <Route path="/w/:workspaceId/c/:channelId" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>,
      );

      fireEvent.change(screen.getByLabelText(/^team code$/i), {
        target: { value: "tech-code-123" },
      });
      fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));

      await waitFor(() => {
        expect(screen.getByTestId("location-probe")).toHaveTextContent("/w/ws-default/c/c-welcome");
      });
    });

    it("shows locked non-member channels in sidebar with toast and blocks direct URL access", async () => {
      const channels: ChannelDto[] = [
        {
          id: "c-gen",
          workspaceId: "ws-1",
          type: "public",
          name: "general",
          topic: null,
          isDefault: true,
          createdBy: "u-1",
          archivedAt: null,
          createdAt: "2026-01-01T00:00:00Z",
          isMember: true,
        },
        {
          id: "c-locked",
          workspaceId: "ws-1",
          type: "private",
          name: "techies",
          topic: null,
          isListed: true,
          createdBy: "u-1",
          archivedAt: null,
          createdAt: "2026-01-01T00:00:00Z",
          isMember: false,
        },
      ];

      const fetchMock = vi.fn().mockImplementation(async (url: string) => {
        if (url === "/api/v1/workspaces") {
          return makeJsonResponse({
            workspaces: [{ id: "ws-1", name: "Empulz Chat", slug: "empulz-chat", role: "member" }],
          });
        }
        if (url === "/api/v1/workspaces/ws-1/channels") {
          return makeJsonResponse({ channels });
        }
        if (url.includes("/categories")) return makeJsonResponse({ categories: [] });
        if (url.includes("/members")) return makeJsonResponse({ members: [] });
        if (url.includes("/presence")) return makeJsonResponse({ presence: {} });
        if (url.includes("/unreads")) return makeJsonResponse({ unreads: [] });
        if (url.includes("/mentions-reactions"))
          return makeJsonResponse({ items: [], hasMore: false });
        if (url.includes("/messages")) return makeJsonResponse({ messages: [], hasMore: false });
        return makeErrorResponse(404, "NOT_FOUND", "Not found");
      });
      vi.stubGlobal("fetch", fetchMock);

      renderWithQuery(
        <MemoryRouter initialEntries={["/w/ws-1/c/c-locked"]}>
          <Routes>
            <Route path="/w/:workspaceId/c/:channelId" element={<WorkspaceShell />} />
          </Routes>
        </MemoryRouter>,
      );

      expect(await screen.findByText(/ask an admin for access/i)).toBeInTheDocument();
      const lockedBtn = screen.getByRole("button", { name: /techies/i });
      fireEvent.click(lockedBtn);
      expect(useUiStore.getState().toast?.message).toBe("Ask an admin for access");

      const tour = screen.getByRole("region", { name: /quick start tour/i });
      expect(tour.textContent?.toLowerCase()).not.toMatch(
        /email|reminder|scheduled|push|export|call/,
      );
      fireEvent.click(screen.getByRole("button", { name: /dismiss tour/i }));
      expect(screen.queryByRole("region", { name: /quick start tour/i })).not.toBeInTheDocument();
    });

    it("allows admin to change a member team in WorkspaceSettingsView", async () => {
      const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === "/api/v1/workspaces") {
          return makeJsonResponse({
            workspaces: [{ id: "ws-1", name: "Empulz Chat", slug: "empulz-chat", role: "admin" }],
          });
        }
        if (url === "/api/v1/workspaces/ws-1/members") {
          return makeJsonResponse({
            members: [
              {
                id: "u-2",
                displayName: "Bob Member",
                avatarUrl: null,
                role: "member",
                team: "tech",
                joinedAt: "2026-01-01T00:00:00Z",
              },
            ],
          });
        }
        if (url === "/api/v1/workspaces/ws-1/members/u-2/team" && init?.method === "PATCH") {
          expect(JSON.parse(String(init.body))).toEqual({ team: "sales" });
          return makeJsonResponse({ userId: "u-2", team: "sales" });
        }
        if (url.includes("/presence")) return makeJsonResponse({ presence: {} });
        if (url.includes("/invites")) return makeJsonResponse({ invites: [] });
        if (url.includes("/channels")) return makeJsonResponse({ channels: [] });
        return makeJsonResponse({});
      });
      vi.stubGlobal("fetch", fetchMock);

      renderWithQuery(
        <MemoryRouter initialEntries={["/w/ws-1/settings"]}>
          <Routes>
            <Route path="/w/:workspaceId/settings" element={<WorkspaceSettingsView />} />
          </Routes>
        </MemoryRouter>,
      );

      fireEvent.click(await screen.findByRole("tab", { name: /members/i }));
      const select = await screen.findByLabelText(/team for bob member/i);
      fireEvent.change(select, { target: { value: "sales" } });

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith(
          "/api/v1/workspaces/ws-1/members/u-2/team",
          expect.objectContaining({ method: "PATCH" }),
        );
      });
    });
  });
});
