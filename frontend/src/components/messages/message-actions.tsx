import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  BellOff,
  Bookmark,
  Copy,
  Forward,
  Info,
  MailX,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Reply,
  Smile,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "../ui/button";
import { EmojiPicker } from "./emoji-picker";

type ReminderInput = { delaySeconds?: number; dueAt?: string };
type OpenMenu = "emoji" | "delete" | "more" | "reminder";

interface MessageActionsProps {
  isPinned: boolean;
  isSaved: boolean;
  /** Keeps the bar visible without a mouse, after a tap on the message */
  forceVisible: boolean;
  onReact?: (emoji: string) => void;
  onReply?: () => void;
  onEdit?: () => void;
  onDeleteForMe?: () => void;
  onDeleteForEveryone?: () => void;
  onTogglePin?: () => void;
  onMarkUnread?: () => void;
  onToggleSave?: () => void;
  onForward?: () => void;
  onRemind?: (input: ReminderInput, label: string) => void;
  onCopy?: () => void;
  onReplyPrivately?: () => void;
  /** Who received and read the message */
  onInfo?: () => void;
  isOwn: boolean;
}

const GAP = 8;
const EDGE = 8;

/** A panel next to its button, drawn above the page so the scrolling chat can't cut it off. */
function FloatingPanel({
  anchor,
  onClose,
  withArrow = false,
  children,
}: {
  anchor: HTMLElement;
  onClose: () => void;
  withArrow?: boolean;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const place = () => {
      const button = anchor.getBoundingClientRect();
      const { width, height } = panel.getBoundingClientRect();
      const fitsBelow = button.bottom + GAP + height + EDGE <= window.innerHeight;
      const isAbove = !fitsBelow && button.top - GAP - height >= EDGE;
      const center = button.left + button.width / 2;
      const left = Math.max(EDGE, Math.min(center - width / 2, window.innerWidth - width - EDGE));
      const top = isAbove
        ? button.top - GAP - height
        : Math.max(EDGE, Math.min(button.bottom + GAP, window.innerHeight - height - EDGE));
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
      panel.style.setProperty("--arrow-x", `${center - left}px`);
      panel.dataset.side = isAbove ? "above" : "below";
    };
    place();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    observer?.observe(panel);
    window.addEventListener("resize", place);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [anchor]);

  useEffect(() => {
    const handlePointerDown = (event: Event) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !anchor.contains(target)) onCloseRef.current();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onCloseRef.current();
      anchor.focus();
    };
    const handleScroll = (event: Event) => {
      if (!panelRef.current?.contains(event.target as Node)) onCloseRef.current();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("scroll", handleScroll, true);
    };
  }, [anchor]);

  return createPortal(
    <div ref={panelRef} className="group/panel fixed top-0 left-0 z-40">
      {withArrow && (
        <span
          aria-hidden="true"
          className="absolute left-(--arrow-x) z-10 h-3 w-3 -translate-x-1/2 rotate-45 border-[var(--border-subtle)] bg-[var(--bg-elevated)] group-data-[side=above]/panel:-bottom-1.5 group-data-[side=above]/panel:border-r group-data-[side=above]/panel:border-b group-data-[side=below]/panel:-top-1.5 group-data-[side=below]/panel:border-t group-data-[side=below]/panel:border-l"
        />
      )}
      {children}
    </div>,
    document.body,
  );
}

function ActionButton({
  label,
  icon: Icon,
  isActive = false,
  isDanger = false,
  hasMenu = false,
  isEmojiToggle = false,
  onClick,
}: {
  label: string;
  icon: ComponentType<{ className?: string }>;
  isActive?: boolean;
  isDanger?: boolean;
  hasMenu?: boolean;
  isEmojiToggle?: boolean;
  onClick: (button: HTMLButtonElement) => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={hasMenu ? isActive : undefined}
      data-emoji-toggle={isEmojiToggle ? "" : undefined}
      onClick={(event) => onClick(event.currentTarget)}
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
        isActive
          ? "border-primary/60 bg-[var(--bg-elevated)] text-primary"
          : `border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] ${
              isDanger
                ? "hover:border-danger/50 hover:text-danger"
                : "hover:border-primary/50 hover:text-text"
            }`
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}

function MenuItem({
  icon: Icon,
  label,
  isDanger = false,
  disabledReason,
  onClick,
}: {
  icon?: ComponentType<{ className?: string }>;
  label: string;
  isDanger?: boolean;
  disabledReason?: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={Boolean(disabledReason)}
      title={disabledReason}
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-[12.5px] font-medium whitespace-nowrap enabled:cursor-pointer enabled:hover:bg-[var(--bg-hover)] disabled:opacity-45 focus-visible:outline-none focus-visible:bg-[var(--bg-hover)] ${
        isDanger ? "text-danger" : "text-text"
      }`}
    >
      {Icon && <Icon className="h-4 w-4 shrink-0" />}
      <span>{label}</span>
    </button>
  );
}

const MENU_CLASS =
  "w-max min-w-[180px] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-xl divide-y divide-[var(--border-hairline)]";

function ReminderMenu({ onPick }: { onPick: (input: ReminderInput, label: string) => void }) {
  const [isCustom, setIsCustom] = useState(false);
  const [customAt, setCustomAt] = useState("");
  return (
    <div role="menu" aria-label="Schedule reminder" className={MENU_CLASS}>
      <MenuItem
        label="In 20 minutes"
        onClick={() => onPick({ delaySeconds: 20 * 60 }, "20 minutes")}
      />
      <MenuItem label="In 1 hour" onClick={() => onPick({ delaySeconds: 60 * 60 }, "1 hour")} />
      <MenuItem
        label="In 3 hours"
        onClick={() => onPick({ delaySeconds: 3 * 60 * 60 }, "3 hours")}
      />
      <MenuItem
        label="Tomorrow at 9:00 AM"
        onClick={() => {
          const tomorrow = new Date();
          tomorrow.setDate(tomorrow.getDate() + 1);
          tomorrow.setHours(9, 0, 0, 0);
          onPick({ dueAt: tomorrow.toISOString() }, "Tomorrow at 9:00 AM");
        }}
      />
      <MenuItem label="Custom..." onClick={() => setIsCustom((open) => !open)} />
      {isCustom && (
        <div className="space-y-1.5 p-2">
          <input
            type="datetime-local"
            aria-label="Reminder time"
            value={customAt}
            onChange={(event) => setCustomAt(event.target.value)}
            className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-text"
          />
          <Button
            size="sm"
            disabled={!customAt}
            onClick={() => {
              const date = new Date(customAt);
              if (Number.isNaN(date.getTime())) return;
              onPick({ dueAt: date.toISOString() }, date.toLocaleString());
            }}
            className="h-7 w-full text-[11px]"
          >
            Set reminder
          </Button>
        </div>
      )}
    </div>
  );
}

/** The "+" after the reactions of a message. */
export function AddReactionButton({ onPick }: { onPick: (emoji: string) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        aria-label="Add reaction"
        aria-expanded={Boolean(anchor)}
        data-emoji-toggle
        title="Add reaction"
        onClick={(event) => {
          const button = event.currentTarget;
          setAnchor((current) => (current ? null : button));
        }}
        className="w-7 h-7 rounded-full bg-surface hover:bg-subtle border border-[var(--border-hairline)] text-muted hover:text-text flex items-center justify-center text-[13px] cursor-pointer transition-colors"
      >
        +
      </button>
      {anchor && (
        <FloatingPanel anchor={anchor} onClose={() => setAnchor(null)}>
          <EmojiPicker
            onClose={() => setAnchor(null)}
            onSelect={(emoji) => {
              setAnchor(null);
              onPick(emoji);
            }}
          />
        </FloatingPanel>
      )}
    </>
  );
}

/** The row of buttons on a message: react, reply, edit, delete, pin and more. */
export function MessageActions(props: MessageActionsProps) {
  const [open, setOpen] = useState<{ menu: OpenMenu; anchor: HTMLElement } | null>(null);
  const close = () => setOpen(null);
  const toggle = (menu: OpenMenu) => (anchor: HTMLElement) =>
    setOpen((current) =>
      current && (current.menu === menu || current.anchor === anchor) ? null : { menu, anchor },
    );
  const run = (action?: () => void) => () => {
    close();
    action?.();
  };
  const menu = open?.menu;
  const hasMore = Boolean(
    props.onMarkUnread ||
    props.onToggleSave ||
    props.onForward ||
    props.onRemind ||
    props.onCopy ||
    props.onReplyPrivately ||
    props.onInfo,
  );

  return (
    // Beside the box; in a narrow chat, where that has no room, on its top edge. Without a mouse it
    // takes no space until the message is tapped, then it wraps below a wide box.
    <div
      role="group"
      aria-label="Message actions"
      className={`relative z-10 mt-1 flex shrink-0 items-center gap-1.5 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100 [@media(hover:hover)]:@max-[640px]:absolute [@media(hover:hover)]:@max-[640px]:-top-6 [@media(hover:hover)]:@max-[640px]:right-2 ${
        open || props.forceVisible
          ? "opacity-100 pointer-events-auto"
          : "pointer-events-none opacity-0 [@media(hover:none)]:hidden"
      }`}
    >
      {props.onReact && (
        <ActionButton
          label="Add reaction"
          icon={Smile}
          hasMenu
          isEmojiToggle
          isActive={menu === "emoji"}
          onClick={toggle("emoji")}
        />
      )}
      {props.onReply && (
        <ActionButton label="Reply in thread" icon={Reply} onClick={run(props.onReply)} />
      )}
      {props.onEdit && (
        <ActionButton label="Edit message" icon={Pencil} onClick={run(props.onEdit)} />
      )}
      {(props.onDeleteForMe || props.onDeleteForEveryone) && (
        <ActionButton
          label="Delete message"
          icon={Trash2}
          hasMenu
          isDanger
          isActive={menu === "delete"}
          onClick={toggle("delete")}
        />
      )}
      {props.onTogglePin && (
        <ActionButton
          label={props.isPinned ? "Unpin from channel" : "Pin to channel"}
          icon={props.isPinned ? PinOff : Pin}
          onClick={run(props.onTogglePin)}
        />
      )}
      {hasMore && (
        <ActionButton
          label="More actions"
          icon={MoreHorizontal}
          hasMenu
          isActive={menu === "more" || menu === "reminder"}
          onClick={toggle("more")}
        />
      )}

      {open && (
        <FloatingPanel
          key={open.menu}
          anchor={open.anchor}
          onClose={close}
          withArrow={open.menu === "delete"}
        >
          {open.menu === "emoji" && (
            <EmojiPicker
              onClose={close}
              onSelect={(emoji) => {
                close();
                props.onReact?.(emoji);
              }}
            />
          )}
          {open.menu === "delete" && (
            <div role="menu" aria-label="Delete message" className={MENU_CLASS}>
              {props.onDeleteForMe && (
                <MenuItem icon={Trash2} label="Delete from me" onClick={run(props.onDeleteForMe)} />
              )}
              {props.onDeleteForEveryone && (
                <MenuItem
                  icon={Users}
                  label="Delete from everyone"
                  isDanger
                  onClick={run(props.onDeleteForEveryone)}
                />
              )}
            </div>
          )}
          {open.menu === "more" && (
            <div role="menu" aria-label="More actions" className={MENU_CLASS}>
              {props.onMarkUnread && (
                <MenuItem icon={MailX} label="Mark as unread" onClick={run(props.onMarkUnread)} />
              )}
              {props.onToggleSave && (
                <MenuItem
                  icon={Bookmark}
                  label={props.isSaved ? "Remove from saved" : "Save item"}
                  onClick={run(props.onToggleSave)}
                />
              )}
              {props.onForward && (
                <MenuItem icon={Forward} label="Forward" onClick={run(props.onForward)} />
              )}
              {props.onRemind && (
                <MenuItem
                  icon={BellOff}
                  label="Remind me"
                  onClick={() => setOpen({ menu: "reminder", anchor: open.anchor })}
                />
              )}
              {props.onCopy && <MenuItem icon={Copy} label="Copy" onClick={run(props.onCopy)} />}
              {props.onReplyPrivately && (
                <MenuItem
                  icon={Reply}
                  label="Reply privately"
                  disabledReason={props.isOwn ? "You wrote this message" : undefined}
                  onClick={run(props.onReplyPrivately)}
                />
              )}
              {props.onInfo && (
                <MenuItem icon={Info} label="Message info" onClick={run(props.onInfo)} />
              )}
            </div>
          )}
          {open.menu === "reminder" && (
            <ReminderMenu
              onPick={(input, label) => {
                close();
                props.onRemind?.(input, label);
              }}
            />
          )}
        </FloatingPanel>
      )}
    </div>
  );
}
