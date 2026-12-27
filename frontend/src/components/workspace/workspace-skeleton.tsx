/**
 * The empty panels of the workspace, shown while it loads so they don't disappear on a refresh.
 * index.html holds a copy of these panels for the moment before this code has loaded.
 */
export function WorkspaceSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="flex h-dvh min-h-0 w-full flex-1 flex-col overflow-hidden"
    >
      <div className="h-[57px] shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-rail)] sm:hidden" />
      <div className="relative flex min-h-0 flex-1 overflow-hidden sm:gap-2.5 sm:p-2.5">
        <div className="glass-panel hidden w-[58px] shrink-0 rounded-[20px] sm:block" />
        <div className="glass-sidebar hidden w-[248px] shrink-0 lg:block" />
        <div className="glass-panel chat-stage relative flex min-w-0 flex-1 items-center justify-center overflow-hidden text-sm text-muted max-sm:border-0 sm:rounded-[20px]">
          <span>Loading...</span>
        </div>
      </div>
    </div>
  );
}
