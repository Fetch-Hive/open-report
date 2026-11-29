import { len, strip } from "./util.js";

// Guesses what a single string or number means. Every guess is conservative:
// a wrong "this is a number" or "this is a date" makes a report lie, while a
// missed one only makes it plainer. Ruby's \s is ASCII whitespace only, so it
// is written out here as [ \t\r\n\f\v].

export const LONG_TEXT_LENGTH = 200;

const URL = /^https?:\/\/[^ \t\r\n\f\v<>"']+$/i;
const EMAIL = /^[^@ \t\r\n\f\v<>]+@[^@ \t\r\n\f\v<>]+\.[^@ \t\r\n\f\v<>]+$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:[ \t\r\n\f\v]?(?:Z|UTC|[+-]\d{2}:?\d{2}))?$/;
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const HEX_TOKEN = /^[0-9a-fA-F]{16,}$/;
const OPAQUE_TOKEN = /^[A-Za-z0-9_-]{20,}$/;

const CURRENCY_SYMBOLS: Record<string, string> = { $: "USD", "£": "GBP", "€": "EUR", "¥": "JPY", "฿": "THB" };
const NUMBER_LIKE = /^(?<sign>[-+])?(?<symbol>[$£€¥฿])?(?<body>(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(?<percent>[ \t\r\n\f\v]?%)?$/;
export const PLAIN_DIGITS = /^\d+$/;

const HEADING = /^#{1,6} \S/m;
const MARKDOWN_SIGNS = [
  HEADING,
  /^[ \t\r\n\f\v]*[-*+] \S/m,
  /^[ \t\r\n\f\v]*\d+\. \S/m,
  /\*\*[^*\n]+\*\*/,
  /\[[^\]\n]+\]\([^)\n]+\)/,
  /^[ \t\r\n\f\v]*\|?[ \t\r\n\f\v]*:?-{3,}:?[ \t\r\n\f\v]*\|/m,
  /^```/m,
  /^> \S/m,
];

const ID_KEY = /(?:^|_)(?:id|uuid|guid)$/i;
const YEAR_KEY = /year|\byr\b/i;
const SCORE_KEY = /score|rating|grade/i;

export type StringKind = "empty" | "url" | "email" | "date" | "datetime" | "number_like" | "digits" | "id" | "markdown" | "long_text" | "short_text";

// Ruby's \A ... \z anchors the whole string; JavaScript's ^ ... $ without the m flag does the same,
// except that $ also matches before a final "\n". The callers strip first, so that cannot happen.
export function stringKind(text: string): StringKind {
  const stripped = strip(text);
  if (stripped === "") return "empty";
  if (stripped.includes("\n") || len(stripped) > LONG_TEXT_LENGTH) return markdown(text) ? "markdown" : "long_text";
  if (URL.test(stripped)) return "url";
  if (EMAIL.test(stripped)) return "email";
  if (isoDate(stripped)) return "date";
  if (isoDatetime(stripped)) return "datetime";
  if (UUID.test(stripped) || HEX_TOKEN.test(stripped) || opaqueToken(stripped)) return "id";
  if (PLAIN_DIGITS.test(stripped)) return "digits";
  if (numberLike(stripped)) return "number_like";
  return markdown(stripped) ? "markdown" : "short_text";
}

export function markdown(text: string): boolean {
  const signs = MARKDOWN_SIGNS.filter((sign) => sign.test(text)).length;
  return signs >= 2 || (signs === 1 && HEADING.test(text) && text.includes("\n"));
}

function validDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  const days = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return d <= days[m - 1];
}

function isoDate(text: string): boolean {
  const m = ISO_DATE.exec(text);
  return !!m && validDate(Number(m[1]), Number(m[2]), Number(m[3]));
}

function isoDatetime(text: string): boolean {
  const m = ISO_DATETIME.exec(text);
  if (!m) return false;
  return validDate(Number(m[1]), Number(m[2]), Number(m[3])) && Number(m[4]) < 24 && Number(m[5]) < 60 && Number(m[6] ?? 0) < 61;
}

function opaqueToken(text: string): boolean {
  return OPAQUE_TOKEN.test(text) && /[A-Za-z]/.test(text) && /\d/.test(text) && !/[_-][a-z]+[_-]/.test(text);
}

/** A number written as text ("1,234", "12.5%", "$1,200"), or null. Bare digits are left to the caller. */
export function numberLike(text: string): { value: number; integer: boolean; unit: string | null } | null {
  const m = NUMBER_LIKE.exec(strip(text));
  if (!m?.groups) return null;
  const { sign, symbol, body, percent } = m.groups;
  const marked = body.includes(",") || body.includes(".") || symbol || percent;
  if (!marked) return null;
  if (/^0\d/.test(body)) return null;
  const number = body.replace(/,/g, "");
  const integer = !number.includes(".");
  let value = integer ? parseInt(number, 10) : parseFloat(number);
  if (sign === "-") value = -value;
  const unit = percent ? "percent" : symbol ? CURRENCY_SYMBOLS[symbol] : null;
  return { value, integer, unit };
}

export function numberHint(min: number | null | undefined, max: number | null | undefined, integer: boolean, key: string | null | undefined): string | null {
  if (min == null || max == null) return null;
  const name = key ?? "";
  if (integer && ID_KEY.test(name)) return "id";
  if (integer && min >= 1900 && max <= 2100 && YEAR_KEY.test(name)) return "year";
  if (integer && min >= 946_684_800_000 && max <= 4_102_444_800_000) return "unix_ms";
  if (integer && min >= 946_684_800 && max <= 4_102_444_800) return "unix_seconds";
  if (min >= 0 && max <= 100 && SCORE_KEY.test(name)) return "score";
  if (!integer && min >= -1 && max <= 1) return "ratio";
  return null;
}

export function idKey(key: string | null | undefined): boolean {
  return ID_KEY.test(key ?? "");
}
