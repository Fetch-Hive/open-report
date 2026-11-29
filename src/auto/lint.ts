import { read as readOutput } from "./reader.js";
import { LIMITS, type Path, type Spec, type SpecBlock, type SpecSection } from "./compiler.js";
import { idKey, numberLike, PLAIN_DIGITS, stringKind } from "./valueTypes.js";
import { type Json, isObj, len, strip } from "./util.js";

// Checks a layout against one real output and cleans it up: a block whose
// field is missing or the wrong type goes away, and the rest stays.

const MAX_SHORT_VALUE_LENGTH = 40;
const MIN_COLUMN_FILL = 0.1;
const MIN_AXIS_FILL = 0.5;
const MIN_AXIS_DISTINCT = 0.5;
const MIN_SERIES_NUMERIC = 0.8;
const NUMERIC_FORMATS = ["number", "percent", "currency", "duration"];
const SAFE_URL = /^https?:\/\/[^ \t\r\n\f\v<>"']+$/i;

export const MISSING = Symbol("missing");
type Found = Json | typeof MISSING;

export type Finding = { reason: string; pointer: string; action: string; message: string | null };
export type LintResult = { spec: Spec | null; findings: Finding[]; before: number; after: number };

/** Reads a path from a value, or MISSING when a step does not apply. */
export function dig(value: Json, path: Path): Found {
  let current: Json = value;
  for (const step of path) {
    if (isObj(current)) {
      if (typeof step !== "string" || !Object.prototype.hasOwnProperty.call(current, step)) return MISSING;
      current = current[step];
    } else if (Array.isArray(current)) {
      if (typeof step !== "number" || step >= current.length) return MISSING;
      current = current[step];
    } else return MISSING;
  }
  return current;
}

export function blank(value: Found): boolean {
  return value === MISSING || value === null || (typeof value === "string" && strip(value) === "");
}

const isContainer = (value: Found) => typeof value === "object" && value !== null;

export function isNumeric(value: Found): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return PLAIN_DIGITS.test(strip(value)) || numberLike(value) !== null;
  return false;
}

type Row = [string | null, Json];

export function lint(spec: Spec, output: Json): LintResult {
  return new Lint(spec, output).check();
}

class Lint {
  private findings: Finding[] = [];
  private seen = new Set<string>();
  private data: Json;
  private spec: Spec;

  constructor(spec: Spec, output: Json) {
    this.spec = JSON.parse(JSON.stringify(spec));
    this.data = readOutput(output, spec.input?.parse);
  }

  check(): LintResult {
    try {
      return this.run();
    } catch (error) {
      this.add("internal_error", "#/", "fallback", String(error).slice(0, 200));
      return this.failed(0);
    }
  }

  private run(): LintResult {
    const before = this.spec.sections.reduce((sum, section) => sum + section.blocks.length, 0);
    const sections = this.cleanSections();
    const after = sections.reduce((sum, section) => sum + section.blocks.length, 0);
    if (after === 0) return this.failed(before, "report_empty", "Nothing in this report can be shown for this output.");
    if (this.trivial(sections)) return this.failed(before, "report_trivial", "The report would only repeat the Output tab.");
    return { spec: { ...this.spec, sections }, findings: this.findings, before, after };
  }

  private failed(before: number, reason?: string, message?: string): LintResult {
    if (reason) this.add(reason, "#/sections", "fallback", message ?? null);
    return { spec: null, findings: this.findings, before, after: 0 };
  }

  private add(reason: string, pointer: string, action: string, message: string | null): null {
    this.findings.push({ reason, pointer, action, message });
    return null;
  }

  private cleanSections(): SpecSection[] {
    const out: SpecSection[] = [];
    this.spec.sections.forEach((section, s) => {
      const blocks: SpecBlock[] = [];
      section.blocks.forEach((block, b) => {
        const pointer = `#/sections/${s}/blocks/${b}`;
        const cleaned = this.clean(block, pointer);
        const kept = cleaned && this.unique(cleaned, pointer);
        if (kept) blocks.push(kept);
      });
      if (blocks.length > 0) out.push({ ...section, blocks });
    });
    return out;
  }

  private clean(block: SpecBlock, pointer: string): SpecBlock | null {
    switch (block.type) {
      case "stat":
        return this.cleanStat(block, pointer);
      case "badge":
        return this.cleanBadge(block, pointer);
      case "text":
        return this.cleanText(block, pointer);
      case "key_value":
        return this.cleanKeyValue(block, pointer);
      case "table":
        return this.cleanTable(block, pointer);
      case "chart":
        return this.cleanChart(block, pointer);
      default:
        throw new Error(`unknown block ${block.type}`);
    }
  }

  // One key-value list, or one text block over text that is really JSON: no better than the raw output.
  private trivial(sections: SpecSection[]): boolean {
    const blocks = sections.flatMap((section) => section.blocks);
    if (blocks.length !== 1) return false;
    const block = blocks[0];
    if (block.type === "key_value") return true;
    return block.type === "text" && block.path.length === 0 && typeof this.data === "string" && /^[{[]/.test(this.data.replace(/^[ \t\r\n\f\v\0]+/, ""));
  }

  private unique(block: SpecBlock, pointer: string): SpecBlock | null {
    let signature: unknown[] = [block.type, block.kind, block.rows, block.path ?? block.rows_path ?? block.items.map((item: SpecBlock) => item.path)];
    if (block.type === "stat" && block.aggregate) signature = [...signature, block.rows_path, block.aggregate];
    if (block.type === "chart" && (block.aggregate || block.top)) signature = [...signature, block.aggregate, block.top, block.x?.path];
    const key = JSON.stringify(signature.map((v) => (v === undefined ? null : v)));
    if (this.seen.has(key)) return this.add("duplicate_block", pointer, "drop_block", "Another block already shows this.");
    this.seen.add(key);
    return block;
  }

  private read(path: Path): Found {
    return dig(this.data, path);
  }

  // ---- single values ----

  private cleanStat(block: SpecBlock, pointer: string): SpecBlock | null {
    if (block.aggregate) return this.cleanAggregateStat(block, pointer);
    const value = this.read(block.path);
    if (blank(value)) return this.add("path_missing", pointer, "drop_block", "There is no value here in this output.");
    if (isContainer(value) || (typeof value === "string" && len(value) > MAX_SHORT_VALUE_LENGTH))
      return this.add("stat_not_scalar", pointer, "drop_block", "A stat card needs one number or short value.");
    if (looksLikeId(value, block.path)) return this.add("stat_looks_like_id", pointer, "drop_block", "This looks like an id, not a figure.");
    return this.asTextWhenNotNumeric(block, value, pointer);
  }

  private cleanAggregateStat(block: SpecBlock, pointer: string): SpecBlock | null {
    const rows = this.rowsFor(block, pointer);
    if (rows === null) return null;
    if (rows.length === 0) return this.add("path_missing", pointer, "drop_block", "The list is empty in this output.");
    if (block.aggregate === "count") return block;
    if (rows.some(([key, row]) => isNumeric(cell(block, key, row)))) return block;
    return this.add("type_mismatch", pointer, "drop_block", "No row has a number here.");
  }

  private asTextWhenNotNumeric(field: SpecBlock, value: Found, pointer: string): SpecBlock {
    if (!(NUMERIC_FORMATS.includes(field.format) && !isNumeric(value))) return field;
    this.add("type_mismatch", pointer, "show_as_text", `The value is not a number, so it is shown as text instead of as ${field.format}.`);
    const { currency_code: _drop, ...rest } = field;
    return { ...rest, format: "text" };
  }

  private cleanBadge(block: SpecBlock, pointer: string): SpecBlock | null {
    const value = this.read(block.path);
    if (blank(value)) return this.add("path_missing", pointer, "drop_block", "There is no value here in this output.");
    if (isContainer(value) || (typeof value === "string" && len(value) > MAX_SHORT_VALUE_LENGTH))
      return this.add("type_mismatch", pointer, "drop_block", "A badge needs one short value.");
    return block;
  }

  private cleanText(block: SpecBlock, pointer: string): SpecBlock | null {
    const value = this.read(block.path);
    if (blank(value)) return this.add("path_missing", pointer, "drop_block", "There is no text here in this output.");
    if (isContainer(value)) return this.add("type_mismatch", pointer, "drop_block", "A text block needs text, not a list or an object.");
    return block;
  }

  private cleanKeyValue(block: SpecBlock, pointer: string): SpecBlock | null {
    const items = (block.items as SpecBlock[]).map((item, index) => this.cleanItem(item, `${pointer}/items/${index}`)).filter((item): item is SpecBlock => item !== null);
    if (items.length === 0) return this.add("path_missing", pointer, "drop_block", "None of these fields are in this output.");
    return { ...block, items };
  }

  private cleanItem(item: SpecBlock, pointer: string): SpecBlock | null {
    const value = this.read(item.path);
    const empty = Array.isArray(value) ? value.length === 0 : isObj(value) && Object.keys(value).length === 0;
    if (blank(value) || empty) return this.add("path_missing", pointer, "drop_item", "There is no value here in this output.");
    if (item.format === "json") return item;
    if (isContainer(value)) return this.add("type_mismatch", pointer, "drop_item", "This is a list or an object, not a single value.");
    return this.safeLink(this.asTextWhenNotNumeric(item, value, pointer), [value], pointer);
  }

  // A link or a picture that is not http or https is shown as plain text.
  private safeLink(field: SpecBlock, values: Found[], pointer: string): SpecBlock {
    if (field.format !== "url" && field.format !== "image") return field;
    if (values.every((value) => blank(value) || (typeof value === "string" && SAFE_URL.test(strip(value))))) return field;
    this.add("unsafe_url", pointer, "show_as_text", "Not an http or https link, so it is shown as text.");
    return { ...field, format: "text" };
  }

  // ---- rows ----

  private rowsFor(block: SpecBlock, pointer: string): Row[] | null {
    const value = this.read(block.rows_path);
    if (value === MISSING || value === null) return this.add("path_missing", pointer, "drop_block", "There is no list here in this output.");
    if (block.rows === "map") {
      if (!isObj(value)) return this.add("type_mismatch", pointer, "drop_block", "Expected an object whose keys are rows.");
      return Object.entries(value);
    }
    if (!Array.isArray(value)) return this.add("type_mismatch", pointer, "drop_block", "Expected a list of rows.");
    return value.map((row) => [null, row]);
  }

  private cleanTable(block: SpecBlock, pointer: string): SpecBlock | null {
    const rows = this.rowsFor(block, pointer);
    if (rows === null) return null;
    if (rows.length === 0) return block; // an empty list is a fair result
    const columns = (block.columns as SpecBlock[]).map((column, index) => this.cleanColumn(column, rows, `${pointer}/columns/${index}`));
    if (columns.every((column) => column.hidden)) return this.add("table_no_columns", pointer, "drop_block", "No column has any values in this output.");
    return { ...block, columns };
  }

  private cleanColumn(column: SpecBlock, rows: Row[], pointer: string): SpecBlock {
    if (column.hidden) return column;
    const values = rows.map(([key, row]) => cell(column, key, row));
    const filled = values.filter((value) => !blank(value)).length;
    if (filled < Math.max(rows.length * MIN_COLUMN_FILL, 1)) {
      this.add("column_mostly_empty", pointer, "hide_column", `Only ${filled} of ${rows.length} rows have a value here.`);
      return { ...column, hidden: true };
    }
    return this.safeLink(column, values, pointer);
  }

  private cleanChart(block: SpecBlock, pointer: string): SpecBlock | null {
    const rows = this.rowsFor(block, pointer);
    if (rows === null) return null;
    if (block.aggregate) return this.cleanGroupedChart(block, rows, pointer);
    if (rows.length < LIMITS.MIN_CHART_POINTS)
      return this.add("chart_too_few_points", pointer, "drop_block", `A chart needs at least ${LIMITS.MIN_CHART_POINTS} rows; this output has ${rows.length}.`);
    if (rows.length > LIMITS.MAX_CHART_POINTS && !block.top)
      return this.add("chart_too_many_points", pointer, "drop_block", `A chart shows at most ${LIMITS.MAX_CHART_POINTS} rows; this output has ${rows.length}.`);
    if (!this.goodAxis(block.x, rows, pointer)) return null;
    const series = this.cleanSeries(block.series, rows, pointer);
    return series && { ...block, series };
  }

  // A chart that counts the rows in each group needs two groups or more, and groups that hold more than one row.
  private cleanGroupedChart(block: SpecBlock, rows: Row[], pointer: string): SpecBlock | null {
    const values = rows.map(([key, row]) => axisValue(block.x, key, row)).filter((value) => !blank(value) && !isContainer(value));
    const groups = new Set(values.map(rubyString)).size;
    const axis = String(block.x?.label ?? "").toLowerCase();
    if (groups < 2) return this.add("chart_too_few_points", pointer, "drop_block", `Chart left out: every row has the same ${axis}, so there is nothing to compare.`);
    if (groups === values.length) return this.add("chart_bad_axis", pointer, "drop_block", `Chart left out: every row has a different ${axis}, so counting them says nothing.`);
    if (groups > LIMITS.MAX_CHART_POINTS && !block.top)
      return this.add("chart_too_many_points", pointer, "drop_block", `A chart shows at most ${LIMITS.MAX_CHART_POINTS} groups; this output has ${groups}.`);
    if (block.aggregate === "count") return block;
    if (rows.filter(([key, row]) => isNumeric(cell(block.series[0], key, row))).length >= rows.length * MIN_SERIES_NUMERIC) return block;
    return this.add("chart_not_numeric", pointer, "drop_block", seriesMessage("chart_not_numeric"));
  }

  private goodAxis(axis: SpecBlock, rows: Row[], pointer: string): boolean {
    const values = rows.map(([key, row]) => axisValue(axis, key, row)).filter((value) => !blank(value) && !isContainer(value));
    const distinct = new Set(values.map(rubyString)).size;
    if (values.length >= rows.length * MIN_AXIS_FILL && distinct >= values.length * MIN_AXIS_DISTINCT) return true;
    this.add("chart_bad_axis", pointer, "drop_block", "The x axis is mostly missing or mostly the same value.");
    return false;
  }

  private cleanSeries(series: SpecBlock[], rows: Row[], pointer: string): SpecBlock[] | null {
    const problems = series.map((entry) => seriesProblem(entry, rows));
    if (problems.every((problem) => problem !== null)) {
      for (const reason of new Set(problems)) this.add(reason!, pointer, "drop_block", seriesMessage(reason!));
      return null;
    }
    return series.filter((entry, index) => {
      const problem = problems[index];
      if (problem) this.add(problem, `${pointer}/series/${index}`, "drop_series", seriesMessage(problem));
      return !problem;
    });
  }
}

function looksLikeId(value: Found, path: Path): boolean {
  const key = [...path].reverse().find((step) => typeof step === "string") as string | undefined;
  if (typeof value === "number" && Number.isInteger(value) && idKey(key)) return true;
  return typeof value === "string" && stringKind(value) === "id";
}

function cell(field: SpecBlock, key: string | null, row: Json): Found {
  return field.key ? key : dig(row, field.path);
}

// The x value of a row. A year and a month in two fields are one value.
function axisValue(axis: SpecBlock, key: string | null, row: Json): Found {
  const value = cell(axis, key, row);
  if (!axis.month_path) return value;
  const month = dig(row, axis.month_path);
  return blank(value) || blank(month) ? null : `${rubyString(value)}-${rubyString(month)}`;
}

function seriesProblem(entry: SpecBlock, rows: Row[]): string | null {
  const values = rows.map(([key, row]) => cell(entry, key, row));
  const numbers = values.filter(isNumeric);
  if (numbers.length < rows.length * MIN_SERIES_NUMERIC) return "chart_not_numeric";
  return new Set(numbers.map((value) => (typeof value === "string" ? `s:${strip(value)}` : `n:${String(value)}`))).size === 1 ? "chart_flat" : null;
}

function seriesMessage(reason: string): string {
  return reason === "chart_flat" ? "Every value is the same, so there is nothing to see." : "Most rows have no number here.";
}

/** A value as Ruby's to_s would write it, close enough to tell values apart. */
export function rubyString(value: Found): string {
  if (value === MISSING || value === null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}
