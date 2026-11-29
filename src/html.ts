import { type DrawOptions, type Element, type Node, drawReport } from "./tree.js";
import type { Report } from "./types.js";

const VOID = new Set(["br", "hr", "img", "input", "meta", "link"]);

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}
function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/** Writes a drawn tree as an HTML string. Every text and attribute is escaped. */
export function toHtml(node: Node): string {
  if (typeof node === "string") return esc(node);
  const el = node as Element;
  let attrs = "";
  for (const [name, value] of Object.entries(el.attrs)) {
    if (value === undefined) continue;
    attrs += value === "" ? ` ${name}` : ` ${name}="${esc(value)}"`;
  }
  if (el.style) attrs += ` style="${esc(Object.entries(el.style).map(([k, v]) => `${kebab(k)}:${v}`).join(";"))}"`;
  if (VOID.has(el.tag)) return `<${el.tag}${attrs}>`;
  // The only <style> is the card's own fixed CSS, never report text.
  const inner = el.tag === "style" ? (el.children as string[]).join("") : el.children.map(toHtml).join("");
  return `<${el.tag}${attrs}>${inner}</${el.tag}>`;
}

/**
 * A report as an HTML string. Works in Node and in the browser, with no dependencies.
 *
 *   renderReport(report, { kit: "tailwind" })
 */
export function renderReport(report: Report, options: DrawOptions = {}): string {
  return toHtml(drawReport(report, options));
}

/** Draws a report into an element on the page. */
export function mountReport(target: { innerHTML: string }, report: Report, options: DrawOptions = {}): void {
  target.innerHTML = renderReport(report, options);
}
