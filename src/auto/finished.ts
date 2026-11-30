import { parseContainer, read as readOutput } from "./reader.js";
import { label as fieldLabel } from "./labeler.js";
import { TONE_WORDS, type Spec, type SpecBlock, type SpecSection } from "./compiler.js";
import { dig, MISSING } from "./lint.js";
import { type Json, isObj, len, head, strip } from "./util.js";

// Turns the automatic layout and the output into a finished report (report
// format version 2): a title, a one-sentence summary and a few blocks, with
// the rest under "Show more". The summary is never written by a model: it is
// a summary the output carries itself, the first sentence of a text answer,
// or a plain count of what the output holds.
//
// Returns null when a card would be worse than the raw output: a time series,
// raw JSON, or nothing to say.

type Obj = { [key: string]: any };

const VISIBLE_ROWS = 5;
const VISIBLE_ITEMS = 5;
const SPARE_ROWS = 2;
const VISIBLE_STATS = 3;
const MORE_ROWS = 50;
const SUMMARY_MAX = 320;
const CELL_MAX = 160;
const SUB_MAX = 240;
// A column that ranks the rows: the row with the most (or, for a rank, the least) is the top pick.
const PICK_LABEL = /score|rating|\bfit\b|relevance|confidence|match|quality|volume|traffic|clicks|visits|mentions|visibility|votes|downloads|stars|revenue|sales|impressions|citations|followers|likes|views|population|\brank\b|position/i;
const LOW_IS_BEST = /\brank\b|position/i;
const NUMBER_FORMATS = ["number", "percent", "currency", "integer"];
// A run that stopped ("Status: Failed") leads with why, not with the status word.
const STATUS_LABEL = /^(?:status|state|result|outcome)$/i;
const STOPPED = /^(?:fail(?:ed|ure)?|error(?:ed)?|skipped|skip|blocked|cancel(?:l)?ed|rejected|not found|no match)$/i;
const REASON_LABEL = /^(?:(?:failure|skip|skipped|error|block(?:ed)?)\s+)?(?:reason|error|error message|message|why|explanation)$/i;
// Tones from worst to best, for putting what needs fixing first.
const TONE_ORDER: Record<string, number> = { bad: 0, warn: 1 };
// How a count of a check result reads in a sentence: "2 failed", "3 warnings".
const RESULT_WORDS: Record<string, [string, string]> = {
  fail: ["failed", "failed"], failed: ["failed", "failed"], error: ["error", "errors"], warning: ["warning", "warnings"], warn: ["warning", "warnings"],
  issue: ["issue", "issues"], problem: ["problem", "problems"], critical: ["critical", "critical"], invalid: ["invalid", "invalid"],
};
// Scraped text often arrives with its HTML escapes still in it ("Grab &amp; Skip").
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&#39;": "'", "&#x27;": "'", "&nbsp;": " " };
const ENTITY = /&(?:amp|lt|gt|quot|apos|nbsp|#39|#x27);/g;
// A list written into a string, as models often do: '["a", "b"]'.
const LISTED = /^[ \t\r\n\f\v]*\[[\s\S]*\][ \t\r\n\f\v]*$/;
const ITEM_MAX = 400;
const TEXT_MAX = 4000;

const MAIN_COLUMNS = 4;
const MORE_COLUMNS = 6;
const MAIN_BLOCKS = 3;
const MAIN_TABLES = 1;
const MAIN_SECTIONS = 4;
const BAR_ITEMS = 6;
const TILE_TEXT = 8;
const PROSE_MAX = 12_000;
const DOCUMENT_MIN = 2_000;
const DOCUMENT_MAX = 80_000;
const DOCUMENT_HEADINGS = 2;
const ROW_WIDTH = 84;

// Ruby's \s and \S are ASCII only; JavaScript's are not. These keep the Ruby meaning.
const S = "[ \\t\\r\\n\\f\\v]";
const NS = "[^ \\t\\r\\n\\f\\v]";
const rx = (source: string, flags = "") => new RegExp(source.replace(/\\s/g, S).replace(/\\S/g, NS), flags);

const DOCUMENT_TITLE_KEY = /^(?:title|headline|name|h1)$/i;
const DOCUMENT_SUMMARY_KEY = rx("^(?:meta[_ ]?description|description|summary|excerpt|standfirst|subtitle|dek)$", "i");
const COUNT_LABEL = /\b(?:count|total|items|results|rows|found)\b/i;
const SCORE_LABEL = /\bscore\b/i;
// Labels that describe the data, not the result: left off the card.
const FLAG_LABEL = rx("^(?:is|has|was|can)\\s", "i");
const TECHNICAL_LABEL = rx("^(?:(?:schema|compiler|api|format)\\s+version|version|schema|uuid|guid|id|.*\\sids?|short ref|content (?:format|type)|kind|limit|offset|page size|.*\\smode|api|status code|http status|ok|cursor|next cursor|num found exact|(?:first|last|next|prev(?:ious)?) page url)$", "i");
// A paging number such as "Skip 0" or "Per page 20" says how the list was asked for, not what it holds.
const PAGING_LABEL = /^(?:skip|start|offset|limit|per page|items per page|page|current page|last page|num found|took)$/i;
// A raw value such as not_found or self_serve, shown as words.
const ENUM_VALUE = /^[a-z]+(?:_[a-z]+)+$/;
// Text that stands for no value.
const NO_VALUE = /^(?:none|null|nil|undefined|nan)$/i;
// An HTTP status such as 200 says the request worked, not what it found.
const HTTP_STATUS = /^[1-5]\d\d$/;
const DONE_WORD = /^(?:completed?|done|success(?:ful)?|succeeded|ok|finished|yes|true)$/i;
const SENTENCE_FIELD = /^(?:summary|overview|conclusion|verdict|headline|takeaway|key takeaways?|tl;?dr|answer|message|decision|recommendation)\b/i;

const CURRENCY_SIGNS: Record<string, string> = { USD: "$", EUR: "€", GBP: "£" };
const LABELLED = rx("^\\p{Lu}[^:.]{0,40}:\\s", "u");
const TABLE_ROW = rx("^\\s*\\|.*\\|\\s*$");
const TABLE_RULE = rx("^\\s*\\|?[ \\t\\r\\n\\f\\v:|-]+\\|?\\s*$");
const BARE_HEADING = /^[\p{Lu}\d][^.!?;:|]{1,58}:?$/u;
const LEAD_HEADING = /^(?:summary|overview|answer|result|results|in short|tl;?dr|key takeaway|key takeaways)$/i;
const SOURCES_HEADING = /^(?:sources?|references?|citations?|links?)$/i;
const SOURCE_LINE = rx("^\\s*\\[?(\\d{1,2})\\]?[.):]?\\s+(?:(.+?)\\s+(?:-|–|—|:)\\s+)?<?(https?://\\S+?)>?\\s*$");
const SOURCE_MARK = rx("\\s?\\[(\\d{1,2})\\]", "g");
const BULLET = rx("^\\s*(?:[-*•]|\\d+[.)])\\s+");
const HEADING = rx("^#{1,6}\\s+");
const SENTENCE_SPLIT = rx("(?<=[.!?])\\s+(?=[A-Z0-9\"“])");
const PARAGRAPHS = rx("\\n\\s*\\n");

// ---- small Ruby-alike helpers ----

const rstrip = (text: string) => text.replace(/[ \t\r\n\f\v\0]+$/, "");
const lstrip = (text: string) => text.replace(/^[ \t\r\n\f\v\0]+/, "");
/** Ruby's String#split with a pattern: trailing empty strings are dropped. */
function rsplit(text: string, pattern: RegExp | string): string[] {
  const parts = text.split(pattern);
  while (parts.length > 0 && parts[parts.length - 1] === "") parts.pop();
  return parts;
}
/** Ruby's String#split with no argument: words between whitespace. */
const words = (text: string) => text.split(/[ \t\r\n\f\v]+/).filter(Boolean);
/** Ruby's String#lines: each line keeps its "\n". */
const linesOf = (text: string) => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
const deleteSuffix = (text: string, suffix: string) => (suffix && text.endsWith(suffix) ? text.slice(0, -suffix.length) : text);
const deletePrefix = (text: string, prefix: string) => (text.startsWith(prefix) ? text.slice(prefix.length) : text);
/** Ruby's sub with a string pattern: the first copy, taken literally. */
const subOnce = (text: string, find: string, put: string) => {
  const at = text.indexOf(find);
  return at < 0 ? text : text.slice(0, at) + put + text.slice(at + find.length);
};

/** Ruby's Hash#== and Array#==: equal contents, any key order. */
function canon(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canon).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .filter((k) => (value as Obj)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canon((value as Obj)[k])}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
}
const equal = (a: unknown, b: unknown) => canon(a) === canon(b);
const uniq = <T>(items: T[]) => items.filter((item, index) => items.findIndex((other) => equal(other, item)) === index);
const without = <T>(items: T[], gone: T[]) => items.filter((item) => !gone.some((other) => equal(other, item)));
const except = (obj: Obj, ...names: string[]) => Object.fromEntries(Object.entries(obj).filter(([k]) => !names.includes(k)));
const slice = (obj: Obj, ...names: string[]) => Object.fromEntries(names.filter((k) => k in obj).map((k) => [k, obj[k]]));
const compactObj = (obj: Obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== null && v !== undefined));

/** Ruby's Float#round: half away from zero. */
function round(value: number, places: number): number {
  const factor = 10 ** places;
  const scaled = Math.abs(value) * factor;
  return (Math.sign(value) * Math.round(scaled)) / factor || 0;
}

// ---- CRC-32, for the ids that pair a cut block with the whole block ----

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(text: string): number {
  let crc = 0xffffffff;
  for (const byte of new TextEncoder().encode(text)) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * A block the card cuts short, and the whole block that takes its place when
 * "Show more" is opened. The card's block gets an `id`; the whole block goes
 * under `more` with `replaces` set to that id.
 */
function standIn(shown: Obj | null, full: Obj | null): [Obj | null, Obj | null] {
  if (shown === null || full === null || equal(full, shown)) return [shown, null];
  const id = `b${crc32(JSON.stringify(full)).toString(36)}`;
  return [{ ...shown, id }, { ...full, replaces: id }];
}

// ---- wording ----

export function present(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const stripped = strip(decoded(value));
  return stripped === "" || NO_VALUE.test(stripped) ? null : stripped;
}

function decoded(text: string): string {
  return text.replace(ENTITY, (entity) => ENTITIES[entity]);
}

// The entries of a list written as JSON text, joined, or null when the text is not one.
function listed(text: string): string | null {
  if (!LISTED.test(text)) return null;
  let entries: unknown;
  try {
    entries = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(entries) || !entries.every((entry) => entry === null || ["string", "number", "boolean"].includes(typeof entry))) return null;
  return entries.map(show).filter((entry) => entry !== null).slice(0, 12).join(", ");
}

function show(value: unknown): string | null {
  if (typeof value === "string") return present(listed(value) ?? value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    return Number.isInteger(value) ? String(value) : String(round(value, 2));
  }
  if (value === true) return "Yes";
  if (value === false) return "No";
  return null;
}

function numeric(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? (Number.isInteger(value) ? value : round(value, 2)) : null;
  if (typeof value === "string") {
    const text = strip(value);
    return /^-?\d+(\.\d+)?$/.test(text) ? numeric(Number(text)) : null;
  }
  return null;
}

function grouped(value: unknown): string | null {
  const number = numeric(value);
  if (number === null) return null;
  const [whole, fraction] = String(number).split(".");
  const digits = whole.replace("-", "");
  const withCommas = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return [`${number < 0 ? "-" : ""}${withCommas}`, fraction].filter((part) => part !== undefined).join(".");
}

function labelText(value: unknown): string | null {
  const text = show(value);
  if (text === null) return null;
  const squeezed = text.replace(/[_-]/g, " ").replace(/ +/g, " ");
  const chars = Array.from(squeezed);
  return chars[0].toUpperCase() + chars.slice(1).join("");
}

// "Search volume" reads "search volume" inside a sentence; "CTR" stays as it is.
function lowerFirst(label: string): string {
  return /^\p{Lu}\p{Ll}/u.test(label) ? label.replace(/^\p{Lu}/u, (c) => c.toLowerCase()) : label;
}

function readable(shown: string): string {
  return ENUM_VALUE.test(shown) && len(shown) <= 32 ? labelText(shown)! : shown;
}

function firstSentence(value: unknown): string | null {
  const text = show(value);
  if (text === null) return null;
  const paragraph = rsplit(text, PARAGRAPHS)[0] ?? "";
  return present(rsplit(paragraph, SENTENCE_SPLIT)[0]);
}

function clip(value: string | null | undefined, max: number): string | null {
  if (value == null) return null;
  if (len(value) <= max) return value;
  const cut = head(value, max - 1);
  // A whole sentence reads better than one cut in the middle: end at the last full stop when it keeps most of the text.
  const chars = Array.from(cut);
  for (let i = chars.length - 2; i >= Math.ceil(max * 0.6) - 1; i--) {
    if (/[.!?]/.test(chars[i]) && /[ \t\n]/.test(chars[i + 1]) && /[a-z0-9)\]"']/.test(chars[i - 1] ?? "")) return chars.slice(0, i + 1).join("");
  }
  const kept = cut.replace(rx("\\s+\\S*$"), "");
  return `${kept === "" ? cut : kept}…`;
}

// Hiding one or two rows behind "Show more" saves nothing: a list that nearly fits is shown whole.
function shownCount(size: number, base: number): number {
  return size <= base + SPARE_ROWS ? size : base;
}

function bulletList(title: string | null, lines: string[]): Obj {
  return compactObj({ type: "list", title, items: lines.slice(0, MORE_ROWS).map((line) => clip(line.replace(BULLET, ""), ITEM_MAX)) });
}

export type FinishedMeta = { name?: string; type?: string; cost?: string; ran_at?: string };

/** The finished report for an output and its automatic layout (null for a text answer). */
export function autoFinished(spec: Spec | null, output: Json, meta: FinishedMeta = {}): Obj | null {
  try {
    const root = readOutput(output, spec?.input?.parse);
    if (root === null || (typeof root === "string" && root === "") || (Array.isArray(root) && root.length === 0) || (isObj(root) && Object.keys(root).length === 0)) return null;
    return new Maker(root).autoReport(spec, meta);
  } catch {
    return null;
  }
}

type Stat = { label: string; value: string; raw?: number | null; format?: string; worked_out?: boolean };
type Piece = { kind: "text" | "list" | "fields" | "bars" | "table"; [key: string]: any };
type Row = [string | null, Json];

class Maker {
  private stats: Stat[] = [];
  private extras: Obj[] = [];
  private pieces: Piece[] = [];
  private sentences: string[] = [];
  private counts: [number, string][] = [];
  private pick: Obj | null = null;
  private document: { title: string | null; summary: string | null } | null = null;
  private summary: string | null = null;

  constructor(private root: Json) {}

  autoReport(spec: Spec | null, meta: FinishedMeta): Obj | null {
    if (spec && typeof spec === "object") {
      if (this.lineChart(spec) || this.rawJson(spec)) return null;
      (spec.sections ?? []).forEach((section, index) => this.readSection(section, index));
      this.leadWithDocument();
    } else if (typeof this.root === "string") {
      // A record saved as JSON text ('{"subject": ..., "body": ...}') reads as its fields, never as raw JSON.
      const record = parseContainer(this.root);
      if (record !== null) {
        if (!isObj(record)) return null;
        this.root = record;
        this.readFields({ items: Object.keys(record).map((key) => ({ path: [key], label: fieldLabel(key) })) } as SpecBlock, null, true);
      } else {
        if (this.root.includes("```") || lstrip(this.root).startsWith("<")) return null;
        this.pieces.push({ kind: "text", title: null, body: this.root, first: true });
      }
    }
    this.worstFirst();
    this.pick = this.document ? null : this.topPick();
    this.summary = this.pickSummary();
    if (this.summary === null) return null;
    const [main, rest] = this.layOut();
    if (main.length === 0 && rest.length === 0 && len(this.summary) < 40) return null;
    return this.finish(main, rest, spec, meta);
  }

  private finish(main: Obj[], rest: Obj[], spec: Spec | null, meta: FinishedMeta): Obj {
    const title = present(this.document?.title) ?? present(meta.name) ?? (spec ? present(spec.title) : null) ?? "Report";
    const report: Obj = {
      version: 2,
      kind: this.document ? "written_piece" : kindOf([...main, ...rest]),
      title: clip(title, CELL_MAX),
      summary: this.summary,
      blocks: main,
    };
    if (rest.length > 0) report.more = { label: "Show more", blocks: rest };
    // The title of an automatic card is the name of what ran, so the footer does not say it again.
    const name = present(meta.name);
    const source = compactObj({ name: name === title ? null : name, type: present(meta.type), cost: present(meta.cost), ran_at: present(meta.ran_at) });
    if (Object.keys(source).length > 0) report.source = source;
    this.cite(report);
    return compactObj(report);
  }

  // A written answer that ends with a numbered list of web addresses gets
  // them as the report's sources, and each "[1]" in its text becomes a number
  // on that section.
  private cite(report: Obj) {
    const docs = [...report.blocks, ...(report.more?.blocks ?? [])].filter((block: Obj) => block.type === "doc");
    for (const doc of docs) {
      const index = doc.sections.findIndex((section: Obj) => SOURCES_HEADING.test(strip(String(section.heading ?? ""))));
      if (index < 0) continue;
      const found = sourceList(doc.sections[index].text);
      if (!found) continue;
      report.sources = found;
      doc.sections.splice(index, 1);
      for (const other of docs) for (const section of other.sections) markSources(section, found.length);
      break;
    }
    for (const blocks of [report.blocks, report.more?.blocks].filter(Boolean)) {
      for (let i = blocks.length - 1; i >= 0; i--) if (blocks[i].type === "doc" && blocks[i].sections.length === 0) blocks.splice(i, 1);
    }
    if (report.more && report.more.blocks.length === 0) delete report.more;
  }

  // ---- a written document ----

  // An output that holds a written document (an article, a proposal): the
  // card is that document, its title and description at the top.
  private leadWithDocument() {
    const found = documentIn(this.root);
    if (!found) return;
    const [home, body] = found;
    const title = shortField(home, DOCUMENT_TITLE_KEY, CELL_MAX);
    const summary = shortField(home, DOCUMENT_SUMMARY_KEY, SUMMARY_MAX);
    this.document = { title, summary };
    const said = [title, summary].filter((x): x is string => x !== null);
    this.pieces = this.pieces.filter((piece) => !(piece.kind === "text" && piece.body === body));
    for (const piece of this.pieces) if (piece.kind === "fields") piece.items = piece.items.filter((item: Obj) => !said.includes(item.value));
    this.pieces = this.pieces.filter((piece) => !(piece.kind === "fields" && piece.items.length === 0));
    this.sentences = this.sentences.filter((sentence) => !said.includes(sentence));
    // The first heading of a document is its title, which the card already shows.
    this.pieces.unshift({ kind: "text", title: null, body: strip(body.replace(rx("^\\s*#\\s+[^\\n]+"), "")), first: true, document: true });
  }

  // ---- reading the automatic layout ----

  private lineChart(spec: Spec): boolean {
    return (spec.sections ?? []).flatMap((s) => s.blocks ?? []).some((block) => block.type === "chart" && block.kind === "line");
  }

  private rawJson(spec: Spec): boolean {
    const blocks = (spec.sections ?? []).flatMap((s) => s.blocks ?? []);
    return blocks.length === 1 && blocks[0].type === "text" && typeof at(this.root, blocks[0].path) !== "string";
  }

  private readSection(section: SpecSection, index: number) {
    const heading = present(section.title);
    const blocks = section.blocks ?? [];
    const charted = blocks.filter((block) => block.type === "chart").map((block) => block.rows_path);
    for (const block of blocks) {
      const title = present(block.title) ?? heading;
      switch (block.type) {
        case "stat":
          this.readStat(block);
          break;
        case "badge":
          this.readBadge(block);
          break;
        case "text":
          this.readText(block, title, index === 0);
          break;
        case "key_value":
          this.readFields(block, title, index === 0);
          break;
        case "chart":
          this.readChart(block);
          break;
        case "table":
          this.readTable(block, title, charted.some((path) => equal(path, block.rows_path)));
          break;
      }
    }
  }

  private readStat(block: SpecBlock) {
    const value = block.aggregate ? this.aggregate(block) : at(this.root, block.path);
    const shown = formatted(value, block.format, block.currency_code);
    if (shown === null || String(block.label ?? "") === "" || technical(block.label, shown)) return;
    this.stats.push({ label: clip(String(block.label), 60)!, value: clip(shown, 40)!, raw: numeric(value), format: block.format, worked_out: block.aggregate != null });
  }

  private readBadge(block: SpecBlock) {
    const value = at(this.root, block.path);
    const shown = typeof value === "string" ? labelText(value) : show(value);
    if (shown === null || technical(block.label, shown)) return;
    const item = { label: clip(String(block.label ?? ""), 60)!, value: clip(shown, 40)! };
    // A Yes or No reads better in the list under the tiles than as a tile of its own.
    if (len(shown) <= TILE_TEXT && !/^(?:yes|no)$/i.test(shown)) this.stats.push(item);
    else this.extras.push(item);
  }

  private readText(block: SpecBlock, title: string | null, first: boolean) {
    const body = at(this.root, block.path);
    if (typeof body !== "string" || strip(body) === "") return;
    this.pieces.push({ kind: "text", title, body, first });
  }

  private readFields(block: SpecBlock, title: string | null, first: boolean) {
    const items: Obj[] = [];
    for (const item of block.items ?? []) {
      const value = at(this.root, item.path);
      const name = String(item.label ?? "");
      if (Array.isArray(value)) {
        const lines = value.map(show).filter((line): line is string => line !== null);
        if (lines.length === value.length && lines.length > 0) this.pieces.push({ kind: "list", title: name, items: lines });
        continue;
      }
      const shown = formatted(value, item.format, item.currency_code);
      if (shown === null || name === "" || technical(name, shown)) continue;
      const sentence = first && typeof value === "string" && words(shown).length >= 5 && (SENTENCE_FIELD.test(name) || len(shown) >= 60);
      if (sentence) this.sentences.push(shown);
      items.push({ label: clip(name, 80), value: clip(readable(shown), ITEM_MAX), sentence });
    }
    if (items.length > 0) this.pieces.push({ kind: "fields", title: title === "Details" ? null : title, items, details: title === "Details" });
  }

  private readChart(block: SpecBlock) {
    const rows = this.rowsOf(block);
    if (rows.length === 0) return;
    const counted = block.aggregate === "count";
    const series = (block.series ?? [])[0] ?? {};
    const groups = new Map<string, number>();
    for (const [key, row] of rows) {
      const name = show(block.x?.key ? key : at(row, block.x?.path));
      if (name === null) continue;
      const amount = counted ? 1 : numeric(at(row, series.path));
      if (amount !== null) groups.set(name, (groups.get(name) ?? 0) + amount);
    }
    if (groups.size < 2) return;
    const items = [...groups.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, amount]) => ({
        label: clip(name === name.toLowerCase() ? labelText(name) : name, 80),
        value: numeric(amount),
        text: counted ? null : formatted(amount, series.format, null),
        tone: TONE_WORDS[name.toLowerCase()] ?? null,
      }));
    const axis = String(block.x?.label ?? "");
    const name = present(block.title) ?? (counted ? `By ${axis.toLowerCase()}` : `${series.label} by ${axis.toLowerCase()}`);
    this.pieces.push({ kind: "bars", title: clip(name, 80), items, counted, rows_path: block.rows_path });
  }

  private readTable(block: SpecBlock, title: string | null, charted: boolean) {
    const rows = this.rowsOf(block);
    if (rows.length === 0) return;
    let columns: Obj[] = (block.columns ?? []).filter((column: Obj) => column.format !== "image");
    const plain = columns.filter((column) => !TECHNICAL_LABEL.test(String(column.label ?? "")));
    if (plain.some((column) => !column.hidden)) columns = plain;
    columns = this.quietColumns(columns, rows);
    let shown = columns.filter((column) => !column.hidden);
    this.counts.push([rows.length, title !== null && title !== "Details" ? title : countedAs(shown[0])]);
    if (shown.length === 0) return;
    if (rows.length === 1) {
      this.pieces.push({ kind: "fields", title, items: this.record(columns, rows[0]), details: false });
      return;
    }
    let sub = columns.find((column) => column.hidden && column.format === "text" && this.longText(column, rows)) ?? null;
    if (sub === null && shown.length >= 3) sub = shown.slice(1).find((column) => column.format === "text" && this.longText(column, rows)) ?? null;
    if (sub) shown = without(shown, [sub]);
    this.pieces.push({ kind: "table", title, columns: shown, sub, rows: rows.slice(0, MORE_ROWS), all: rows, total: rows.length, charted, rows_path: block.rows_path });
  }

  // A column that says the same thing on every row is noise: it goes. A yes or no flag such as
  // "Is verified" moves to the end, so it shows under "Show more" and leaves room for the real columns.
  private quietColumns(columns: Obj[], rows: Row[]): Obj[] {
    if (rows.length < 3) return columns;
    const same = columns.slice(1).filter((column) => {
      if (column.key) return false;
      const values = rows.map(([, row]) => formatted(at(row, column.path), column.format, column.currency_code));
      return values.every((value) => value != null && String(value) !== "") && new Set(values.map(String)).size === 1;
    });
    let kept = without(columns, same);
    if (!kept.some((column) => !column.hidden)) kept = columns;
    const flags = kept.slice(1).filter((column) => column.format === "boolean" && FLAG_LABEL.test(String(column.label ?? "")));
    return [...without(kept, flags), ...flags];
  }

  // ---- the sentence at the top ----

  private pickSummary(): string | null {
    if (this.document?.summary) return this.document.summary;
    const stopped = this.failureSummary();
    if (stopped !== null) return stopped;
    const text = this.pieces.find((piece) => piece.kind === "text" && piece.first);
    if (text) {
      const clean = unmarked(text.body);
      const lead = firstParagraph(clean);
      if (lead && len(lead.text) <= SUMMARY_MAX) {
        text.body = strip(subOnce(clean, lead.raw, ""));
        return lead.text;
      }
      const sentence = lead ? firstSentence(lead.text) : null;
      if (sentence !== null && lead) {
        text.body = withoutSentence(clean, lead, sentence);
        return clip(sentence, SUMMARY_MAX);
      }
    }
    if (this.sentences.length > 0) return wholeSentences(this.useSentence(this.sentences[0]));
    return this.countedSummary();
  }

  // "Failed: the sheet has no rows." The reason leaves the fields it came from, the status tile goes
  // (the summary says it) and the fields it sat with move onto the card.
  private failureSummary(): string | null {
    const stat = this.stats.find((item) => STATUS_LABEL.test(item.label) && STOPPED.test(item.value));
    if (!stat) return null;
    let found: { rank: [number, number]; piece: Piece; item: Obj } | null = null;
    for (const piece of this.pieces) {
      if (piece.kind !== "fields") continue;
      piece.items.forEach((item: Obj, index: number) => {
        if (!REASON_LABEL.test(item.label) || String(item.value).split(/\s+/).filter(Boolean).length < 3) return;
        const rank: [number, number] = [String(item.label).includes(" ") ? 0 : 1, index];
        if (found === null || rank[0] < found.rank[0] || (rank[0] === found.rank[0] && rank[1] < found.rank[1])) found = { rank, piece, item };
      });
      if (found) break;
    }
    if (found === null) return null;
    const { piece, item } = found as { piece: Piece; item: Obj };
    piece.items = piece.items.filter((other: Obj) => other !== item);
    piece.details = false;
    this.stats = this.stats.filter((other) => other !== stat);
    const text = `${stat.value}: ${item.value}`;
    return wholeSentences(/[.!?…]$/.test(text) ? text : `${text}.`);
  }

  private useSentence(sentence: string): string {
    const start = head(sentence, 40);
    for (const piece of this.pieces) if (piece.kind === "fields") piece.items = piece.items.filter((item: Obj) => !(item.sentence && String(item.value).startsWith(start)));
    return sentence;
  }

  // "Highest score: Acme (92). 12 companies in all." or "2 failed and 5 warnings in 33 checks. First to fix: Title tag."
  private foundSummary(): string | null {
    const tally = this.pieces.find((piece) => piece.kind === "bars" && piece.counted && piece.items.some((item: Obj) => item.tone));
    if (tally) {
      const total = tally.items.reduce((sum: number, item: Obj) => sum + (numeric(item.value) ?? 0), 0);
      let issues = tally.items.filter((item: Obj) => item.tone === "bad").concat(tally.items.filter((item: Obj) => item.tone === "warn"));
      // Not a check (leads qualified or rejected, orders shipped or late): say the biggest groups.
      if (!issues.some((item: Obj) => RESULT_WORDS[String(item.label).toLowerCase()])) issues = tally.items.slice(0, 3);
      const words = issues.slice(0, 2).map((item: Obj) => {
        const word = String(item.label).toLowerCase();
        const forms = RESULT_WORDS[word];
        return `${grouped(item.value)} ${forms ? forms[item.value === 1 ? 0 : 1] : word}`;
      });
      const counted = this.counts.find(([size]) => size === total);
      const of = counted ? `in ${grouped(total)} ${String(counted[1]).toLowerCase()}` : `out of ${grouped(total)}`;
      const head = words.length === 0 ? `Nothing to fix ${of.replace(/^out of/, "in")}.` : `${sentenceOf(words)} ${of}.`;
      const fix = words.length > 0 ? this.firstToFix() : null;
      return clip(fix ? `${head.slice(0, -1)}. First to fix: ${fix}.` : head, SUMMARY_MAX);
    }
    if (this.pick) {
      const [size, title] = this.counts.find(([, name]) => name === this.pick!.noun) ?? [this.pick.of, this.pick.noun];
      const all = size > 1 ? ` ${grouped(size)} ${String(title).toLowerCase()} in all.` : "";
      return clip(`${this.pick.label}: ${this.pick.title} (${this.pick.value}).${all}`, SUMMARY_MAX);
    }
    return null;
  }

  // The name of the first row a check table marks as failed.
  private firstToFix(): string | null {
    for (const piece of this.pieces) {
      if (piece.kind !== "table") continue;
      const badge = piece.columns.find((column: Obj) => column.badge);
      if (!badge || !this.checks(piece, badge)) continue;
      const row = piece.rows.find(([, value]: Row) => this.toneOf(badge, value) === "bad") ?? piece.rows.find(([, value]: Row) => this.toneOf(badge, value) === "warn");
      if (!row) continue;
      const name = this.nameOf(piece.columns[0], row);
      if (name !== null) return name;
    }
    return null;
  }

  // A row's name as a sentence can say it: words, not a number, a date or a result word.
  private nameOf(column: Obj, [key, row]: Row): string | null {
    if (column.format !== "text") return null;
    const name = formatted(column.key ? key : at(row, column.path), column.format, column.currency_code);
    if (name === null || len(name) > 80 || !/\p{L}/u.test(name) || TONE_WORDS[name.toLowerCase()] || /^\d{1,2} \p{L}{3} \d{4}/u.test(name)) return null;
    return readable(name);
  }

  // A table of check results: some row failed, gave an error or a warning. A list of leads with some rejected is not one.
  private checks(piece: Piece, column: Obj): boolean {
    return piece.all.some(([, row]: Row) => {
      const shown = formatted(at(row, column.path), column.format, column.currency_code);
      return shown !== null && /^(?:fail(?:ed)?|error|warn(?:ing)?|critical)$/i.test(shown);
    });
  }

  private toneOf(column: Obj, row: Json): string {
    const shown = formatted(at(row, column.path), column.format, column.currency_code);
    return shown === null ? "plain" : (TONE_WORDS[shown.toLowerCase()] ?? "plain");
  }

  // A check table lists what failed first, then the warnings, then the rest, each in its own order.
  private worstFirst() {
    for (const piece of this.pieces) {
      if (piece.kind !== "table") continue;
      const badge = piece.columns.find((column: Obj) => column.badge);
      if (!badge || !this.checks(piece, badge)) continue;
      const rank = (row: Row) => TONE_ORDER[this.toneOf(badge, row[1])] ?? 2;
      const ordered = piece.all.map((row: Row, index: number) => [row, index] as const).sort((a: readonly [Row, number], b: readonly [Row, number]) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([row]: readonly [Row, number]) => row);
      piece.all = ordered;
      piece.rows = ordered.slice(0, MORE_ROWS);
    }
  }

  // The row a shortlist ranks first: the most of its main measure (the least, for a rank).
  private topPick(): Obj | null {
    // A check card leads with what failed, not with its best part.
    if (this.pieces.some((piece) => piece.kind === "bars" && piece.counted && piece.items.some((item: Obj) => item.tone))) return null;
    const tables = this.pieces.filter((piece) => piece.kind === "table");
    if (tables.some((piece) => piece.columns.some((column: Obj) => column.badge && piece.all.some(([, row]: Row) => this.toneOf(column, row) !== "plain")))) return null;
    const table = tables.find((piece) => !piece.details && piece.total >= 3);
    if (!table) return null;
    const name = table.columns[0];
    const measure = table.columns.slice(1).find((column: Obj) => NUMBER_FORMATS.includes(column.format) && PICK_LABEL.test(String(column.label ?? "")));
    if (!name || !measure) return null;
    const values = table.all.map(([, row]: Row) => numeric(at(row, measure.path)));
    const found = values.filter((value: number | null) => value !== null);
    if (found.length < table.all.length * 0.8 || new Set(found).size < 2) return null;
    const low = LOW_IS_BEST.test(String(measure.label));
    let best = -1;
    values.forEach((value: number | null, index: number) => {
      if (value !== null && (best < 0 || (low ? value < values[best]! : value > values[best]!))) best = index;
    });
    const [key, row] = table.all[best] as Row;
    const title = this.nameOf(name, [key, row]);
    const value = formatted(at(row, measure.path), measure.format, measure.currency_code);
    if (title === null || value === null) return null;
    const facts = table.columns
      .filter((column: Obj) => column !== name && column !== measure)
      .flatMap((column: Obj) => {
        const shown = formatted(at(row, column.path), column.format, column.currency_code);
        return shown === null || len(shown) > 40 || technical(column.label, shown) ? [] : [{ label: clip(String(column.label ?? ""), 40), value: column.badge ? labelText(shown)! : readable(shown) }];
      })
      .filter((fact: Obj) => fact.label !== "")
      .slice(0, 3);
    const sub = table.sub ? clip(flat(show(at(row, table.sub.path))), SUB_MAX) : null;
    // The list already starts with the top pick: the card shows it once, as the highlight.
    if (best === 0) table.picked = true;
    const said = lowerFirst(String(measure.label));
    const label = low ? `Top ${said}` : `Highest ${said}`;
    return { label, title, value, facts, sub, of: table.total, noun: table.title ?? countedAs(name) };
  }

  // "12 results and 5 competitors. Visibility score 62, mentions 14."
  private countedSummary(): string | null {
    const found = this.foundSummary();
    if (found !== null) return found;
    const lists = uniq(this.counts)
      .slice(0, 3)
      .map(([size, title]) => `${grouped(size)} ${size === 1 ? one(title.toLowerCase()) : title.toLowerCase()}`);
    const sizes = this.counts.map(([size]) => size);
    // The number tiles sit right under the summary, so it names them only when there is no list to count.
    let numbers =
      lists.length === 0
        ? this.stats
            .filter((stat) => !sizes.some((size) => size === stat.raw))
            .slice(0, 3)
            .map((stat) => `${stat.label} ${stat.value}`)
        : [];
    if (lists.length === 0 && numbers.length === 0) numbers = this.stats.slice(0, 3).map((stat) => `${stat.label} ${stat.value}`);
    const parts = [sentenceOf(lists), numbers.length === 0 ? null : numbers.join(", ")].filter((part): part is string => part !== null);
    return parts.length === 0 ? null : clip(`${parts.join(". ")}.`, SUMMARY_MAX);
  }

  // ---- laying the card out ----

  private layOut(): [Obj[], Obj[]] {
    let main: Obj[] = [];
    let rest: Obj[] = [];
    const score = this.stats.find(
      (stat) => SCORE_LABEL.test(stat.label) && !stat.worked_out && stat.format !== "percent" && typeof stat.raw === "number" && stat.raw > 10 && stat.raw <= 100,
    );
    if (score) {
      this.stats = this.stats.filter((stat) => !equal(stat, score));
      main.push({ type: "score", label: score.label, value: score.raw, max: 100 });
    }
    const sizes = this.counts.map(([size]) => size);
    const named = this.counts.map(([size, name]) => [size, String(name).toLowerCase()]);
    // A tile that only counts a list the card draws says nothing the list and the top line do not.
    if (this.stats.length > 1 || this.pieces.length > 0) {
      this.stats = this.stats.filter(
        (stat) => !((sizes.some((size) => size === stat.raw) && COUNT_LABEL.test(stat.label)) || named.some(([size, name]) => size === (stat.raw ?? undefined) && name === stat.label.toLowerCase())),
      );
    }
    if (this.pick) main.push(compactObj({ type: "highlight", label: this.pick.label, title: this.pick.title, value: this.pick.value, sub: this.pick.sub, facts: this.pick.facts.length > 0 ? this.pick.facts : null }));
    const stats = this.stats.map((stat) => ({ label: stat.label, value: stat.value }));
    if (stats.length > 0) main.push({ type: "stats", items: stats.slice(0, VISIBLE_STATS) });
    const extras = [...stats.slice(VISIBLE_STATS), ...this.extras];
    const more = extras.length > 0 ? { type: "fields", title: "More", items: extras } : null;
    // A document reads in one go: nothing else sits on the card with it.
    if (more && !this.document) rest.push(more);

    let room = MAIN_BLOCKS;
    let tables = MAIN_TABLES;
    this.dropDoubledTables();
    for (const piece of this.pieces) {
      const fits = room > 0 && !piece.details && (piece.kind !== "table" || tables > 0) && (!this.document || !!piece.document);
      const [shownRaw, full] = this.blocksFor(piece, fits);
      const shown = several(shownRaw);
      if (shown.length > 0 && fits) {
        main.push(...shown);
        room -= 1;
        if (piece.kind === "table") tables -= 1;
        rest.push(...several(full));
      } else {
        rest.push(...(full ? several(full) : shown));
      }
    }
    if (more && this.document) rest.push(more);
    if (main.length === 0) main = rest.splice(0, MAIN_BLOCKS);
    // The same list charted twice in the layout is drawn once.
    main = uniq(main);
    const ids = main.map((block) => block.id).filter((id) => id != null);
    // A whole block only stands in for a block that is on the card.
    rest = uniq(rest).map((block) => (ids.includes(block.replaces) ? block : except(block, "replaces")));
    const finalMain = main.map((block) => (rest.some((other) => other.replaces === block.id) ? block : except(block, "id")));
    return [finalMain, without(rest, finalMain)];
  }

  // A chart sits above the table of the same list. The same numbers are drawn once.
  private dropDoubledTables() {
    const gone: Piece[] = [];
    for (const table of this.pieces.filter((piece) => piece.kind === "table" && piece.charted)) {
      const bars = this.pieces.filter((piece) => piece.kind === "bars" && equal(piece.rows_path, table.rows_path) && !piece.counted);
      if (bars.length === 0) continue;
      if (table.columns.length <= 2 && table.sub === null && table.total <= MORE_ROWS) gone.push(table);
      else gone.push(...bars);
    }
    this.pieces = this.pieces.filter((piece) => !gone.includes(piece));
  }

  private blocksFor(piece: Piece, visible: boolean): [Obj | Obj[] | null, Obj | Obj[] | null] {
    switch (piece.kind) {
      case "text":
        return this.textBlocks(piece, visible);
      case "list":
        return listBlocks(piece);
      case "fields":
        return [fieldsBlock(piece), null];
      case "bars":
        return barsBlocks(piece);
      case "table":
        return this.tableBlocks(piece);
    }
  }

  private textBlocks(piece: Piece, visible: boolean): [Obj[] | null, Obj[] | null] {
    const blocks = written(piece.body, piece.title, piece.document ? DOCUMENT_MAX : PROSE_MAX);
    if (blocks.length === 0) return [null, null];
    if (!visible) return [blocks, null];
    // The card cuts a long block short. Under "Show more" the whole block takes its place.
    const pairs = blocks.slice(0, this.pieces.length === 1 ? MAIN_BLOCKS : 1).map((block) => standIn(trimmed(block), block));
    const rest = [...pairs.map(([, whole]) => whole).filter((b): b is Obj => b !== null), ...blocks.slice(pairs.length)];
    return [pairs.map(([shown]) => shown!), rest.length === 0 ? null : rest];
  }

  private tableBlocks(piece: Piece): [Obj | null, Obj | null] {
    const full = this.gridOf(piece, piece.columns.slice(0, MORE_COLUMNS), piece.rows);
    let front = piece.columns.slice(0, piece.sub ? MAIN_COLUMNS - 1 : MAIN_COLUMNS);
    if (this.narrow(piece)) front = piece.columns.slice(0, MORE_COLUMNS);
    const rest = piece.rows.slice(piece.picked ? 1 : 0);
    const shown = this.gridOf(piece, front, rest.slice(0, shownCount(rest.length, VISIBLE_ROWS)));
    if (shown === null) return [null, full];
    // "Show more" puts the whole table in the place of the card's table.
    return standIn(shown, full);
  }

  // Short cells (numbers, names, dates): every column fits on the card.
  private narrow(piece: Piece): boolean {
    const columns: Obj[] = piece.columns.slice(0, MORE_COLUMNS);
    if (piece.sub || columns.length <= MAIN_COLUMNS) return false;
    const widths = columns.map((column) => {
      const cells = piece.rows.slice(0, VISIBLE_ROWS).map(([key, row]: Row) => len(formatted(column.key ? key : at(row, column.path), column.format, column.currency_code) ?? ""));
      return Math.max(len(String(column.label ?? "")), ...cells);
    });
    return widths.reduce((a, b) => a + b, 0) <= ROW_WIDTH;
  }

  private gridOf(piece: Piece, columns: Obj[], rows: Row[]): Obj | null {
    const cells = rows.map(([key, row]) => columns.map((column, index) => this.cellOf(column, key, row, index === 0 ? piece.sub : null)));
    const keep = columns.map((_, index) => index).filter((index) => cells.some((row) => row[index] !== ""));
    if (keep.length === 0 || cells.length === 0) return null;
    // A gap in a column that has values elsewhere shows as a dash, not a blank.
    return compactObj({ type: "table", title: piece.title, columns: keep.map((index) => String(columns[index].label ?? "")), rows: cells.map((row) => keep.map((index) => (row[index] === "" ? "-" : row[index]))) });
  }

  private cellOf(column: Obj, key: string | null, row: Json, sub: Obj | null): string | Obj {
    const value = column.key ? key : at(row, column.path);
    const shown = clip(formatted(value, column.format, column.currency_code), CELL_MAX) ?? "";
    if (shown === "") return shown;
    if (column.badge && len(shown) <= 32) return { text: labelText(shown), tone: TONE_WORDS[shown.toLowerCase()] ?? "plain" };
    const below = sub ? clip(flat(show(at(row, sub.path))), SUB_MAX) : null;
    return below ? { text: readable(shown), sub: below } : readable(shown);
  }

  private record(columns: Obj[], [key, row]: Row): Obj[] {
    return columns.flatMap((column) => {
      const shown = formatted(column.key ? key : at(row, column.path), column.format, column.currency_code);
      return shown === null || technical(column.label, shown) ? [] : [{ label: clip(String(column.label ?? ""), 80), value: clip(shown, ITEM_MAX) }];
    });
  }

  // ---- values ----

  private rowsOf(block: SpecBlock): Row[] {
    const value = at(this.root, block.rows_path);
    if (block.rows === "map" && isObj(value)) return Object.entries(value);
    return Array.isArray(value) ? value.filter((row) => row !== null).map((row) => [null, row] as Row) : [];
  }

  private aggregate(block: SpecBlock): number | null {
    const rows = this.rowsOf(block);
    if (block.aggregate === "count") return rows.length;
    const numbers = rows.map(([, row]) => numeric(at(row, block.path))).filter((n): n is number => n !== null);
    if (numbers.length === 0) return null;
    const sum = numbers.reduce((a, b) => a + b, 0);
    switch (block.aggregate) {
      case "sum":
        return sum;
      case "avg":
        return sum / numbers.length;
      case "min":
        return Math.min(...numbers);
      case "max":
        return Math.max(...numbers);
      default:
        return null;
    }
  }

  private longText(column: Obj, rows: Row[]): boolean {
    const texts = rows
      .slice(0, 10)
      .map(([, row]) => at(row, column.path))
      .filter((value): value is string => typeof value === "string");
    return texts.length > 0 && Math.floor(texts.reduce((sum, text) => sum + len(text), 0) / texts.length) >= 40;
  }
}

// ---- pieces with no state ----

function at(value: Json, path: unknown): Json {
  const found = dig(value, Array.isArray(path) ? path : path == null ? [] : [path as string]);
  return found === MISSING ? null : found;
}

function technical(name: unknown, shown: string): boolean {
  const text = strip(String(name ?? ""));
  return TECHNICAL_LABEL.test(text) || (PAGING_LABEL.test(text) && /^[\d,]+$/.test(shown)) || (/^(?:status|state|success)$/i.test(text) && (DONE_WORD.test(shown) || HTTP_STATUS.test(shown)));
}

function documentIn(root: Json): [Obj, string] | null {
  if (!isObj(root)) return null;
  const homes = [root, ...Object.values(root).filter(isObj)].filter((home) => shortField(home, DOCUMENT_TITLE_KEY, CELL_MAX) !== null);
  let best: [Obj, string] | null = null;
  for (const home of homes)
    for (const value of Object.values(home)) if (isDocument(value) && (best === null || len(value as string) > len(best[1]))) best = [home, value as string];
  return best;
}

function isDocument(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const size = len(value);
  const start = lstrip(value);
  return (
    size >= DOCUMENT_MIN &&
    size <= DOCUMENT_MAX &&
    !value.includes("```") &&
    !start.startsWith("<") &&
    !start.startsWith("{") &&
    !start.startsWith("[") &&
    (value.match(rx("^#{1,3}\\s+\\S", "gm")) ?? []).length >= DOCUMENT_HEADINGS
  );
}

function shortField(home: Obj, pattern: RegExp, max: number): string | null {
  for (const [key, entry] of Object.entries(home)) {
    if (pattern.test(key) && typeof entry === "string" && strip(entry) !== "" && len(entry) <= max) return strip(entry);
  }
  return null;
}

function sourceList(text: unknown): Obj[] | null {
  const lines = rsplit(String(text ?? ""), "\n")
    .map(strip)
    .filter((line) => line !== "");
  const matches = lines.map((line) => line.match(SOURCE_LINE));
  if (lines.length === 0 || matches.some((m) => m === null)) return null;
  if (!matches.every((m, i) => Number(m![1]) === i + 1)) return null;
  return matches.map((m) => compactObj({ title: present(m![2]), url: m![3].replace(/[.,;)]+$/, "") }));
}

function markSources(section: Obj, count: number) {
  const text = String(section.text ?? "");
  const numbers = [...new Set([...text.matchAll(SOURCE_MARK)].map((m) => Number(m[1])).filter((n) => n >= 1 && n <= count))];
  if (numbers.length === 0) return;
  section.text = strip(text.replace(SOURCE_MARK, (mark) => {
    const n = Number(mark.match(/\d+/)![0]);
    return n >= 1 && n <= count ? "" : mark;
  }));
  section.sources = numbers;
}

function wholeSentences(text: string): string {
  if (len(text) <= SUMMARY_MAX) return text;
  let kept = "";
  for (const sentence of rsplit(text, SENTENCE_SPLIT)) {
    if (len(kept) + len(sentence) + 1 > SUMMARY_MAX) break;
    if (kept !== "") kept += " ";
    kept += sentence;
  }
  return kept === "" ? clip(text, SUMMARY_MAX)! : kept;
}

// What a list is a list of, from its first column: "Keyword" makes "keywords".
function countedAs(column: Obj | undefined): string {
  const name = strip(String(column?.label ?? "")).toLowerCase();
  if (!(/^[a-z][a-z ]{2,24}$/.test(name) && !/^(?:name|title|label|key|value|id|item|column \d+)$/.test(name))) return "results";
  return /(?:s|x|ch|sh)$/.test(name) ? `${name}es` : `${name.replace(/([^aeiou])y$/, "$1ie")}s`;
}

type Lead = { raw: string; heading: string | null; text: string };

// The first paragraph that is words, not a heading, a list or a table.
function firstParagraph(text: string): Lead | null {
  for (const raw of rsplit(text, PARAGRAPHS)) {
    const [heading, lines] = headed(linesOf(strip(raw)).map(strip).filter((line) => line !== ""));
    if (lines.length === 0 || lines.length > 3 || words(lines.join(" ")).length < 4) continue;
    if (lines.some((line) => HEADING.test(line) || BULLET.test(line) || TABLE_ROW.test(line))) continue;
    if (!(lines.length === 1 || !lines.some((line) => LABELLED.test(line)))) continue;
    return { raw, heading, text: lines.join(" ") };
  }
  return null;
}

// The text once its first sentence has become the summary.
function withoutSentence(text: string, lead: Lead, sentence: string): string {
  if (!(len(sentence) <= SUMMARY_MAX && lead.text.startsWith(sentence))) return text;
  const left = strip(deletePrefix(lead.text, sentence));
  const heading = lead.heading !== null && !LEAD_HEADING.test(lead.heading) ? `## ${lead.heading}` : null;
  return strip(subOnce(text, lead.raw, left === "" ? "" : [heading, left].filter((x) => x !== null).join("\n")));
}

// [heading or null, the lines under it].
function headed(lines: string[]): [string | null, string[]] {
  const first = lines[0];
  if (first === undefined) return [null, lines];
  if (HEADING.test(first)) return [deleteSuffix(first.replace(HEADING, ""), ":"), lines.slice(1)];
  const under = lines.slice(1);
  const bare =
    under.length > 0 &&
    BARE_HEADING.test(first) &&
    !BULLET.test(first) &&
    !TABLE_ROW.test(first) &&
    words(first).length <= 8 &&
    (BULLET.test(under[0]) || under.reduce((sum, line) => sum + len(line), 0) > len(first) * 2);
  return bare ? [deleteSuffix(first, ":"), under] : [null, lines];
}

// The lines of a paragraph. An indented line under a bullet belongs to that bullet.
function paragraphLines(paragraph: string): string[] {
  const lines: string[] = [];
  for (const raw of linesOf(paragraph)) {
    const line = strip(raw);
    if (line === "") continue;
    if (lines.length > 0 && rx("^\\s+\\S").test(raw) && !BULLET.test(line) && BULLET.test(lines[lines.length - 1])) {
      const last = lines[lines.length - 1];
      lines[lines.length - 1] = `${last}${/[.!?:;,]$/.test(last) ? "" : "."} ${line}`;
    } else lines.push(line);
  }
  return lines;
}

function one(text: string): string {
  return /[^s]s$/.test(text) ? deleteSuffix(text, "s") : text;
}

function sentenceOf(list: string[]): string | null {
  if (list.length === 0) return null;
  const joined = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list[0];
  const chars = Array.from(joined);
  return chars[0].toUpperCase() + chars.slice(1).join("");
}

function several(blocks: Obj | Obj[] | null): Obj[] {
  if (Array.isArray(blocks)) return blocks.filter((b) => b !== null && b !== undefined);
  return blocks ? [blocks] : [];
}

function trimmed(block: Obj): Obj {
  switch (block.type) {
    case "doc":
      return { ...block, sections: block.sections.slice(0, MAIN_SECTIONS) };
    case "list":
      return { ...block, items: block.items.slice(0, VISIBLE_ITEMS) };
    case "table":
      return { ...block, rows: block.rows.slice(0, VISIBLE_ROWS) };
    default:
      return block;
  }
}

function listBlocks(piece: Piece): [Obj | null, Obj | null] {
  const items = piece.items.slice(0, MORE_ROWS).map((item: string) => clip(item, ITEM_MAX));
  const made = (lines: string[]) => compactObj({ type: "list", title: clip(piece.title, 80), items: lines });
  return standIn(made(items.slice(0, shownCount(items.length, VISIBLE_ITEMS))), made(items));
}

function fieldsBlock(piece: Piece): Obj | null {
  const items = piece.items.map((item: Obj) => slice(item, "label", "value"));
  return items.length === 0 ? null : compactObj({ type: "fields", title: piece.title, items });
}

function barsBlocks(piece: Piece): [Obj | null, Obj | null] {
  const toned = piece.items.some((item: Obj) => item.tone);
  if (piece.counted && toned) {
    const items = piece.items.slice(0, BAR_ITEMS).map((item: Obj) => ({ label: item.label, value: item.value, tone: item.tone ?? "plain" }));
    return [{ type: "tally", title: piece.title, items }, null];
  }
  const items = piece.items.map((item: Obj) => compactObj(slice(item, "label", "value", "text")));
  const made = (lines: Obj[]) => ({ type: "bars", title: piece.title, items: lines });
  return standIn(made(items.slice(0, BAR_ITEMS)), made(items.slice(0, MORE_ROWS)));
}

function kindOf(blocks: Obj[]): string | null {
  const types = blocks.map((block) => block.type);
  if (types.includes("score") || types.includes("tally")) return "check";
  if (types.includes("table")) return "shortlist";
  if (types.includes("doc")) return "written_piece";
  if (types.includes("stats") || types.includes("bars")) return "numbers";
  return types.includes("fields") ? "record" : null;
}

// ---- text ----

// Markdown marks taken out line by line; headings, bullets and table rows are
// kept so `written` can still tell them apart.
function unmarked(text: string): string {
  return strip(
    decoded(text)
      .replace(/```[a-z]*\n?/gi, "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/(\]\([^)]*\))(?=\[)/g, "$1, ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(rx("^\\s*>+\\s?", "gm"), "")
      .replace(rx("([^\\n])\\n(#{1,6}\\s)", "g"), "$1\n\n$2")
      .replace(/(\*\*|__|`)/g, "")
      .replace(/(?<![*\w])[*_]([^*_\n]+)[*_](?![*\w])/g, "$1")
      .replace(/\\([.\-!()#*_|])/g, "$1")
      .replace(rx("^\\s*(?:---+|\\*\\*\\*+)\\s*$", "gm"), "")
      .replace(/\n{3,}/g, "\n\n"),
  );
}

// Text under a cell is one plain line: no headings, bullets or table pipes.
function flat(text: string | null): string | null {
  if (text === null) return null;
  const lines = unmarked(text)
    .split("\n")
    .map((raw) => {
      const line = strip(raw).replace(/[ \t]{2,}/g, " ").replace(/^#{1,6}[ \t]+/, "").replace(/^(?:[-*•]|\d+[.)])[ \t]+/, "");
      if (TABLE_RULE.test(line)) return "";
      if (!line.startsWith("|") && !line.endsWith("|")) return line;
      return deleteSuffix(line.replace(/^\|/, ""), "|")
        .split(/[ \t]*\|[ \t]*/)
        .map(strip)
        .filter((cell) => cell !== "")
        .join(", ");
    });
  return present(lines.filter((line) => line !== "").join(" "));
}

// A text answer as blocks: headed paragraphs, bullet lists and tables.
function written(text: string, title: string | null, max = PROSE_MAX): Obj[] {
  const body = unmarked(text);
  if (body === "" || len(body) > max) return [];
  const blocks: Obj[] = [];
  let heading: string | null = null;
  for (const paragraph of rsplit(body, PARAGRAPHS)) {
    let lines = paragraphLines(paragraph);
    if (lines.length === 0) continue;
    const [found, rest] = headed(lines);
    lines = rest;
    if (found !== null) heading = found;
    if (lines.length === 0) continue;
    if (lines.length > 1 && lines.every((line) => TABLE_ROW.test(line) || TABLE_RULE.test(line))) {
      const made = pipeTable(lines, heading);
      if (made) blocks.push(made);
    } else if (lines.every((line) => BULLET.test(line))) {
      blocks.push(bulletList(heading, lines));
    } else if (lines.length > 1 && lines.slice(1).every((line) => BULLET.test(line)) && len(lines[0]) <= 120) {
      blocks.push(bulletList(deleteSuffix(lines[0], ":"), lines.slice(1)));
    } else {
      const section = compactObj({ heading: clip(heading, CELL_MAX), text: clip(lines.join("\n"), TEXT_MAX) });
      const last = blocks[blocks.length - 1];
      if (last && last.type === "doc") last.sections.push(section);
      else blocks.push({ type: "doc", sections: [section] });
    }
    heading = null;
  }
  if (title && blocks[0] && blocks[0].type === "doc" && blocks[0].sections[0].heading == null) blocks[0].title = title;
  return blocks;
}

function pipeTable(lines: string[], title: string | null): Obj | null {
  const rows = lines
    .filter((line) => !TABLE_RULE.test(line))
    .map((line) =>
      rsplit(strip(line).replace(/^\|/, "").replace(/\|$/, ""), "|").map((cell) => clip(strip(cell), CELL_MAX) ?? ""),
    );
  const [first, ...body] = rows;
  if (!first || body.length === 0) return null;
  const sized = body.slice(0, MORE_ROWS).map((row) => [...row, ...Array(first.length).fill("")].slice(0, first.length));
  return compactObj({ type: "table", title, columns: first, rows: sized });
}

// One value as the words a card shows, by the format its layout gives it.
function formatted(value: unknown, format: string | undefined, currency: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return present(value.map(show).filter((entry) => entry !== null).slice(0, 12).join(", "));
  if (typeof value === "object") return null;
  if (typeof value === "boolean") return show(value);
  return scalar(value as string | number, format, currency);
}

function scalar(value: string | number, format: string | undefined, currency: string | null | undefined): string | null {
  const number = typeof value === "number" ? value : null;
  switch (format) {
    case "percent":
      return number !== null ? `${rounded(Math.abs(number) <= 1 ? number * 100 : number, 1)}%` : show(value);
    case "currency":
      return number !== null ? `${(currency && CURRENCY_SIGNS[currency]) || (currency ? `${currency} ` : "")}${money(number)}` : show(value);
    case "duration":
      return number !== null ? duration(number) : show(value);
    case "date":
      return moment(value, false);
    case "datetime":
      return moment(value, true);
    case "url": {
      const text = show(value);
      return text === null ? null : deleteSuffix(text.replace(/^https?:\/\/(?:www\.)?/i, ""), "/");
    }
    case "number":
      return number !== null ? grouped(number) : show(value);
    default:
      return number !== null && format == null ? grouped(number) : show(value);
  }
}

function rounded(number: number, places: number): string {
  return deleteSuffix(String(round(number, places)), ".0");
}

function money(number: number): string {
  const [whole, cents] = Math.abs(number).toFixed(2).split(".");
  return `${number < 0 ? "-" : ""}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

function duration(seconds: number): string {
  const total = Math.abs(seconds);
  if (total < 1) return `${Math.round(seconds * 1000)} ms`;
  if (total < 60) return `${rounded(seconds, 1)} s`;
  const whole = Math.round(total);
  const text = whole >= 3600 ? `${Math.floor(whole / 3600)}h ${Math.floor((whole % 3600) / 60)}m` : `${Math.floor(whole / 60)}m ${whole % 60}s`;
  return seconds < 0 ? `-${text}` : text;
}

// A number of seconds (or milliseconds) since 1970, as a day in UTC.
function epoch(value: number, withTime: boolean): string | null {
  let seconds: number | null = null;
  if (value >= 946_684_800 && value <= 4_102_444_800) seconds = value;
  else if (value >= 946_684_800_000 && value <= 4_102_444_800_000) seconds = value / 1000;
  if (seconds === null) return null;
  const at = new Date(seconds * 1000);
  const day = `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}`;
  const pad = (n: number) => String(n).padStart(2, "0");
  return withTime ? `${day}, ${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}` : day;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// A date as "5 Jan 2026", with the time when it has one. Read as written: no time zone change.
function moment(value: unknown, withTime: boolean): string | null {
  const text = show(value);
  if (typeof value === "number") return epoch(value, withTime) ?? text;
  if (text === null || typeof value !== "string") return text;
  const found = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/);
  if (!found) return text;
  const [, year, month, day, hour, minute] = found;
  const m = Number(month);
  const d = Number(day);
  if (m < 1 || m > 12 || d < 1 || d > 31) return text;
  const date = `${d} ${MONTHS[m - 1]} ${Number(year)}`;
  return withTime && /\d{1,2}:\d{2}/.test(text) && hour !== undefined ? `${date}, ${hour.padStart(2, "0")}:${minute}` : date;
}
