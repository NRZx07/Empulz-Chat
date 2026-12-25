import React from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMeetingStore } from "../features/meetings/useUpcomingMeeting";
import { queryClient } from "../lib/query-client";
import { useAuthStore } from "../stores/auth";
import { useUiStore } from "../stores/ui";
import { WorkspaceShell } from "../views/workspace-shell";

function makeJsonResponse(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => data,
  } as Response;
}

function stubWorkspaceFetch(options?: { connected?: boolean; events?: unknown[] }) {
  const connected = options?.connected ?? false;
  const events = options?.events ?? [];
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async (url: string) => {
      if (url === "/api/v1/workspaces") {
        return makeJsonResponse({
          workspaces: [
            { id: "ws-1", name: "Empulz Core", slug: "empulz-core", role: "superadmin" },
          ],
        });
      }
      if (url === "/api/v1/workspaces/ws-1/channels") {
        return makeJsonResponse({
          channels: [
            {
              id: "chan-general",
              workspaceId: "ws-1",
              name: "general",
              type: "public",
              topic: "Company-wide announcements",
              isDefault: true,
              isMember: true,
              createdBy: "u-alex",
              archivedAt: null,
              createdAt: "2026-01-01T00:00:00.000Z",
              hasUnread: false,
              mentionCount: 0,
            },
          ],
        });
      }
      if (url === "/api/v1/workspaces/ws-1/members") {
        return makeJsonResponse({
          members: [
            {
              id: "u-alex",
              displayName: "Alex Mercer",
              avatarUrl: null,
              role: "superadmin",
              joinedAt: "2026-01-01T00:00:00.000Z",
            },
          ],
        });
      }
      if (url === "/api/v1/workspaces/ws-1/presence") {
        return makeJsonResponse({ presence: {} });
      }
      if (url.includes("/integrations/google/status")) {
        return makeJsonResponse({
          connected,
          id: connected ? "conn-1" : null,
          googleEmail: connected ? "alex@example.com" : null,
          workspaceId: connected ? "ws-1" : null,
          lastSyncedAt: connected ? new Date().toISOString() : null,
          remindersEnabled: true,
          reminderLeadMinutes: 15,
          reminderSoundEnabled: false,
          dailyDigestEnabled: false,
          dailyDigestTime: "08:00",
          dailyDigestTimezone: "UTC",
        });
      }
      if (url.includes("/integrations/google/events")) {
        return makeJsonResponse({
          connected,
          accessExpired: false,
          syncError: null,
          lastSyncedAt: connected ? new Date().toISOString() : null,
          rateLimited: false,
          events,
        });
      }
      if (url.includes("/messages")) {
        return makeJsonResponse({ messages: [], hasMore: false });
      }
      if (url.includes("/pins") || url.includes("/scheduled-messages")) {
        return makeJsonResponse({ messages: [], scheduledMessages: [] });
      }
      if (url.includes("/saved-messages")) {
        return makeJsonResponse({ items: [], nextCursor: null });
      }
      return makeJsonResponse({});
    }),
  );
}

function renderWorkspaceApp(initialPath = "/w/ws-1/c/chan-general") {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/w/:workspaceId" element={<WorkspaceShell />} />
          <Route path="/w/:workspaceId/c/:channelId" element={<WorkspaceShell />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Meetings Sidebar & Live Google Calendar Feature", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient.clear();
    useMeetingStore.setState({
      previewUserId: null,
      expanded: false,
      isMuted: false,
      snoozedUntil: null,
      remindBeforeMinutes: null,
      unreadUserIds: [],
      lastAction: "",
    });
    useAuthStore.setState({
      status: "authed",
      user: {
        id: "u-alex",
        email: "alex@example.com",
        displayName: "Alex Mercer",
        avatarUrl: null,
      },
      accessToken: "mem-access-token",
    });
    useUiStore.setState({ mainNavFilter: "channel" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders exactly one Meetings sidebar item, no PreviewTools, and opens Meetings directly without fake data", async () => {
    stubWorkspaceFetch({ connected: false, events: [] });
    renderWorkspaceApp();

    const meetingsButtons = await screen.findAllByRole("button", { name: /^Meetings$/i });
    expect(meetingsButtons).toHaveLength(1);
    expect(screen.queryByText(/Preview/i)).not.toBeInTheDocument();

    fireEvent.click(meetingsButtons[0]!);

    expect(
      await screen.findByRole("heading", { name: /Meetings · Google Calendar/i }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Connect Google Calendar" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Client Architecture Presentation")).not.toBeInTheDocument();
    expect(screen.queryByText(/Open meeting channel/i)).not.toBeInTheDocument();
  });

  it("renders real synced Google Calendar meetings with Join button when connected", async () => {
    const start = new Date(Date.now() + 10 * 60_000).toISOString();
    const end = new Date(Date.now() + 40 * 60_000).toISOString();
    stubWorkspaceFetch({
      connected: true,
      events: [
        {
          id: "evt-1",
          connectionId: "conn-1",
          googleEventId: "g-1",
          summary: "Real Synced Standup",
          description: null,
          location: null,
          meetingLink: "https://meet.google.com/xyz-abcd-efg",
          startTime: start,
          endTime: end,
          isAllDay: false,
          status: "confirmed",
          attendees: [],
          reminderSentAt: null,
          lastDigestDate: null,
        },
      ],
    });
    renderWorkspaceApp();

    const meetingsBtn = await screen.findByRole("button", { name: /^Meetings$/i });
    fireEvent.click(meetingsBtn);

    await waitFor(() => {
      expect(screen.getByText("Real Synced Standup")).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /Join/i })).toHaveAttribute(
      "href",
      "https://meet.google.com/xyz-abcd-efg",
    );
  });
});
