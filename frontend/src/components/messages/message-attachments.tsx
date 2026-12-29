import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  FileText,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  isPlayableAudioMimeType,
  isPlayableVideoMimeType,
  isPreviewImageMimeType,
} from "@empulz/shared";
import { HEALTH_BASE_URL } from "../../lib/env";
import { rememberDownload } from "../../lib/downloads";
import type { AttachmentDto } from "../../lib/message-cache";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";

export function sanitizeAttachmentUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    if (trimmed.startsWith("/api/v1/") && HEALTH_BASE_URL !== "/api") {
      return `${HEALTH_BASE_URL}${trimmed}`;
    }
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

export function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface ImagePreview {
  images: AttachmentDto[];
  startId: string;
}

/** One photo in full, with arrows (also on the keyboard) to the others of the same message. */
export function ImageLightbox({
  images,
  startId,
  workspaceId,
  onClose,
}: ImagePreview & { workspaceId?: string; onClose: () => void }) {
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      images.findIndex((image) => image.id === startId),
    ),
  );
  const [zoom, setZoom] = useState(100);
  const image = images[index];
  const url = image && sanitizeAttachmentUrl(image.url);
  if (!image || !url) return null;

  const hasMany = images.length > 1;
  const step = (by: number) => {
    setIndex((current) => (current + by + images.length) % images.length);
    setZoom(100);
  };
  const arrowClass =
    "absolute top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-w-3xl"
        onKeyDown={(event) => {
          if (!hasMany || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
          event.preventDefault();
          step(event.key === "ArrowLeft" ? -1 : 1);
        }}
      >
        <DialogHeader>
          <DialogTitle className="truncate text-sm">{image.fileName}</DialogTitle>
          <DialogDescription aria-live="polite">
            {hasMany && `${index + 1} of ${images.length} · `}
            {formatAttachmentSize(image.fileSize)}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="relative">
            <div className="flex h-[60vh] items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 overflow-auto">
              <img
                key={image.id}
                src={url}
                alt={image.fileName}
                style={{ transform: `scale(${zoom / 100})`, transition: "transform 150ms ease" }}
                className="max-h-full max-w-full object-contain rounded"
              />
            </div>
            {hasMany && (
              <>
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={() => step(-1)}
                  className={`${arrowClass} left-2`}
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={() => step(1)}
                  className={`${arrowClass} right-2`}
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Button
                size="icon"
                variant="outline"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(75, z - 25))}
                className="h-8 w-8"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </Button>
              <span className="text-xs text-[var(--text-secondary)] w-12 text-center tabular-nums">
                {zoom}%
              </span>
              <Button
                size="icon"
                variant="outline"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(200, z + 25))}
                className="h-8 w-8"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="icon"
                variant="outline"
                aria-label="Reset zoom"
                onClick={() => setZoom(100)}
                className="h-8 w-8"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
            </div>
            <a
              href={url}
              download={image.fileName}
              onClick={() => rememberDownload(workspaceId, image)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] px-3 py-1.5 text-xs font-medium text-white transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </a>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface MessageAttachmentsProps {
  attachments: AttachmentDto[];
  workspaceId?: string;
  hasText: boolean;
  /** All photos that can be opened, and the clicked one */
  onPreviewImage?: (preview: ImagePreview) => void;
}

export function MessageAttachments({
  attachments,
  workspaceId,
  hasText,
  onPreviewImage,
}: MessageAttachmentsProps) {
  const [expanded, setExpanded] = useState(false);
  const [internalPreview, setInternalPreview] = useState<ImagePreview | null>(null);

  if (attachments.length === 0) return null;

  const imageAttachments = attachments.filter((att) => isPreviewImageMimeType(att.mimeType));
  const openPreview = (att: AttachmentDto) =>
    (onPreviewImage ?? setInternalPreview)({
      images: imageAttachments.filter(
        (image) => image.quarantineStatus !== "infected" && sanitizeAttachmentUrl(image.url),
      ),
      startId: att.id,
    });
  const videoAttachments = attachments.filter((att) => isPlayableVideoMimeType(att.mimeType));
  const audioAttachments = attachments.filter((att) => isPlayableAudioMimeType(att.mimeType));
  const fileAttachments = attachments.filter(
    (att) =>
      !isPreviewImageMimeType(att.mimeType) &&
      !isPlayableVideoMimeType(att.mimeType) &&
      !isPlayableAudioMimeType(att.mimeType),
  );

  const hiddenCount = !expanded && imageAttachments.length > 6 ? imageAttachments.length - 6 : 0;
  const visibleImages = hiddenCount > 0 ? imageAttachments.slice(0, 6) : imageAttachments;

  return (
    <div className={hasText ? "mt-2 space-y-2" : "space-y-2"} aria-label="Message attachments">
      {imageAttachments.length === 1 && (
        <div className="flex flex-wrap gap-2.5">
          {imageAttachments.map((att) => {
            if (att.quarantineStatus === "infected") {
              return (
                <div
                  key={att.id}
                  data-testid="attachment-quarantined"
                  className="flex items-center gap-2 rounded-lg border border-danger/30 bg-[var(--status-danger-soft)] px-3 py-2 text-xs text-danger"
                >
                  <span className="font-medium blur-[2px] select-none">{att.fileName}</span>
                  <span className="font-semibold">Quarantined (blocked)</span>
                </div>
              );
            }
            const previewUrl = sanitizeAttachmentUrl(att.thumbnailUrl || att.url);
            if (!previewUrl) return null;
            return (
              <button
                key={att.id}
                type="button"
                aria-label={`Preview ${att.fileName}`}
                onClick={() => openPreview(att)}
                className="group/img relative overflow-hidden rounded-lg border border-[var(--border-hairline)] hover:border-primary/50 bg-[var(--bg-elevated)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors"
              >
                <img
                  src={previewUrl}
                  alt={att.fileName}
                  loading="lazy"
                  data-testid="attachment-image"
                  className="max-h-52 w-full sm:w-auto max-w-full sm:max-w-xs object-cover transition-transform duration-200 group-hover/img:scale-[1.03]"
                />
              </button>
            );
          })}
        </div>
      )}

      {imageAttachments.length >= 2 && (
        <div
          data-testid="attachment-image-grid"
          className="grid grid-cols-2 sm:grid-cols-3 gap-2 w-[360px] sm:w-[420px] max-w-full"
        >
          {visibleImages.map((att, idx) => {
            const isOverflowTile = idx === 5 && hiddenCount > 0;
            if (att.quarantineStatus === "infected") {
              if (isOverflowTile) {
                return (
                  <button
                    key={att.id}
                    type="button"
                    data-testid="attachment-image-more"
                    aria-label={`Show ${hiddenCount} more photos`}
                    onClick={() => setExpanded(true)}
                    className="relative aspect-square overflow-hidden rounded-lg border border-danger/30 bg-[var(--status-danger-soft)] flex flex-col items-center justify-center p-2 text-xs text-danger cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                  >
                    <span className="text-base font-bold">+{hiddenCount}</span>
                  </button>
                );
              }
              return (
                <div
                  key={att.id}
                  data-testid="attachment-quarantined"
                  className="aspect-square flex flex-col items-center justify-center gap-1 rounded-lg border border-danger/30 bg-[var(--status-danger-soft)] p-2 text-center text-[11px] text-danger"
                >
                  <span className="font-medium blur-[2px] select-none truncate max-w-full">
                    {att.fileName}
                  </span>
                  <span className="font-semibold">Quarantined (blocked)</span>
                </div>
              );
            }
            const previewUrl = sanitizeAttachmentUrl(att.thumbnailUrl || att.url);
            if (!previewUrl) return null;
            if (isOverflowTile) {
              return (
                <button
                  key={att.id}
                  type="button"
                  data-testid="attachment-image-more"
                  aria-label={`Show ${hiddenCount} more photos (${att.fileName})`}
                  onClick={() => setExpanded(true)}
                  className="group/img relative aspect-square overflow-hidden rounded-lg border border-[var(--border-hairline)] hover:border-primary/50 bg-[var(--bg-elevated)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors"
                >
                  <img
                    src={previewUrl}
                    alt={att.fileName}
                    loading="lazy"
                    data-testid="attachment-image"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                    <span className="text-lg font-bold text-white">+{hiddenCount}</span>
                  </div>
                </button>
              );
            }
            return (
              <button
                key={att.id}
                type="button"
                aria-label={`Preview ${att.fileName}`}
                onClick={() => openPreview(att)}
                className="group/img relative aspect-square overflow-hidden rounded-lg border border-[var(--border-hairline)] hover:border-primary/50 bg-[var(--bg-elevated)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring transition-colors"
              >
                <img
                  src={previewUrl}
                  alt={att.fileName}
                  loading="lazy"
                  data-testid="attachment-image"
                  className="h-full w-full object-cover transition-transform duration-200 group-hover/img:scale-[1.03]"
                />
              </button>
            );
          })}
        </div>
      )}

      {videoAttachments.length > 0 && (
        <div className="flex flex-col gap-2">
          {videoAttachments.map((att) => {
            if (att.quarantineStatus === "infected") {
              return (
                <div
                  key={att.id}
                  data-testid="attachment-quarantined"
                  className="flex items-center gap-2 rounded-lg border border-danger/30 bg-[var(--status-danger-soft)] px-3.5 py-2.5 text-xs text-danger max-w-full sm:max-w-sm"
                >
                  <span className="font-medium blur-[2px] select-none truncate">
                    {att.fileName}
                  </span>
                  <span className="font-semibold shrink-0">Quarantined (blocked)</span>
                </div>
              );
            }
            const safeUrl = sanitizeAttachmentUrl(att.url);
            if (!safeUrl) return null;
            return (
              <div
                key={att.id}
                data-testid="attachment-video"
                className="w-[448px] max-w-full space-y-1"
              >
                <video
                  controls
                  preload="metadata"
                  src={safeUrl}
                  aria-label={att.fileName}
                  className="max-h-72 w-full rounded-lg border border-[var(--border-hairline)] bg-black"
                />
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span className="truncate">{att.fileName}</span>
                  <a
                    href={safeUrl}
                    download={att.fileName}
                    onClick={() => rememberDownload(workspaceId, att)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline shrink-0 ml-2"
                  >
                    Download
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {audioAttachments.length > 0 && (
        <div className="flex flex-col gap-2">
          {audioAttachments.map((att) => {
            if (att.quarantineStatus === "infected") {
              return (
                <div
                  key={att.id}
                  data-testid="attachment-quarantined"
                  className="flex items-center gap-2 rounded-lg border border-danger/30 bg-[var(--status-danger-soft)] px-3.5 py-2.5 text-xs text-danger max-w-full sm:max-w-sm"
                >
                  <span className="font-medium blur-[2px] select-none truncate">
                    {att.fileName}
                  </span>
                  <span className="font-semibold shrink-0">Quarantined (blocked)</span>
                </div>
              );
            }
            const safeUrl = sanitizeAttachmentUrl(att.url);
            if (!safeUrl) return null;
            return (
              <div
                key={att.id}
                data-testid="attachment-audio"
                className="flex flex-col gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 w-[384px] max-w-full"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[var(--text-primary)] truncate">
                    {att.fileName}
                  </span>
                  <a
                    href={safeUrl}
                    download={att.fileName}
                    onClick={() => rememberDownload(workspaceId, att)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-[var(--text-muted)] hover:underline shrink-0"
                  >
                    Download
                  </a>
                </div>
                <audio
                  controls
                  preload="metadata"
                  src={safeUrl}
                  aria-label={att.fileName}
                  className="w-full h-9"
                />
              </div>
            );
          })}
        </div>
      )}

      {fileAttachments.length > 0 && (
        <div className="flex flex-wrap gap-2.5">
          {fileAttachments.map((att) => {
            if (att.quarantineStatus === "infected") {
              return (
                <div
                  key={att.id}
                  data-testid="attachment-quarantined"
                  className="flex items-center gap-2 h-[58px] w-[260px] rounded-lg border border-danger/30 bg-[var(--status-danger-soft)] px-3.5 text-xs text-danger max-w-full"
                >
                  <span className="font-medium blur-[2px] select-none truncate">
                    {att.fileName}
                  </span>
                  <span className="font-semibold shrink-0">Quarantined (blocked)</span>
                </div>
              );
            }
            const safeUrl = sanitizeAttachmentUrl(att.url);
            const FileIcon = att.mimeType === "application/zip" ? FileArchive : FileText;
            return (
              <div
                key={att.id}
                data-testid="attachment-file-card"
                className="flex items-center gap-3 h-[58px] w-[260px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 text-xs max-w-full"
              >
                <div className="p-2 rounded-lg bg-[var(--accent-primary-soft)] border border-primary/25 text-primary shrink-0">
                  <FileIcon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div
                    title={att.fileName}
                    className="font-medium text-[var(--text-primary)] truncate"
                  >
                    {att.fileName}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {formatAttachmentSize(att.fileSize)}
                  </div>
                </div>
                {safeUrl && (
                  <a
                    href={safeUrl}
                    download={att.fileName}
                    onClick={() => rememberDownload(workspaceId, att)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Download ${att.fileName}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}

      {internalPreview && (
        <ImageLightbox
          {...internalPreview}
          workspaceId={workspaceId}
          onClose={() => setInternalPreview(null)}
        />
      )}
    </div>
  );
}
