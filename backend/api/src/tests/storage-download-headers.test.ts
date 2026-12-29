import { describe, expect, it } from "vitest";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { resolveDownloadHeaders } from "../storage/storage-service.js";
import { createS3StorageService } from "../storage/s3-storage.js";

describe("Storage download headers & S3 presigned response overrides", () => {
  it("serves only safe types inline and forces attachment + octet-stream for HTML, SVG, Office docs, and unknown types", () => {
    expect(resolveDownloadHeaders("image/png", "photo.png")).toEqual({
      contentType: "image/png",
      contentDisposition: "inline; filename=\"photo.png\"; filename*=UTF-8''photo.png",
    });
    expect(resolveDownloadHeaders("video/mp4", "clip.mp4").contentDisposition).toMatch(/^inline;/);
    expect(resolveDownloadHeaders("audio/mpeg", "song.mp3").contentDisposition).toMatch(/^inline;/);
    expect(resolveDownloadHeaders("application/pdf", "doc.pdf").contentDisposition).toMatch(
      /^inline;/,
    );

    for (const [mime, name] of [
      ["text/html", "evil.html"],
      ["image/svg+xml", "vector.svg"],
      ["application/javascript", "run.js"],
      ["application/xml", "feed.xml"],
      [
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "report (final).docx",
      ],
      ["application/octet-stream", "unknown"],
    ] as const) {
      const resolved = resolveDownloadHeaders(mime, name);
      expect(resolved.contentType).toBe("application/octet-stream");
      expect(resolved.contentDisposition).toMatch(/^attachment;/);
      expect(resolved.contentDisposition).toContain("filename*=UTF-8''");
    }
  });

  it("passes ResponseContentType and ResponseContentDisposition into S3 GetObjectCommand", async () => {
    let capturedCommand: GetObjectCommand | null = null;
    const s3 = createS3StorageService(
      {
        bucket: "test-bucket",
        region: "auto",
        accessKeyId: "test-key",
        secretAccessKey: "test-secret",
      },
      {
        presignFn: async (_client, command) => {
          if (command instanceof GetObjectCommand) {
            capturedCommand = command;
          }
          return "https://s3.example.com/presigned";
        },
      },
    );

    const headers = resolveDownloadHeaders("text/html", "payload.html");
    const url = await s3.createDownloadPresignedUrl("ws--123--payload.html", {
      responseContentType: headers.contentType,
      responseContentDisposition: headers.contentDisposition,
    });

    expect(url).toBe("https://s3.example.com/presigned");
    expect(capturedCommand).not.toBeNull();
    expect(capturedCommand!.input.ResponseContentType).toBe("application/octet-stream");
    expect(capturedCommand!.input.ResponseContentDisposition).toMatch(/^attachment;/);
  });
});
