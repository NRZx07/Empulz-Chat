import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { LogOut, SlidersHorizontal, Smile, User } from "lucide-react";
import { useDismiss } from "../../hooks/useDismiss";
import { signOut } from "../../lib/sign-out";
import type { WorkspaceMemberDto } from "../../lib/workspace-api";
import { useAuthStore } from "../../stores/auth";
import { useRealtimeStore } from "../../stores/realtime";
import { getInitials } from "../messages/message-list";
import { AvatarContent } from "../ui/avatar-content";
import { StatusModal } from "./status-modal";

const ITEM_CLASS =
  "w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-[var(--radius-row)] hover:bg-[var(--bg-hover)] text-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";

/** The user's own avatar in the top right corner, with the account options behind it. */
export function AccountMenu({
  workspaceId,
  member,
}: {
  workspaceId: string;
  /** The user as a member of this workspace: carries the custom status */
  member?: WorkspaceMemberDto;
}) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isOnline = useRealtimeStore((s) =>
    Boolean(user && (s.presenceByWorkspace[workspaceId]?.[user.id] ?? s.status === "open")),
  );
  const [openedAt, setOpenedAt] = useState<number | null>(null);
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const isOpen = openedAt !== null;
  const close = () => setOpenedAt(null);
  const rootRef = useDismiss<HTMLDivElement>(isOpen, close);

  if (!user) return null;

  const expiresAt = member?.customStatusExpiresAt;
  const hasStatus =
    Boolean(member?.customStatusText) &&
    !(expiresAt && openedAt !== null && new Date(expiresAt).getTime() <= openedAt);
  const avatar = <AvatarContent userId={user.id}>{getInitials(user.displayName)}</AvatarContent>;

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpenedAt(isOpen ? null : Date.now())}
        aria-label="Your account"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        title={user.displayName}
        className="relative block rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        <span className="brand-fill w-9 h-9 rounded-full flex items-center justify-center text-[12.5px] font-semibold">
          {avatar}
        </span>
        <span
          aria-hidden="true"
          className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-[var(--bg-elevated)] ${
            isOnline ? "bg-forest" : "bg-muted"
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Account menu"
          className="absolute right-0 top-full mt-1.5 w-64 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-surface shadow-[var(--shadow-lg)] p-1.5 z-40 text-[13px]"
        >
          <div className="flex flex-col items-center gap-0.5 px-3 pt-3 pb-3 text-center">
            <span className="brand-fill mb-1.5 w-14 h-14 rounded-2xl flex items-center justify-center text-lg font-semibold">
              {avatar}
            </span>
            <span className="max-w-full truncate text-[15px] font-semibold text-text">
              {user.displayName}
            </span>
            <span className="max-w-full truncate text-xs text-muted" title={user.email}>
              {user.email}
            </span>
            {hasStatus && (
              <span className="max-w-full truncate pt-1 text-xs text-[var(--text-secondary)]">
                {member?.customStatusEmoji} {member?.customStatusText}
              </span>
            )}
          </div>
          <div className="h-px bg-[var(--border-hairline)] my-1" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              setIsStatusOpen(true);
            }}
            className={ITEM_CLASS}
          >
            <Smile className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            Update your status
          </button>
          <Link to="/settings/profile" role="menuitem" onClick={close} className={ITEM_CLASS}>
            <User className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            My profile
          </Link>
          <Link
            to="/settings/profile#preferences"
            role="menuitem"
            onClick={close}
            className={ITEM_CLASS}
          >
            <SlidersHorizontal className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            Preferences
          </Link>
          <div className="h-px bg-[var(--border-hairline)] my-1" />
          <button
            type="button"
            role="menuitem"
            onClick={() => void signOut().then(() => navigate("/login"))}
            className={`${ITEM_CLASS} hover:text-danger`}
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}

      <StatusModal
        key={`${user.id}-${member?.customStatusEmoji ?? ""}-${member?.customStatusText ?? ""}`}
        open={isStatusOpen}
        onOpenChange={setIsStatusOpen}
        workspaceId={workspaceId}
        currentUserId={user.id}
        initialEmoji={member?.customStatusEmoji}
        initialText={member?.customStatusText}
      />
    </div>
  );
}
