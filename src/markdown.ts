import { marked } from "marked";

/** Render inline markdown (no block wrapping) to an HTML string. */
export function renderInlineMarkdown(text: string): string {
  return marked.parseInline(text, { async: false }) as string;
}

/** Strip markdown to plain text (for aria-labels, alt text, etc.). */
export function markdownToPlainText(text: string): string {
  const div = document.createElement("div");
  div.innerHTML = renderInlineMarkdown(text);
  return div.textContent ?? "";
}

export interface MarkdownRun {
  text: string;
  bold: boolean;
  italic: boolean;
}

/**
 * Parse inline markdown into a flat list of styled text runs. Used to render
 * markdown inside SVG <text>, which cannot hold HTML — only bold/italic carry
 * over (links, lists, etc. collapse to their text content).
 */
export function inlineMarkdownToRuns(text: string): MarkdownRun[] {
  const tpl = document.createElement("template");
  tpl.innerHTML = renderInlineMarkdown(text);
  const runs: MarkdownRun[] = [];

  const walk = (node: Node, bold: boolean, italic: boolean) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const t = child.textContent ?? "";
        if (t) runs.push({ text: t, bold, italic });
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const tag = (child as Element).tagName.toLowerCase();
        walk(
          child,
          bold || tag === "strong" || tag === "b",
          italic || tag === "em" || tag === "i",
        );
      }
    }
  };

  walk(tpl.content, false, false);
  return runs;
}
