import { useRef, useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";

const VIEW = 256;
const OUTPUT = 512;
const MAX_ZOOM = 4;
const KEY_STEP = 8;

interface Crop {
  /** Center of the square, in pixels of the picture */
  x: number;
  y: number;
  /** 1: the square is as large as the picture allows */
  zoom: number;
}

/** The square that is cut out, always inside the picture. */
export function cropSquare(width: number, height: number, crop: Crop) {
  const size = Math.min(width, height) / crop.zoom;
  const inside = (center: number, length: number) =>
    Math.max(0, Math.min(center - size / 2, length - size));
  return { x: inside(crop.x, width), y: inside(crop.y, height), size };
}

/** Lets the user move and zoom a chosen picture inside the round frame of a profile picture. */
export function CropPhotoDialog({
  url,
  onCancel,
  onCropped,
  onUnreadable,
}: {
  url: string;
  onCancel: () => void;
  onCropped: (picture: Blob) => void;
  onUnreadable: () => void;
}) {
  const imageRef = useRef<HTMLImageElement>(null);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const [picture, setPicture] = useState<{ width: number; height: number } | null>(null);
  const [crop, setCrop] = useState<Crop>({ x: 0, y: 0, zoom: 1 });

  const { width, height } = picture ?? { width: 1, height: 1 };
  const square = cropSquare(width, height, crop);
  const scale = VIEW / square.size;

  const change = (update: (center: Crop, pixel: number) => Crop) =>
    setCrop((current) => {
      const { x, y, size } = cropSquare(width, height, current);
      // From the shown center, so a move past the edge does not have to be undone first
      const next = update({ x: x + size / 2, y: y + size / 2, zoom: current.zoom }, size / VIEW);
      return { ...next, zoom: Math.max(1, Math.min(MAX_ZOOM, next.zoom)) };
    });
  const move = (dx: number, dy: number) =>
    change((center, pixel) => ({
      ...center,
      x: center.x - dx * pixel,
      y: center.y - dy * pixel,
    }));
  const setZoom = (zoom: number) => change((center) => ({ ...center, zoom }));

  const save = () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.round(Math.min(OUTPUT, square.size));
    const context = canvas.getContext("2d");
    if (!context || !imageRef.current) return onUnreadable();
    context.imageSmoothingQuality = "high";
    context.drawImage(
      imageRef.current,
      square.x,
      square.y,
      square.size,
      square.size,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    // Browsers that cannot write WebP give a PNG
    canvas.toBlob((blob) => (blob ? onCropped(blob) : onUnreadable()), "image/webp", 0.92);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Crop your photo</DialogTitle>
          <DialogDescription>
            Drag the photo to move it, and zoom to fit the circle.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-4">
          <div
            role="group"
            tabIndex={0}
            aria-label="Photo position. Drag, or use the arrow keys."
            style={{ width: VIEW, height: VIEW }}
            className="relative touch-none overflow-hidden rounded-xl bg-black select-none cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            onPointerDown={(event) => {
              if (!event.isPrimary) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              pointerRef.current = { x: event.clientX, y: event.clientY };
            }}
            onPointerMove={(event) => {
              const last = pointerRef.current;
              if (!last || !event.isPrimary) return;
              // Not movementX: browsers disagree on it when the screen is scaled
              move(event.clientX - last.x, event.clientY - last.y);
              pointerRef.current = { x: event.clientX, y: event.clientY };
            }}
            onLostPointerCapture={() => {
              pointerRef.current = null;
            }}
            onKeyDown={(event) => {
              const step = {
                ArrowLeft: [-KEY_STEP, 0],
                ArrowRight: [KEY_STEP, 0],
                ArrowUp: [0, -KEY_STEP],
                ArrowDown: [0, KEY_STEP],
              }[event.key];
              if (!step) return;
              event.preventDefault();
              move(step[0]!, step[1]!);
            }}
          >
            <img
              ref={imageRef}
              src={url}
              alt=""
              draggable={false}
              onLoad={(event) => {
                const { naturalWidth, naturalHeight } = event.currentTarget;
                setPicture({ width: naturalWidth, height: naturalHeight });
                setCrop({ x: naturalWidth / 2, y: naturalHeight / 2, zoom: 1 });
              }}
              onError={onUnreadable}
              style={{
                width: width * scale,
                height: height * scale,
                transform: `translate(${-square.x * scale}px, ${-square.y * scale}px)`,
              }}
              className={`max-w-none ${picture ? "" : "invisible"}`}
            />
            {/* Dims what the round picture will not show */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/80 shadow-[0_0_0_200px_rgb(0_0_0/0.55)]"
            />
          </div>
          <div className="flex w-64 items-center gap-2.5 text-muted">
            <ZoomOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <input
              type="range"
              aria-label="Zoom"
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              value={crop.zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
              className="min-w-0 flex-1 cursor-pointer"
            />
            <ZoomIn className="h-4 w-4 shrink-0" aria-hidden="true" />
          </div>
          <div className="flex w-full justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="button" onClick={save} disabled={!picture}>
              Save photo
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
