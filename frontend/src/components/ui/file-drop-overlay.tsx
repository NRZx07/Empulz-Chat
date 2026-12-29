import { Upload } from "lucide-react";

interface FileDropOverlayProps {
  visible: boolean;
}

export function FileDropOverlay({ visible }: FileDropOverlayProps) {
  if (!visible) return null;
  return (
    <div
      data-testid="file-drop-overlay"
      className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center rounded-[inherit] border-2 border-dashed border-primary bg-[var(--bg-canvas)]/85 backdrop-blur-[2px]"
    >
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-primary/30 bg-[var(--bg-elevated)] px-6 py-4 shadow-lg">
        <Upload className="h-6 w-6 text-primary" aria-hidden="true" />
        <p className="text-sm font-semibold text-[var(--text-primary)]">Drop files to attach</p>
      </div>
    </div>
  );
}
