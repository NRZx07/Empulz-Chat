import type { JSONContent } from "@tiptap/react";
import { toSafeHttpUrl } from "./markdown-lite";

function serializeInlineMarks(node: JSONContent): string {
  if (node.type === "hardBreak") {
    return "\n";
  }
  if (node.type === "mention") {
    const label =
      (node.attrs?.label as string | undefined) ?? (node.attrs?.id as string | undefined) ?? "";
    return `@${label}`;
  }
  if (node.type !== "text") {
    return (node.content ?? []).map(serializeInlineMarks).join("");
  }

  let text = node.text ?? "";
  const marks = node.marks ?? [];
  const hasCode = marks.some((m) => m.type === "code");
  if (hasCode) {
    text = `\`${text}\``;
  } else {
    const href = toSafeHttpUrl(String(marks.find((m) => m.type === "link")?.attrs?.href ?? ""));
    // A bare address is a link by itself
    if (href && text !== href && `${text}/` !== href) {
      // Characters that would end the label or the address early
      const label = text.replace(/\[/g, "(").replace(/\]/g, ")").replace(/\n/g, " ");
      text = `[${label}](${href.replace(/\(/g, "%28").replace(/\)/g, "%29")})`;
    }
    if (marks.some((m) => m.type === "bold")) {
      text = `**${text}**`;
    }
    if (marks.some((m) => m.type === "italic")) {
      text = `*${text}*`;
    }
    if (marks.some((m) => m.type === "underline")) {
      text = `<u>${text}</u>`;
    }
    if (marks.some((m) => m.type === "strike")) {
      text = `~${text}~`;
    }
  }
  return text;
}

function serializeBlock(node: JSONContent): string {
  switch (node.type) {
    case "heading": {
      const level = Math.min(3, Math.max(1, Number(node.attrs?.level ?? 1)));
      const text = (node.content ?? []).map(serializeInlineMarks).join("");
      return `${"#".repeat(level)} ${text}`;
    }
    case "paragraph":
      return (node.content ?? []).map(serializeInlineMarks).join("");
    case "codeBlock": {
      const code = (node.content ?? []).map((n) => n.text ?? "").join("");
      if (!code.trim()) return "";
      const lang = typeof node.attrs?.language === "string" ? node.attrs.language : "";
      return `\`\`\`${lang}\n${code}\n\`\`\``;
    }
    case "blockquote": {
      const inner = (node.content ?? []).map(serializeBlock).join("\n");
      return inner
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
    }
    case "bulletList":
      return (node.content ?? [])
        .flatMap((item) => {
          const text = (item.content ?? []).map(serializeBlock).join("\n");
          return text.split("\n").map((line) => `- ${line}`);
        })
        .join("\n");
    case "orderedList":
      return (node.content ?? [])
        .flatMap((item) => (item.content ?? []).map(serializeBlock).join("\n").split("\n"))
        .map((line, idx) => `${idx + 1}. ${line}`)
        .join("\n");
    default:
      return (node.content ?? []).map(serializeBlock).join("\n");
  }
}

export function serializeTipTapToMarkdown(doc: JSONContent | null | undefined): string {
  if (!doc || !Array.isArray(doc.content)) {
    return "";
  }
  return doc.content.map(serializeBlock).join("\n");
}

type Mark = NonNullable<JSONContent["marks"]>[number];

function parseInlineMarkdown(text: string, outer: Mark[] = []): JSONContent[] {
  if (!text) return [];
  const nodes: JSONContent[] = [];
  const pushText = (value: string, marks: Mark[] = outer) => {
    if (value) nodes.push({ type: "text", text: value, ...(marks.length > 0 ? { marks } : {}) });
  };
  const pattern =
    /(\[[^\]\n]+\]\([^)\s]+\)|\*\*[^*]+\*\*|\*[^*]+\*|<u>[^<]+<\/u>|~[^~]+~|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    pushText(text.slice(lastIndex, match.index));
    const token = match[0];
    if (token.startsWith("[")) {
      const [, label = "", address = ""] = /^\[(.+)\]\((.+)\)$/.exec(token) ?? [];
      const href = toSafeHttpUrl(address);
      if (href) pushText(label, [...outer, { type: "link", attrs: { href } }]);
      else pushText(token);
    } else if (token.startsWith("**")) {
      nodes.push(...parseInlineMarkdown(token.slice(2, -2), [...outer, { type: "bold" }]));
    } else if (token.startsWith("*")) {
      nodes.push(...parseInlineMarkdown(token.slice(1, -1), [...outer, { type: "italic" }]));
    } else if (token.startsWith("<u>")) {
      nodes.push(...parseInlineMarkdown(token.slice(3, -4), [...outer, { type: "underline" }]));
    } else if (token.startsWith("~")) {
      nodes.push(...parseInlineMarkdown(token.slice(1, -1), [...outer, { type: "strike" }]));
    } else {
      pushText(token.slice(1, -1), [{ type: "code" }]);
    }
    lastIndex = match.index + token.length;
  }

  pushText(text.slice(lastIndex));
  return nodes;
}

export function parseMarkdownToTipTapContent(markdown: string): JSONContent {
  if (!markdown) {
    return { type: "doc", content: [{ type: "paragraph" }] };
  }

  const lines = markdown.split("\n");
  const blocks: JSONContent[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    if (line.startsWith("```")) {
      const lang = line.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i]!.startsWith("```")) {
        codeLines.push(lines[i]!);
        i += 1;
      }
      if (i < lines.length && lines[i]!.startsWith("```")) {
        i += 1;
      }
      blocks.push({
        type: "codeBlock",
        ...(lang ? { attrs: { language: lang } } : {}),
        // Empty text nodes are not allowed
        content: codeLines.join("\n") ? [{ type: "text", text: codeLines.join("\n") }] : [],
      });
      continue;
    }

    if (/^#{1,3}\s/.test(line)) {
      const levelMatch = line.match(/^(#{1,3})\s+(.*)$/);
      const level = levelMatch ? levelMatch[1]!.length : 1;
      const body = levelMatch ? levelMatch[2]! : line;
      blocks.push({
        type: "heading",
        attrs: { level },
        content: parseInlineMarkdown(body),
      });
      i += 1;
      continue;
    }

    if (line.startsWith("> ")) {
      blocks.push({
        type: "blockquote",
        content: [{ type: "paragraph", content: parseInlineMarkdown(line.slice(2)) }],
      });
      i += 1;
      continue;
    }

    if (line.startsWith("- ")) {
      const items: JSONContent[] = [];
      while (i < lines.length && lines[i]!.startsWith("- ")) {
        items.push({
          type: "listItem",
          content: [{ type: "paragraph", content: parseInlineMarkdown(lines[i]!.slice(2)) }],
        });
        i += 1;
      }
      blocks.push({ type: "bulletList", content: items });
      continue;
    }

    if (/^\d+\.\s/.test(line)) {
      const items: JSONContent[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i]!)) {
        items.push({
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: parseInlineMarkdown(lines[i]!.replace(/^\d+\.\s/, "")),
            },
          ],
        });
        i += 1;
      }
      blocks.push({ type: "orderedList", content: items });
      continue;
    }

    const inlineNodes = parseInlineMarkdown(line);
    blocks.push({
      type: "paragraph",
      ...(inlineNodes.length > 0 ? { content: inlineNodes } : {}),
    });
    i += 1;
  }

  return {
    type: "doc",
    content: blocks.length > 0 ? blocks : [{ type: "paragraph" }],
  };
}
