import { useEffect, useRef, useState, type DragEvent } from "react";

export function hasFilesInDragEvent(dataTransfer: DataTransfer | null | undefined): boolean {
  if (!dataTransfer) return false;
  return Array.from(dataTransfer.types ?? []).includes("Files");
}

export function hasDirectoryInDataTransfer(dataTransfer: DataTransfer | null | undefined): boolean {
  if (!dataTransfer?.items) return false;
  return Array.from(dataTransfer.items).some((item) => {
    if (item.kind !== "file") return false;
    const entry = item.webkitGetAsEntry?.();
    return entry?.isDirectory === true;
  });
}

export function extractClipboardFiles(
  clipboardData: DataTransfer | null | undefined,
): File[] | null {
  if (!clipboardData) return null;
  const files = Array.from(clipboardData.files ?? []);
  if (files.length === 0) return null;

  const plain = clipboardData.getData("text/plain")?.trim() ?? "";
  const html = clipboardData.getData("text/html")?.trim() ?? "";
  // Excel/Word copies include both non-empty text/plain and text/html alongside an image snapshot.
  // Keep text paste in that case instead of attaching the snapshot.
  if (plain.length > 0 && html.length > 0) {
    return null;
  }

  return files;
}

export function isEditableOrDialogTarget(target: EventTarget | null): boolean {
  const checkEl = (el: Element | null): boolean => {
    if (!el) return false;
    return Boolean(
      el.closest(
        'input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="dialog"], [aria-modal="true"]',
      ),
    );
  };

  if (target instanceof Element && checkEl(target)) {
    return true;
  }
  if (typeof document !== "undefined" && document.activeElement instanceof Element) {
    return checkEl(document.activeElement);
  }
  return false;
}

interface UseFileDropZoneOptions {
  enabled: boolean;
  onFiles: (files: File[]) => void;
  onFolderRejected: () => void;
}

export function useFileDropZone({ enabled, onFiles, onFolderRejected }: UseFileDropZoneOptions) {
  const [isDragOver, setIsDragOver] = useState(false);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    if (!isDragOver) return;
    const clear = () => {
      dragDepthRef.current = 0;
      setIsDragOver(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") clear();
    };
    const onDragLeaveWindow = (e: globalThis.DragEvent) => {
      if (e.relatedTarget === null) clear();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("dragleave", onDragLeaveWindow);
    window.addEventListener("drop", clear);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("dragleave", onDragLeaveWindow);
      window.removeEventListener("drop", clear);
      window.removeEventListener("blur", clear);
    };
  }, [isDragOver]);

  const dragProps = {
    onDragEnter: (e: DragEvent<HTMLElement>) => {
      if (!hasFilesInDragEvent(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!enabled) return;
      dragDepthRef.current += 1;
      setIsDragOver(true);
    },
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!hasFilesInDragEvent(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!enabled) return;
      if (!isDragOver) setIsDragOver(true);
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => {
      if (!hasFilesInDragEvent(e.dataTransfer)) return;
      e.stopPropagation();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      const related = e.relatedTarget as Node | null;
      if (dragDepthRef.current === 0 || (related && !e.currentTarget.contains(related))) {
        dragDepthRef.current = 0;
        setIsDragOver(false);
      }
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      if (!hasFilesInDragEvent(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      dragDepthRef.current = 0;
      setIsDragOver(false);
      if (!enabled) return;
      if (hasDirectoryInDataTransfer(e.dataTransfer)) {
        onFolderRejected();
        return;
      }
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length > 0) {
        onFiles(files);
      }
    },
  };

  return { isDragOver: enabled && isDragOver, dragProps };
}

export function useGlobalFileDropGuard() {
  useEffect(() => {
    const preventFileNavigation = (e: globalThis.DragEvent) => {
      if (hasFilesInDragEvent(e.dataTransfer)) {
        e.preventDefault();
      }
    };
    window.addEventListener("dragover", preventFileNavigation);
    window.addEventListener("drop", preventFileNavigation);
    return () => {
      window.removeEventListener("dragover", preventFileNavigation);
      window.removeEventListener("drop", preventFileNavigation);
    };
  }, []);
}
