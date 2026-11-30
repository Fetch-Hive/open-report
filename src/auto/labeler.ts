import { len } from "./util.js";

// Makes a plain text label from a field name. Labels are only ever made from
// field names; they are never invented from values. A label is plain text,
// with no < or >, no control characters, never blank, at most 60 characters.

export const MAX_LABEL_LENGTH = 60;
export const MAX_TITLE_LENGTH = 80;

const ACRONYMS = new Set(
  "url id seo ai api html http https csv pdf ip ui ux faq roi ctr cpc cpa mrr arr kpi sku utc json xml sms crm cms css ceo cto b2b b2c h1 h2 h3 h4 h5 h6 og utm llm gpt serp".split(" "),
);
const FALLBACK = "Field";
// A child called overall or total adds nothing to its parent's name.
const GENERIC_CHILDREN = ["overall", "total", "value", "amount"];
// A parent called data or result says nothing either.
const GENERIC_PARENTS = ["data", "result", "results", "output", "response", "payload", "body", "stats", "totals", "summary", "properties", "attributes", "fields", "props", "details", "info"];

const WS = "[ \\t\\r\\n\\f\\v]";

export function label(key: unknown, max = MAX_LABEL_LENGTH): string {
  let text = key == null ? "" : String(key);
  text = text.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
  text = text
    .replace(/[<>\u0000-\u001f\u007f]/g, " ")
    .replace(/[_\-./\\]+/g, " ")
    .replace(new RegExp(`${WS}+`, "g"), " ")
    .replace(/^[ \t\r\n\f\v\0]+|[ \t\r\n\f\v\0]+$/g, "");
  if (text === "") return FALLBACK;
  const words = text.split(" ").filter(Boolean).map((word, index) => wordForm(word, index));
  return truncate(words.join(" "), max);
}

/** "Sales total" for sales.total, or just "Score" for score.overall. */
export function nestedLabel(parentKey: unknown, key: unknown, max = MAX_LABEL_LENGTH): string {
  if (GENERIC_PARENTS.includes(String(parentKey ?? "").toLowerCase())) return label(key, max);
  if (GENERIC_CHILDREN.includes(String(key ?? "").toLowerCase())) return label(parentKey, max);
  const head = label(parentKey, max);
  let tail = label(key, max).replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase());
  // "Primary keyword" and "Keyword difficulty" make "Primary keyword difficulty", not "keyword keyword".
  const space = tail.indexOf(" ");
  if (space > 0 && (head.split(" ").pop() ?? "").toLowerCase() === tail.slice(0, space).toLowerCase()) tail = tail.slice(space + 1);
  return truncate(`${head} ${tail}`, max);
}

function wordForm(word: string, index: number): string {
  const lower = word.toLowerCase();
  if (ACRONYMS.has(lower)) return lower.toUpperCase();
  if (/\p{Lu}.*\p{Lu}/u.test(word) && len(word) <= 6) return word; // an acronym we do not know: leave it
  if (index !== 0) return lower;
  return lower.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter() : null;

/** Cuts on whole characters, so an emoji or an accented letter is never split. */
export function truncate(text: string, max: number): string {
  if (len(text) <= max) return text;
  let kept = "";
  let keptLength = 0;
  const clusters = segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);
  for (const cluster of clusters) {
    const size = len(cluster);
    if (keptLength + size > max - 1) break;
    kept += cluster;
    keptLength += size;
  }
  return `${kept.replace(/[ \t\r\n\f\v\0]+$/, "")}…`;
}

/** Lower-cases the first letter of a label that reads like a sentence start. */
export function lowerFirst(text: string): string {
  return /^\p{Lu}\p{Ll}/u.test(text) ? text.replace(/^\p{Lu}/u, (c) => c.toLowerCase()) : text;
}
