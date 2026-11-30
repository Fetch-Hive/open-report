import { label as labelOf, lowerFirst, nestedLabel, truncate, MAX_LABEL_LENGTH, MAX_TITLE_LENGTH } from "./labeler.js";
import { itemKind, presence, semantic, MAX_VALUE_LENGTH, type Shape, type ShapeNode } from "./shape.js";
import { numberHint } from "./valueTypes.js";
import { strip } from "./util.js";

// Turns a shape into a layout (a "spec") with rules alone: no model, no
// network. The same shape always gives the same layout. A spec names blocks
// (stat, badge, text, key_value, table, chart) and where in the output each
// one reads its data. It never holds output values.

export type Path = (string | number)[];
export type SpecBlock = { [key: string]: any };
export type SpecSection = { title?: string; blocks: SpecBlock[] };
export type Spec = { schema_version: 1; compiler_version: string; source: "rules"; title?: string; input?: { parse: string }; sections: SpecSection[] };
export type CompileStatus = "report" | "plain" | "empty" | "not_applicable";
export type Decision = { rule: string; path?: Path; block?: string; note?: string };
export type Compiled = { status: CompileStatus; spec: Spec | null; decisions: Decision[] };

export const COMPILER_VERSION = "rules-7";

export const LIMITS = {
  MAX_SECTIONS: 12,
  MAX_BLOCKS: 40,
  MAX_SECTION_BLOCKS: 12,
  MAX_KEY_VALUE_ITEMS: 20,
  MAX_TABLE_COLUMNS: 24,
  MAX_VISIBLE_TABLE_COLUMNS: 8,
  MAX_CHART_SERIES: 3,
  MAX_BADGE_TONES: 20,
  MAX_PATH_SEGMENT_LENGTH: 200,
  MIN_CHART_POINTS: 3,
  MAX_CHART_POINTS: 50,
};

const MAX_BADGES = 4;
const MAX_STATS = 6;
const MAX_TEXTS = 2;
const MAX_TABLES = 4;
const MAX_CHARTS = 3;
const ENOUGH_GIVEN_STATS = 3;
const MIN_COLUMN_PRESENCE = 0.2;
const BAR_CHART_MAX_FIELDS = 4;
const SERIES_SCALE = 20;
const SHORT_LIST = 8;
const SMALL_RECORD_NUMBERS = 3;
const MAX_BADGE_VALUE_LENGTH = 20;
const MAX_SUMMARY_FIELDS = 4;
const ID_COLUMN_ROOM = 4;
const TIME_SERIES_OTHER_FIELDS = 1;
// When the output is several results side by side and does not fit one page,
// each top-level field gets its own section with these caps.
const PART_CAPS: Caps = { badge: 4, stat: 4, lead: 1, text: 1, table: 3, chart: 3, detail: 2 };
const MIN_PARTS = 3;
const CONSTANT_COLUMN_ROWS = 3;
const PLAIN_COLUMN = 40;
const TOP_ROWS = 10;
const MAX_BREAKDOWNS = 2;
const MIN_TOTAL_ROWS = 3;
const ENOUGH_PLAIN_COLUMNS = 3;
// A measure whose name already says it is a total or an average keeps that name on a worked-out card.
const SAYS_TOTAL = /^(?:total|sum)\b/i;
const SAYS_AVERAGE = /^(?:average|avg|mean)\b/i;

// A measure with one of these names is averaged over the rows, not added up.
// Per-item measures that do not add up across items: the search volume of ten keywords is not one total.
const NOT_ADDITIVE = /volume|searches|followers|subscribers|population|stars|forks|watchers|likes|votes|reviews|downloads|backlinks|authority|employees|headcount|market_?cap|valuation|height|weight|width|elevation|temperature/i;
const AVERAGE_KEY = /score|rating|rate|ratio|percent|pct|price|avg|average|mean|median|position|rank|age|duration|time|share|confidence|difficulty|cpc|ctr|density|relevance|quality|(?:^|_)(?:fit|signal)$/i;
// A stat with one of these names already says how long its list is.
const COUNT_KEY = /(?:count|total|length|size)$|^total/i;
// A column with one of these names is the first choice for a breakdown.
const GROUP_KEY = /(?:^|_)(?:type|category|status|state|model|platform|source|channel|kind|group|sentiment|intent|stage|tier|level|severity|priority)(?:_name)?$/i;
const STATUS_KEY = /(?:^|_)(?:status|state|label|severity|grade|result|decision|risk(?:_level)?|priority|level|verdict|sentiment|outcome|tier|rating_label)$/i;
const POSITIVE_KEY = /^(?:is_|has_)?(?:approved|passed|success|successful|ok|valid|verified|active|healthy|complete|completed|indexable|in_stock|enabled|https|mobile_friendly)$/i;
// The column that names a row. A field called name or title wins over the rest.
const STRONG_NAME_KEY = /(?:^|_)(?:name|title)$/i;
const NAME_KEY = /(?:^|_)(?:name|title|label|keyword|company|product|item|prompt|subject|theme|issue|check|task|city|plan|model|engine|category|description|term|domain|page|question|query)$/i;
// Numbers that are positions or codes, not quantities: never a stat or a chart series.
const NOT_A_QUANTITY = /(?:^|_)(?:id|rank|position|index|order|year|month|day|hour|week|quarter|zip|postcode|code|phone|lat|lng|latitude|longitude|version|page|per_page|limit|offset|ts|timestamp|status|level|tier|priority|severity|grade|step|season|episode|seq|sequence|skip|start|serial|revision|statuscode|status_code|items_per_page|num_found|took)$|(?:^|_)(?:rank|position|index)_/i;
// A name such as userId or objectID: a code, not a quantity.
const CAMEL_ID = /[a-z0-9](?:Id|ID)$/;
const notAQuantity = (key: string): boolean => NOT_A_QUANTITY.test(key.replace(/-/g, "_")) || CAMEL_ID.test(key);
// Top-level blocks that describe the request, not the result.
const PLUMBING_KEY = /^(?:meta|pagination|paging|debug|headers|request_id|trace_id)$/i;
const RECEIPT_KEY = /^(?:ok|success|sent|delivered|channel|channel_id|ts|thread_ts|message_id|message_ts|status|status_code)$/i;
const TOTAL_KEY = /score|total|count|sum|revenue|amount|mentions/i;
// A number between 0 and 1 is only shown as a percentage when its name says so.
const RATIO_KEY = /rate|ratio|share|percent|pct|fraction|probability|confidence|likelihood|ctr/i;
// A field that holds the address of a picture.
const IMAGE_KEY = /(?:^|_)(?:image|img|thumbnail|thumb|logo|avatar|icon|favicon|photo|picture|screenshot|cover|poster|banner)(?:_?(?:url|src|link|uri|path))?$/i;
// A text field or small record with one of these names is the report's own summary.
const SUMMARY_KEY = /^(?:summary|overview|conclusion|verdict|headline|takeaway|key_takeaways?|tl_?dr|answer|message)$/i;
const GENERIC_TEXT_KEY = /^(?:markdown|text|content|body|output|result|response)$/i;
const ID_NAME = /(?:^|_)id$/i;
const NOT_COUNTED_HINTS = ["id", "year", "unix_seconds", "unix_ms"];

export const TONE_WORDS: Record<string, string> = {
  good: "good", pass: "good", passed: "good", ok: "good", success: "good", completed: "good",
  approved: "good", approve: "good", positive: "good",
  warn: "warn", warning: "warn", partial: "warn", needs_work: "warn", "needs work": "warn", pending: "warn",
  fail: "bad", failed: "bad", error: "bad", poor: "bad", rejected: "bad", reject: "bad", negative: "bad",
  critical: "bad", invalid_input: "bad",
};
const CORE_TONES = ["good", "pass", "passed", "ok", "success", "completed", "approved", "warn", "warning", "partial", "pending", "fail", "failed", "error", "poor", "rejected"];

type Slot = "badge" | "stat" | "lead" | "text" | "table" | "chart" | "detail";
type Caps = Record<Slot, number>;
type TableRef = { id: string; path: Path; title: string | null };
type Candidate = { slot: Slot; priority: number; order: number; block: SpecBlock; rule: string; path: Path; table: TableRef | null };
type Column = { [key: string]: any };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const fields = (node: ShapeNode) => Object.entries(node.fields ?? {});
const lastString = (path: Path) => [...path].reverse().find((step): step is string => typeof step === "string");
const hintOf = (node: ShapeNode, key: string | null) => numberHint(node.min, node.max, !!node.integer, key);

/** Every place in a shape that has held a value? (Shape.pairs is empty.) */
function hasPlaces(node: ShapeNode | null | undefined): boolean {
  if (!node) return false;
  switch (node.type) {
    case "null":
      return false;
    case "object":
      if (node.cut || node.kind === "asset" || node.kind === "map") return true;
      return Object.keys(node.fields ?? {}).length > 0;
    case "array":
      return !!node.cut || node.items != null;
    default:
      return true;
  }
}

function orderKeys(block: SpecBlock): SpecBlock {
  const keys = ["type", "title", "kind", "rows_path", "rows", "columns", "x", "series", "aggregate", "top", "sort"];
  const rank = (key: string) => (keys.includes(key) ? keys.indexOf(key) : keys.length);
  return Object.fromEntries(Object.entries(block).sort(([a], [b]) => rank(a) - rank(b)));
}

function except<T extends Record<string, any>>(obj: T, ...names: string[]): T {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) if (!names.includes(k)) out[k] = v;
  return out as T;
}

export function compile(shape: Shape | null): Compiled {
  return new Compiler(shape).compile();
}

class Compiler {
  private decisions: Decision[] = [];
  private candidates: Candidate[] = [];
  private order = 0;
  private overflowed = false;
  private inPart = false;

  constructor(private shape: Shape | null) {}

  compile(): Compiled {
    try {
      return this.build();
    } catch (error) {
      this.decisions.push({ rule: "fallback.error", note: String(error).slice(0, 200) });
      return this.rawFallback();
    }
  }

  // ---- deciding what kind of report this is ----

  private build(): Compiled {
    const root = this.shape && typeof this.shape === "object" ? this.shape.root : null;
    if (!root || this.nothingIn(root)) return this.finish("empty", null, "worth.empty");
    const [base, node] = this.contentRoot(root);
    switch (node.type) {
      case "string":
      case "number":
      case "boolean":
        return this.wholeOutputAsText(node);
      case "array":
      case "object":
        return this.containerReport(base, node);
      default:
        return this.rawFallback();
    }
  }

  private nothingIn(root: ShapeNode): boolean {
    if (!hasPlaces(root)) return true;
    return root.type === "string" && semantic(root) === "empty";
  }

  private contentRoot(root: ShapeNode): [Path, ShapeNode] {
    const path = this.shape?.wrapper_path ?? [];
    let node: ShapeNode | undefined | null = root;
    for (const key of path) node = node?.fields?.[key];
    return node ? [[...path], node] : [[], root];
  }

  private wholeOutputAsText(node: ShapeNode): Compiled {
    const block: SpecBlock = { type: "text", path: [] };
    if (semantic(node) === "markdown") block.markdown = true;
    this.decide("worth.text_only", [], "text");
    return this.finish("plain", [{ blocks: [block] }], null);
  }

  private containerReport(base: Path, node: ShapeNode): Compiled {
    if (this.assetsOnly(node)) return this.finish("not_applicable", null, "worth.assets_only");
    if (this.isRows(node)) this.addRows(node, base, 0, null);
    else if (node.type === "object" && node.fields) this.collectRecord(node, base, 0, null);
    let sections = this.layout();
    if (this.overflowed) sections = this.partsLayout(base, node) ?? sections;
    return sections.length === 0 ? this.rawFallback() : this.finish("report", sections, null);
  }

  // ---- an output that is several results side by side ----

  // A record whose fields are all records and lists (the results of several
  // steps). When there are three or more and they do not fit one page,
  // nothing is dropped: each top-level field becomes its own titled section.
  private partsLayout(base: Path, node: ShapeNode): SpecSection[] | null {
    if (node.type !== "object" || node.kind !== "record" || !node.fields) return null;
    const kept = fields(node).filter(([key, field]) => this.usableKey(key) && field.type !== "null" && field.present > 0);
    const parts = kept.filter(([, field]) => field.type === "object" || field.type === "array");
    if (parts.length < MIN_PARTS || parts.length !== kept.length) return null;

    const saved = this.decisions;
    this.decisions = saved.filter((d) => !("block" in d) && !/^(?:cap|skip|detail)\./.test(d.rule));
    this.decide("layout.one_section_per_result", base, null, `${parts.length} results`);
    const sections: SpecSection[] = [];
    for (const [key, field] of parts) {
      if (PLUMBING_KEY.test(key)) {
        this.decide("skip.plumbing", [...base, key], null);
        continue;
      }
      sections.push(...this.partSections(labelOf(key, MAX_TITLE_LENGTH), () => this.part(key, field, [...base, key])));
    }
    const fitted = this.fit(sections);
    if (fitted.length === 0) {
      this.decisions = saved;
      return null;
    }
    return fitted;
  }

  private part(key: string, field: ShapeNode, path: Path) {
    if (this.isRows(field)) this.addRows(field, path, 0, null);
    else if (field.type === "object" && field.kind === "asset") this.decide("skip.assets", path, null);
    else if (field.type === "object" && field.fields && !field.cut) this.collectRecord(field, path, 0, null);
    else if (field.type === "array" && field.items && !field.cut) {
      const items: SpecBlock[] = [];
      this.listField(key, field, path, 0, null, items);
      this.keepDetails(items, path, 0, null);
    }
  }

  private partSections(title: string | null, fill: () => void): SpecSection[] {
    this.candidates = [];
    this.overflowed = false;
    this.inPart = title !== null;
    fill();
    const blocks = this.layout(PART_CAPS)
      .flatMap((section) => {
        let inner = section.blocks;
        if (section.title != null && section.title !== "Details") {
          const heading = section.title;
          inner = inner.map((block) => (block.type === "table" || (block.type === "chart" && block.title == null) ? { ...block, title: heading } : block));
        }
        return inner.map(orderKeys);
      })
      .slice(0, LIMITS.MAX_SECTION_BLOCKS);
    if (blocks.length === 0) return [];
    return [title !== null ? { title, blocks } : { blocks }];
  }

  // Keeps whole sections, in order, while the report has room.
  private fit(sections: SpecSection[]): SpecSection[] {
    let total = 0;
    return sections.slice(0, LIMITS.MAX_SECTIONS).filter((section) => {
      total += section.blocks.length;
      if (total <= LIMITS.MAX_BLOCKS) return true;
      this.decide("cap.dropped", [], null, `section ${section.title ?? ""}: report is full`);
      return false;
    });
  }

  private assetsOnly(node: ShapeNode): boolean {
    if (node.type === "object" && node.kind === "asset") return true;
    return node.type === "array" && !!node.items && node.items.type === "object" && node.items.kind === "asset";
  }

  private isRows(node: ShapeNode): boolean {
    if (node.cut) return false;
    if (node.type === "array") return node.items != null;
    return node.type === "object" && node.kind === "map" && node.entries != null;
  }

  // Shows the whole output as formatted JSON. The last resort: always valid.
  private rawFallback(): Compiled {
    this.decide("fallback.raw_json", [], "key_value");
    return this.finish("plain", [{ blocks: [{ type: "key_value", items: [{ label: "Output", path: [], format: "json" }] }] }], null);
  }

  private finish(status: CompileStatus, sections: SpecSection[] | null, rule: string | null): Compiled {
    if (rule) this.decide(rule, [], null);
    const spec = sections ? this.specFor(sections) : null;
    return { status, spec, decisions: this.decisions };
  }

  private specFor(sections: SpecSection[]): Spec {
    const spec: Spec = { schema_version: 1, compiler_version: COMPILER_VERSION, source: "rules", sections: [] };
    const parse = this.shape?.parse;
    if (parse === "json_string" || parse === "json_fenced") spec.input = { parse };
    delete (spec as Partial<Spec>).sections;
    spec.sections = sections;
    return spec;
  }

  private decide(rule: string, path: Path, block: string | null, note: string | null = null) {
    const decision: Decision = { rule, path };
    if (block !== null) decision.block = block;
    if (note !== null) decision.note = note;
    this.decisions.push(decision);
  }

  // ---- sorting the fields of a record into roles ----

  private collectRecord(node: ShapeNode, path: Path, depth: number, parentKey: string | null) {
    const items: SpecBlock[] = [];
    for (const [key, field] of fields(node)) {
      if (!this.usableKey(key)) continue;
      const fieldPath = [...path, key];
      if (field.type === "null" || !field.present) continue;
      if (depth === 0 && PLUMBING_KEY.test(key)) {
        this.decide("skip.plumbing", fieldPath, null);
        continue;
      }
      this.sortField(key, field, fieldPath, depth, parentKey, node, items);
    }
    this.keepDetails(items, path, depth, parentKey);
  }

  private usableKey(key: unknown): key is string {
    return typeof key === "string" && [...key].length >= 1 && [...key].length <= LIMITS.MAX_PATH_SEGMENT_LENGTH;
  }

  private sortField(key: string, field: ShapeNode, path: Path, depth: number, parentKey: string | null, parent: ShapeNode, items: SpecBlock[]) {
    switch (field.type) {
      case "number":
        return this.numberField(key, field, path, depth, parentKey, parent, items);
      case "boolean":
        return this.booleanField(key, path, depth, parentKey, items);
      case "string":
        return this.stringField(key, field, path, depth, parentKey, items);
      case "array":
        return this.listField(key, field, path, depth, parentKey, items);
      case "object":
        return this.objectField(key, field, path, depth, items);
      default:
        items.push(this.detailItem(key, path, "text")); // mixed: shown as text, never formatted
    }
  }

  private numberField(key: string, field: ShapeNode, path: Path, depth: number, parentKey: string | null, parent: ShapeNode, items: SpecBlock[]) {
    const hint = hintOf(field, key);
    const quantity = !NOT_COUNTED_HINTS.includes(hint ?? "") && !notAQuantity(key);
    const small = depth === 0 || (depth === 1 && fields(parent).filter(([, f]) => f.type === "number").length <= SMALL_RECORD_NUMBERS);
    if (quantity && small) {
      const block = { type: "stat", label: this.labelFor(key, depth === 0 ? null : parentKey), path, format: numberFormat(hint, key) };
      this.add("stat", (depth === 0 ? 70 : 60) + (TOTAL_KEY.test(key) ? 5 : 0), block, depth === 0 ? "stat.top_level_number" : "stat.number_in_small_record", path);
    } else {
      if (!quantity) this.decide("detail.number_not_a_quantity", path, "key_value", hint ?? "key");
      items.push(this.detailItem(key, path, quantity ? numberFormat(hint, key) : timeOrText(hint)));
    }
  }

  private booleanField(key: string, path: Path, depth: number, parentKey: string | null, items: SpecBlock[]) {
    if (depth !== 0) {
      items.push(this.detailItem(key, path, "boolean"));
      return;
    }
    const block: SpecBlock = { type: "badge", label: this.labelFor(key, parentKey), path };
    if (POSITIVE_KEY.test(key)) block.tones = { true: "good", false: "bad" };
    this.add("badge", 50, block, "badge.top_level_boolean", path);
  }

  private stringField(key: string, field: ShapeNode, path: Path, depth: number, parentKey: string | null, items: SpecBlock[]) {
    const kind = semantic(field);
    if (kind === "markdown" || kind === "long_text" || (depth === 0 && kind === "short_text" && SUMMARY_KEY.test(key))) {
      this.textBlock(key, path, depth, parentKey, kind);
    } else if (this.statusLike(key, field, kind) && depth <= 1) {
      const block = { type: "badge", label: this.labelFor(key, depth === 0 ? null : parentKey), path, tones: tonesFor(field) };
      this.add("badge", depth === 0 ? 80 : 65, block, kind === "enum" ? "badge.few_repeated_values" : "badge.status_key", path);
    } else {
      items.push(this.detailItem(key, path, stringFormat(kind, key)));
    }
  }

  private textBlock(key: string, path: Path, depth: number, parentKey: string | null, kind: string | null) {
    const block: SpecBlock = { type: "text", title: labelOf(depth === 0 || parentKey === null ? key : `${parentKey} ${key}`, MAX_TITLE_LENGTH), path };
    // Inside a titled section a field called markdown or content needs no title of its own.
    if (this.inPart && depth === 0 && GENERIC_TEXT_KEY.test(key)) delete block.title;
    if (kind === "markdown") block.markdown = true;
    this.add("text", depth === 0 ? 90 : 55, block, "text.long_text_field", path);
  }

  private statusLike(key: string, field: ShapeNode, kind: string | null): boolean {
    if (!(kind === "enum" || kind === "short_text") || (field.max_length ?? 0) > MAX_VALUE_LENGTH) return false;
    if (kind === "enum") return true;
    return STATUS_KEY.test(key) && (field.max_length ?? 0) <= MAX_BADGE_VALUE_LENGTH;
  }

  private listField(key: string, field: ShapeNode, path: Path, depth: number, parentKey: string | null, items: SpecBlock[]) {
    if (field.cut || field.items == null) return;
    if (this.assetsOnly(field)) return this.decide("skip.assets", path, null);
    if (itemKind(field) === "scalars" && (field.max_length ?? 0) <= SHORT_LIST) {
      this.decide("detail.short_list", path, "key_value");
      items.push(this.detailItem(key, path, "json"));
    } else {
      this.addRows(field, path, depth + 1, depth === 0 ? key : `${parentKey ?? ""} ${key}`);
    }
  }

  private objectField(key: string, field: ShapeNode, path: Path, depth: number, items: SpecBlock[]) {
    if (field.cut) return;
    if (field.kind === "asset") return this.assetLink(key, field, path, items);
    if (this.isRows(field)) return this.addRows(field, path, depth + 1, key);
    if (depth >= 2 || !field.fields) return this.decide("skip.too_deep", path, null);
    if (depth === 0 && this.isSummaryRecord(key, field)) return this.summaryRecord(key, field, path);
    if (this.isReceipt(field)) return this.decide("skip.receipt", path, null);
    this.collectRecord(field, path, depth + 1, key);
  }

  // A record that only says a message was delivered tells the reader nothing.
  private isReceipt(field: ShapeNode): boolean {
    const keys = Object.keys(field.fields ?? {});
    return keys.length > 0 && keys.every((name) => RECEIPT_KEY.test(name));
  }

  // A small record of sentences called summary, overview and so on: shown whole, near the top.
  private isSummaryRecord(key: string, field: ShapeNode): boolean {
    const list = fields(field);
    return SUMMARY_KEY.test(key) && list.length >= 1 && list.length <= MAX_SUMMARY_FIELDS && list.every(([, child]) => child.type === "string");
  }

  private summaryRecord(key: string, field: ShapeNode, path: Path) {
    const items = fields(field)
      .filter(([name]) => this.usableKey(name))
      .map(([name]) => this.detailItem(name, [...path, name], "text"));
    if (items.length === 0) return;
    this.add("lead", 88, { type: "key_value", title: labelOf(key, MAX_TITLE_LENGTH), items }, "details.summary_record", path);
  }

  private assetLink(key: string, field: ShapeNode, path: Path, items: SpecBlock[]) {
    if (field.fields?.file_url?.type !== "string") return;
    this.decide("detail.file_link", path, "key_value");
    items.push({ label: labelOf(key), path: [...path, "file_url"], format: "url" });
  }

  private detailItem(key: string, path: Path, format: string): SpecBlock {
    return { label: labelOf(key), path, format };
  }

  private keepDetails(items: SpecBlock[], path: Path, depth: number, parentKey: string | null) {
    if (items.length === 0) return;
    const block: SpecBlock = { type: "key_value", items: items.slice(0, LIMITS.MAX_KEY_VALUE_ITEMS) };
    if (depth > 0 && parentKey !== null) block.title = labelOf(parentKey, MAX_TITLE_LENGTH);
    this.add("detail", depth === 0 ? 75 : 45 - depth, block, depth === 0 ? "details.top_level_fields" : "details.nested_record", path);
  }

  private labelFor(key: string, parentKey: string | null): string {
    return parentKey !== null ? nestedLabel(parentKey, key) : labelOf(key);
  }

  private add(slot: Slot, priority: number, block: SpecBlock, rule: string, path: Path, table: TableRef | null = null) {
    this.order += 1;
    this.candidates.push({ slot, priority, order: this.order, block, rule, path, table });
  }

  // ---- tables and charts ----

  private addRows(node: ShapeNode, path: Path, depth: number, titleKey: string | null) {
    const map = node.type === "object";
    const rows = (map ? node.entries : node.items) as ShapeNode;
    if (rows.type === "object" && rows.kind === "asset") return this.decide("skip.assets", path, null);

    const columns = this.columnsFor(node, rows, map);
    if (!columns.some((column) => !column.hidden)) return this.decide("skip.no_columns", path, null);

    const table: SpecBlock = { type: "table", rows_path: path, columns };
    if (map) table.rows = "map";
    const title = titleKey !== null ? labelOf(titleKey, MAX_TITLE_LENGTH) : null;
    const width = columns.filter((column) => !column.hidden).length;
    const priority = 85 - depth * 10 + Math.min(width, 8);
    const ref: TableRef = { id: JSON.stringify(path), path, title };
    this.add("table", priority, table, tableRule(node, rows, map), path, ref);
    const chart = this.chartFor(node, rows, map);
    if (chart) this.add("chart", priority - 1, chart, chart.kind === "line" ? "chart.dates_on_x" : "chart.small_summary_list", path, ref);
    if (!(rows.type === "object" && rows.kind === "record")) return;

    const length = map ? (node.max_keys ?? 0) : (node.max_length ?? 0);
    const top = chart ? null : this.topChart(rows, length, map);
    if (top) this.add("chart", priority - 2, top, "chart.top_rows", path, ref);
    if (length >= LIMITS.MIN_CHART_POINTS) {
      const taken = [chart, top].filter(Boolean).map((other) => other!.x?.path);
      this.breakdownCharts(rows, path, map, taken).forEach((breakdown, index) => {
        this.add("chart", priority - 3 - index, breakdown, "chart.breakdown", path, ref);
      });
    }
    // A time series is read as a line, not as a sum of its points.
    if (!(chart && chart.kind === "line")) this.totals(rows, path, length, map);
  }

  // The rows with the highest values of the main measure, as bars.
  private topChart(rows: ShapeNode, length: number, map: boolean): SpecBlock | null {
    if (length < LIMITS.MIN_CHART_POINTS) return null;
    const measure = this.seriesFields(rows)[0];
    const name = map ? null : this.nameKeyFor(rows);
    if (!measure || (name === null && !map)) return null;
    if (name !== null && presence(rows.fields![name], rows.n) < 1.0) return null;
    const axis = map ? { label: "Name", key: true } : { label: labelOf(name), path: [name] };
    const block = chartBlock("bar", map, axis, [measure]);
    block.top = TOP_ROWS;
    block.title = truncate(`Highest ${lowerFirst(measure.label)}`, MAX_TITLE_LENGTH);
    return orderKeys(block);
  }

  // How many rows fall in each value of a category column. The column is
  // picked by its name, never by the values of one run.
  private breakdownCharts(rows: ShapeNode, path: Path, map: boolean, taken: unknown[]): SpecBlock[] {
    const name = this.nameKeyFor(rows);
    const free = fields(rows).filter(([key]) => this.usableKey(key) && key !== name && !taken.some((t) => same(t, [key])));
    const categories = free.filter(([key, field]) => this.isCategory(key, field)).map(([key]) => key).slice(0, MAX_BREAKDOWNS);
    // A yes or no column splits the rows in two.
    const flag = free.find(([, field]) => field.type === "boolean")?.[0];
    return [...categories, ...(flag !== undefined ? [flag] : [])].map((key) => this.breakdownChart(key, path, map));
  }

  private breakdownChart(key: string, path: Path, map: boolean): SpecBlock {
    const counted = { label: labelOf(lastString(path) ?? "rows"), path: [] };
    const block = chartBlock("donut", map, { label: labelOf(key), path: [key] }, [counted]);
    block.aggregate = "count";
    block.title = truncate(`By ${lowerFirst(labelOf(key))}`, MAX_TITLE_LENGTH);
    return orderKeys(block);
  }

  // A short text field whose name says it sorts rows into groups.
  private isCategory(key: string, field: ShapeNode): boolean {
    const kind = semantic(field);
    return (
      this.usableKey(key) &&
      field.type === "string" &&
      (kind === "enum" || kind === "short_text") &&
      (GROUP_KEY.test(key) || STATUS_KEY.test(key)) &&
      (field.max_length ?? 0) <= MAX_BADGE_VALUE_LENGTH
    );
  }

  // Stat cards worked out from the list: how many rows, and the main measure
  // added up (or averaged, when adding it up would mean nothing).
  private totals(rows: ShapeNode, path: Path, length: number, map: boolean) {
    if (length < MIN_TOTAL_ROWS) return;
    const base: SpecBlock = { type: "stat", rows_path: path };
    if (map) base.rows = "map";
    const name = lastString(path);
    if (name !== undefined) this.add("stat", 58, { ...base, label: labelOf(name), path: [], format: "number", aggregate: "count" }, "stat.row_count", path);

    const measure = this.seriesFields(rows)[0];
    if (!measure) return;
    const key = measure.path[0] as string;
    if (NOT_ADDITIVE.test(key)) return;
    const average = AVERAGE_KEY.test(key) || measure.format === "percent" || !rows.fields![key].integer;
    // "Total volume" is not made "Total total volume".
    const text = (average ? SAYS_AVERAGE : SAYS_TOTAL).test(measure.label) ? measure.label : truncate(`${average ? "Average" : "Total"} ${lowerFirst(measure.label)}`, MAX_LABEL_LENGTH);
    this.add("stat", 57, { ...base, label: text, path: measure.path, format: measure.format, aggregate: average ? "avg" : "sum" }, average ? "stat.row_average" : "stat.row_total", path);
  }

  private columnsFor(node: ShapeNode, rows: ShapeNode, map: boolean): Column[] {
    const columns: Column[] = map ? [{ label: "Name", key: true }] : [];
    let found: Column[];
    if (node.positions) {
      found = node.positions.flatMap((position, index) => (position ? [column(`Column ${index + 1}`, [index], position, null, 50)] : []));
    } else if (rows.type === "object" && rows.kind === "record") {
      found = this.recordColumns(rows);
    } else {
      found = [column("Value", [], rows, null, 50)];
    }
    return [...columns, ...chooseColumns(found, LIMITS.MAX_VISIBLE_TABLE_COLUMNS - columns.length, LIMITS.MAX_TABLE_COLUMNS - columns.length)];
  }

  private recordColumns(rows: ShapeNode): Column[] {
    const out: Column[] = [];
    let named = false;
    const nameKey = this.nameKeyFor(rows);
    for (const [key, field] of fields(rows)) {
      if (!this.usableKey(key) || field.type === "null") continue;
      if (field.type === "object" && field.kind === "record" && !field.cut) {
        for (const [subKey, sub] of fields(field).slice(0, 4)) {
          if (!this.usableKey(subKey) || ["object", "array", "null"].includes(sub.type)) continue;
          out.push({ ...column(nestedLabel(key, subKey), [key, subKey], sub, subKey, 45), presence: presence(sub, rows.n) });
        }
        continue;
      }
      const priority = this.columnPriority(key, field, named || key !== nameKey, rows);
      named ||= priority === 100;
      const made = { ...column(labelOf(key), [key], field, key, priority), presence: presence(field, rows.n) };
      // The column that names the row is read as a name, not as a badge.
      out.push(key === nameKey ? except(made, "badge") : made);
    }
    return out;
  }

  private nameKeyFor(rows: ShapeNode): string | null {
    const names = fields(rows)
      .filter(([key, field]) => {
        const kind = semantic(field);
        return this.usableKey(key) && field.type === "string" && NAME_KEY.test(key) && (kind === "short_text" || kind === "enum") && tellsRowsApart(field, rows);
      })
      .map(([key]) => key);
    return names.find((key) => STRONG_NAME_KEY.test(key)) ?? names[0] ?? null;
  }

  private columnPriority(key: string, field: ShapeNode, named: boolean, rows: ShapeNode): number {
    if (isConstant(field, rows)) return 22;
    const kind = semantic(field);
    switch (field.type) {
      case "string": {
        if (ID_NAME.test(key)) return 20;
        if (!named && NAME_KEY.test(key) && (kind === "short_text" || kind === "enum")) return 100;
        const table: Record<string, number> = {
          short_text: 80, enum: 82, number_like: 72, email: 58, date: 60, datetime: 60, url: 55, digits: 50, long_text: 30, markdown: 30, id: 20, empty: 5,
        };
        return table[kind ?? ""] ?? 40;
      }
      case "number":
        return ID_NAME.test(key) ? 20 : 75;
      case "boolean":
        return 70;
      case "array":
        return itemKind(field) === "scalars" ? 35 : 15;
      case "object":
        return 15;
      default:
        return 40;
    }
  }

  private chartFor(node: ShapeNode, rows: ShapeNode, map: boolean): SpecBlock | null {
    if (!(rows.type === "object" && rows.kind === "record")) return null;
    const length = map ? (node.max_keys ?? 0) : (node.max_length ?? 0);
    if (length < LIMITS.MIN_CHART_POINTS || length > LIMITS.MAX_CHART_POINTS) return null;
    let series = this.seriesFields(rows);
    if (series.length === 0) return null;

    const dateKey = this.timeSeriesKey(rows);
    if (dateKey !== null) {
      const axis = { label: labelOf(dateKey), path: [dateKey], format: semantic(rows.fields![dateKey]) };
      return chartBlock("line", map, axis, series);
    }
    const months = this.yearAndMonth(rows);
    if (months) {
      series = series.filter((entry) => !months.includes(entry.path[0]));
      const axis = { label: "Month", path: [months[0]], format: "date", month_path: [months[1]] };
      return series.length === 0 ? null : chartBlock("line", map, axis, series);
    }
    if (fields(rows).length > BAR_CHART_MAX_FIELDS) return null;
    const axis = map ? { label: "Name", key: true } : this.labelAxis(rows, length);
    return axis ? chartBlock("bar", map, axis, [series[0]]) : null;
  }

  // Rows are a time series when each has a date and is otherwise numbers
  // (one other field, such as a label, is allowed).
  private timeSeriesKey(rows: ShapeNode): string | null {
    const list = fields(rows);
    const found = list.find(([key, field]) => {
      const kind = semantic(field);
      return this.usableKey(key) && (kind === "date" || kind === "datetime") && presence(field, rows.n) >= 1.0;
    });
    if (!found) return null;
    const dateKey = found[0];
    const others = list.filter(([key, field]) => key !== dateKey && field.type !== "number").length;
    return others <= TIME_SERIES_OTHER_FIELDS ? dateKey : null;
  }

  // Rows that carry a year and a month as two numbers are a time series too.
  private yearAndMonth(rows: ShapeNode): [string, string] | null {
    const map = rows.fields!;
    const keys = Object.keys(map);
    const year = keys.find((key) => /^year$/i.test(key));
    const month = keys.find((key) => /^month$/i.test(key));
    if (!year || !month || ![year, month].every((key) => map[key].type === "number" && presence(map[key], rows.n) >= 1.0)) return null;
    if (!(Math.trunc(map[month].min ?? 0) >= 1 && Math.trunc(map[month].max ?? 0) <= 12)) return null;
    return fields(rows).filter(([, field]) => field.type !== "number").length <= TIME_SERIES_OTHER_FIELDS ? [year, month] : null;
  }

  // The field that names each bar: short text, on every row, and not the same few values over and over.
  private labelAxis(rows: ShapeNode, length: number): SpecBlock | null {
    const found = fields(rows).find(([name, field]) => {
      if (!(this.usableKey(name) && field.type === "string" && presence(field, rows.n) >= 1.0)) return false;
      const kind = semantic(field);
      if (!((kind === "short_text" || kind === "enum") && (field.max_length ?? 0) <= 60)) return false;
      const values = field.values;
      return values == null || values.length >= Math.max(length * 0.8, 2);
    });
    return found ? { label: labelOf(found[0]), path: [found[0]] } : null;
  }

  // Number fields that are quantities. Later ones are only added when they
  // are on a similar scale to the first.
  private seriesFields(rows: ShapeNode): SpecBlock[] {
    const numbers = fields(rows).filter(([key, field]) => {
      if (!(this.usableKey(key) && field.type === "number" && presence(field, rows.n) >= 0.8)) return false;
      if (notAQuantity(key)) return false;
      return !NOT_COUNTED_HINTS.includes(hintOf(field, key) ?? "");
    });
    const first = numbers.find(([key]) => TOTAL_KEY.test(key)) ?? numbers[0];
    if (!first) return [];
    const ordered = [first, ...numbers.filter(([key]) => key !== first[0])];
    const size = (field: ShapeNode) => Math.max(Math.abs(field.max ?? 0), Math.abs(field.min ?? 0));
    const scale = size(first[1]);
    return ordered
      .filter(([, field]) => similarScale(scale, size(field)))
      .slice(0, LIMITS.MAX_CHART_SERIES)
      .map(([key, field]) => ({ label: labelOf(key), path: [key], format: numberFormat(hintOf(field, key), key) }));
  }

  // ---- choosing what fits and laying it out ----

  private layout(caps: Caps | null = null): SpecSection[] {
    const chosen = this.choose(caps);
    if (this.onlyScraps(chosen)) return [];
    const tables = chosen
      .filter((c) => c.slot === "table")
      .sort((a, b) => a.path.length - b.path.length || a.order - b.order);
    const overview = (["badge", "stat", "lead", "text"] as Slot[]).flatMap((slot) =>
      chosen
        .filter((c) => c.slot === slot)
        .sort((a, b) => {
          const key = (c: Candidate) => [c.priority > 90 ? -c.priority : 0, c.block.aggregate ? 1 : 0, c.order];
          const [x, y] = [key(a), key(b)];
          return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
        }),
    );
    const sections: SpecSection[] = [];
    if (overview.length > 0) sections.push({ blocks: overview.map((c) => this.record(c)) });
    for (const table of tables) {
      const charts = chosen.filter((c) => c.slot === "chart" && c.table?.id === table.table!.id);
      const blocks = [...charts, table].map((c) => orderKeys({ ...this.record(c), rows_path: table.path }));
      const title = table.table!.title;
      sections.push(title !== null && (tables.length > 1 || overview.length > 0) ? { title, blocks } : { blocks });
    }
    const details = chosen.filter((c) => c.slot === "detail");
    if (details.length > 0) {
      const blocks = details.map((c) => this.record(c));
      sections.push(sections.length > 0 ? { title: "Details", blocks } : { blocks });
    }
    return sections;
  }

  // When part of the output was too deep to lay out and all that is left is
  // a few loose fields, raw JSON is more honest than a partial report.
  private onlyScraps(chosen: Candidate[]): boolean {
    return chosen.every((c) => c.slot === "detail") && this.decisions.some((d) => d.rule === "skip.too_deep");
  }

  private record(candidate: Candidate): SpecBlock {
    this.decide(candidate.rule, candidate.path, candidate.block.type);
    return candidate.block;
  }

  // Highest priority first, within the caps. Charts are picked last, because
  // a chart is only shown next to its table.
  private choose(caps: Caps | null): Candidate[] {
    const limits = caps ?? { badge: MAX_BADGES, stat: MAX_STATS, lead: 1, text: MAX_TEXTS, table: MAX_TABLES, chart: MAX_CHARTS, detail: 3 };
    const counts: Partial<Record<Slot, number>> = {};
    const chosen: Candidate[] = [];
    const tier = (c: Candidate) => (c.slot === "chart" ? 1 : c.block.aggregate ? 2 : 0);
    const ranked = this.withoutRepeatedCounts(this.candidates).sort((a, b) => tier(a) - tier(b) || b.priority - a.priority || a.order - b.order);
    for (const candidate of ranked) {
      if ((counts[candidate.slot] ?? 0) >= limits[candidate.slot]) this.dropped(candidate, "cap for this kind of block");
      else if (chosen.length >= LIMITS.MAX_SECTION_BLOCKS) this.dropped(candidate, "report is full");
      else if (candidate.slot === "chart" && !chosen.some((o) => o.slot === "table" && o.table?.id === candidate.table?.id)) this.dropped(candidate, "its table did not fit");
      else {
        counts[candidate.slot] = (counts[candidate.slot] ?? 0) + 1;
        chosen.push(candidate);
      }
    }
    return chosen.sort((a, b) => a.order - b.order);
  }

  // Worked-out stat cards fill in when the output brings few numbers of its
  // own, and never say a count twice.
  private withoutRepeatedCounts(candidates: Candidate[]): Candidate[] {
    const given = candidates.filter((c) => c.slot === "stat" && !c.block.aggregate);
    if (given.length >= ENOUGH_GIVEN_STATS) return candidates.filter((c) => !(c.block.aggregate && c.slot === "stat"));
    const counts = given.filter((c) => COUNT_KEY.test(String(c.path[c.path.length - 1] ?? "")));
    const rowCounts = candidates.filter((c) => c.rule === "stat.row_count");
    const first = rowCounts.reduce<Candidate | null>((best, c) => (best === null || c.priority > best.priority || (c.priority === best.priority && c.order < best.order) ? c : best), null);
    return candidates.filter((c) => {
      if (!(c.slot === "stat" && c.block.aggregate)) return true;
      const blockPath = c.block.path as Path;
      if (given.some((o) => same(o.path[o.path.length - 1], blockPath[blockPath.length - 1]))) return false;
      return !(c.rule === "stat.row_count" && (c !== first || counts.some((o) => same(o.path.slice(0, -1), c.path.slice(0, -1)))));
    });
  }

  private dropped(candidate: Candidate, why: string) {
    this.overflowed = true;
    this.decide("cap.dropped", candidate.path, candidate.block.type, why);
  }
}

// ---- helpers with no state ----

// A number of seconds or milliseconds since 1970 is a moment in time.
function timeOrText(hint: string | null): string {
  return hint === "unix_seconds" || hint === "unix_ms" ? "datetime" : "text";
}

function numberFormat(hint: string | null, key: string): string {
  return hint === "ratio" && RATIO_KEY.test(key) ? "percent" : "number";
}

// The built-in word list, plus any value already seen that is on it.
function tonesFor(field: ShapeNode): Record<string, string> {
  const seen = (field.values ?? []).map((value) => strip(String(value).toLowerCase())).filter((value) => value in TONE_WORDS);
  const words = [...new Set([...seen, ...CORE_TONES])].slice(0, LIMITS.MAX_BADGE_TONES);
  return Object.fromEntries(words.map((word) => [word, TONE_WORDS[word]]));
}

// A web address under a name that says it is a picture is drawn as one.
function stringFormat(kind: string | null, key: string | null = null): string {
  if (kind === "url" && IMAGE_KEY.test(key ?? "")) return "image";
  return ({ url: "url", date: "date", datetime: "datetime" } as Record<string, string>)[kind ?? ""] ?? "text";
}

function tableRule(node: ShapeNode, rows: ShapeNode, map: boolean): string {
  if (map) return "table.map_of_records";
  if (node.positions) return "table.list_of_lists";
  return rows.type === "object" ? "table.list_of_records" : "table.list_of_values";
}

function column(text: string, path: Path, node: ShapeNode, key: string | null, priority: number): Column {
  let format: string;
  switch (node.type) {
    case "number": {
      const hint = hintOf(node, key);
      if (hint === "unix_seconds" || hint === "unix_ms") format = "datetime";
      else format = hint === "id" || hint === "year" || notAQuantity(key ?? "") ? "text" : numberFormat(hint, key ?? "");
      break;
    }
    case "boolean":
      format = "boolean";
      break;
    case "string":
      format = stringFormat(semantic(node), key);
      break;
    case "array":
    case "object":
      format = "json";
      break;
    default:
      format = "text";
  }
  const out: Column = { label: text, path, format, priority };
  // A status, type or category reads best as a badge.
  if (key !== null && isCategoryField(key, node)) out.badge = true;
  return out;
}

function isCategoryField(key: string, field: ShapeNode): boolean {
  const kind = semantic(field);
  const usable = [...key].length >= 1 && [...key].length <= LIMITS.MAX_PATH_SEGMENT_LENGTH;
  return usable && field.type === "string" && (kind === "enum" || kind === "short_text") && (GROUP_KEY.test(key) || STATUS_KEY.test(key)) && (field.max_length ?? 0) <= MAX_BADGE_VALUE_LENGTH;
}

// Picks which columns are shown. The choice is by priority; the order on
// screen is the order of the fields, with the name column first.
function chooseColumns(ordered: Column[], visible: number, total: number): Column[] {
  const ranked = ordered.map((c, i) => [c, i] as const).sort((a, b) => b[0].priority - a[0].priority || a[1] - b[1]).map(([c]) => c);
  // With enough plain columns, long text, lists and columns that never change
  // stay out of the cells: they are one click away in the row's details.
  const floor = ordered.filter((c) => c.priority >= PLAIN_COLUMN).length >= ENOUGH_PLAIN_COLUMNS ? PLAIN_COLUMN : 20;
  let shown = ranked.filter((c) => !((c.presence ?? 1.0) < MIN_COLUMN_PRESENCE || c.priority < floor)).slice(0, visible);
  // Ids are only worth a column when the table is narrow.
  if (shown.length > ID_COLUMN_ROOM) shown = shown.filter((c) => c.priority !== 20);
  const name = shown.find((c) => c.priority >= 100);
  const kept = [...shown, ...ordered.filter((c) => !shown.includes(c))].slice(0, total);
  const list = [...(name ? [name] : []), ...ordered.filter((c) => c !== name && kept.includes(c))];
  return list.map((c) => {
    const out = except(c, "priority", "presence");
    if (!shown.includes(c)) out.hidden = true;
    return out;
  });
}

// A name that is the same on most rows (a model, a platform) does not name the row.
function tellsRowsApart(field: ShapeNode, rows: ShapeNode): boolean {
  const values = field.values;
  return values == null || (rows.n ?? 0) < CONSTANT_COLUMN_ROWS || values.length > rows.n / 2.0;
}

// The same value on every row says nothing per row.
function isConstant(field: ShapeNode, rows: ShapeNode): boolean {
  if ((rows.n ?? 0) < CONSTANT_COLUMN_ROWS || presence(field, rows.n) < 1.0) return false;
  if (field.type === "number") return field.min === field.max;
  if (field.type === "string") return field.values?.length === 1;
  return false;
}

function chartBlock(kind: string, map: boolean, axis: SpecBlock, series: SpecBlock[]): SpecBlock {
  const block: SpecBlock = { type: "chart", kind, rows_path: null, x: axis, series };
  if (map) block.rows = "map";
  return block;
}

function similarScale(first: number, other: number): boolean {
  if (first === other) return true;
  if (first === 0 || other === 0) return false;
  const ratio = first > other ? first / other : other / first;
  return ratio <= SERIES_SCALE;
}
