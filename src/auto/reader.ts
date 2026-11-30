import { type Json, bytesize, strip } from "./util.js";

/**
 * Prepares an output before any path is read from it. A string that is a JSON
 * object or list, as a whole or in the first fenced code block, is parsed; any
 * other value is used as it is.
 */
export type Parse = "none" | "json_string" | "json_fenced";

const FENCE = /^[ \t]*```[ \t]*([A-Za-z0-9_-]*)[ \t]*\r?\n([\s\S]*?)\r?\n?[ \t]*```[ \t]*$/gm;
const FENCE_LANGUAGES = ["", "json", "jsonc", "json5"];
const MAX_PARSE_BYTES = 5 * 1024 * 1024;

export function detect(output: Json): { parse: Parse; value: Json } {
  if (typeof output !== "string") return { parse: "none", value: output };
  const whole = parseContainer(output);
  if (whole !== null) return { parse: "json_string", value: whole };
  const fenced = parseFenced(output);
  if (fenced !== null) return { parse: "json_fenced", value: fenced };
  return { parse: "none", value: output };
}

export function read(output: Json, mode: string | undefined): Json {
  if (typeof output !== "string") return output;
  const parsed = mode === "json_string" ? parseContainer(output) : mode === "json_fenced" ? parseFenced(output) : null;
  return parsed === null ? output : parsed;
}

export function parseContainer(text: string): Json | null {
  if (bytesize(text) > MAX_PARSE_BYTES) return null;
  const trimmed = strip(text);
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;
  try {
    const value = JSON.parse(trimmed) as Json;
    return typeof value === "object" && value !== null ? value : null;
  } catch {
    return null;
  }
}

function parseFenced(text: string): Json | null {
  if (bytesize(text) > MAX_PARSE_BYTES || !text.includes("```")) return null;
  for (const match of text.matchAll(FENCE)) {
    if (!FENCE_LANGUAGES.includes((match[1] ?? "").toLowerCase())) continue;
    const value = parseContainer(match[2]);
    if (value !== null) return value;
  }
  return null;
}
