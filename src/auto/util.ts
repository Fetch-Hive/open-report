// Small helpers that make JavaScript behave like the Ruby code this was ported from.

/** Any JSON value. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Obj = { [key: string]: Json };

export function isObj(value: unknown): value is Obj {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Length in characters (code points), like Ruby's String#length. */
export function len(text: string): number {
  let n = 0;
  for (const _ of text) n++;
  return n;
}

/** The first `count` characters (code points), like Ruby's text[0, count]. */
export function head(text: string, count: number): string {
  let out = "";
  let n = 0;
  for (const ch of text) {
    if (n++ >= count) break;
    out += ch;
  }
  return out;
}

const encoder = new TextEncoder();
export function bytesize(text: string): number {
  return encoder.encode(text).length;
}

/** Ruby's String#strip: whitespace and NUL at both ends. */
export function strip(text: string): string {
  return text.replace(/^[ \t\n\v\f\r\0]+|[ \t\n\v\f\r\0]+$/g, "");
}

/** Ruby's Array#| (union keeping first-seen order). */
export function union<T>(a: T[], b: T[]): T[] {
  const out = [...a];
  for (const item of b) if (!out.includes(item)) out.push(item);
  return out;
}

export function uniq<T>(items: T[]): T[] {
  return [...new Set(items)];
}

/** Ruby's Hash#compact: drops keys whose value is null or undefined. */
export function compact<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (v !== null && v !== undefined) out[k] = v;
  return out as T;
}
