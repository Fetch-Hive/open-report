/**
 * A report (version 2): one answer with every value already filled in.
 * It says what each thing means and never how it looks, so any UI kit can draw it.
 * The same rules as a JSON Schema: schema.json.
 */

export type ReportTone = "good" | "warn" | "bad" | "plain";

export type ReportKind = "written_piece" | "shortlist" | "check" | "numbers" | "record" | "receipt";

/** Which blocks lead the card: ranking a highlight, check a score or tally, numbers the stats, document the doc, record the fields. */
export type ReportLayout = "ranking" | "check" | "numbers" | "document" | "record";

/** One big number out of a maximum, such as "70 / 100". */
export type ScoreBlock = { type: "score"; label: string; value: number; max?: number };
/** The one thing to see first, such as the top pick of a shortlist: its name, its main number and up to four facts. */
export type HighlightBlock = { type: "highlight"; label?: string; title: string; value?: string; sub?: string; tone?: ReportTone; facts?: { label: string; value: string }[] };
/** Up to three headline numbers. `change` is a short text such as "-18%". */
export type StatsBlock = { type: "stats"; items: { label: string; value: string; change?: string; tone?: ReportTone }[] };
/** Counts by tone, such as 16 passed, 7 warnings, 2 failed. */
export type TallyBlock = { type: "tally"; title?: string; items: { label: string; value: number; tone: ReportTone }[] };
/** One share of a whole, such as 1,026 of 1,124. */
export type MeterBlock = { type: "meter"; label: string; value: number; of: number; text?: string };
/** A short ranked list of numbers, biggest first, such as mentions by engine. `text` is the number as it should read. */
export type BarsBlock = { type: "bars"; title?: string; items: { label: string; value: number; text?: string }[] };
export type TableCell = string | { text: string; sub?: string; tone?: ReportTone };
export type TableBlock = { type: "table"; title?: string; columns: string[]; rows: TableCell[][] };
export type ListBlock = { type: "list"; title?: string; tone?: ReportTone; items: string[] };
/** A written piece in short headed sections. `sources` are numbers into the report's `sources` list, counted from 1. */
export type DocBlock = { type: "doc"; title?: string; sections: { heading?: string; text: string; sources?: number[] }[] };
export type FieldsBlock = { type: "fields"; title?: string; items: { label: string; value: string }[] };
/** What was not found or is still needed. */
export type NoteBlock = { type: "note"; label: string; text: string; tone?: ReportTone };
/** Something the run did in another app. */
export type ActionBlock = { type: "action"; title: string; detail?: string; link?: { label: string; url: string } };
export type GroupBlock = { type: "group"; blocks: Block[] };

/**
 * `id` names a block on the card. A folded block with `replaces` set to that id is the same block in full:
 * when the fold is opened it is drawn in place of the short one, so nothing is shown twice.
 */
export type Block = (
  | ScoreBlock
  | HighlightBlock
  | StatsBlock
  | TallyBlock
  | MeterBlock
  | BarsBlock
  | TableBlock
  | ListBlock
  | DocBlock
  | FieldsBlock
  | NoteBlock
  | ActionBlock
  | GroupBlock
) & { id?: string; replaces?: string };

export type ReportSource = { title?: string; url: string };

export type Report = {
  version: 2;
  kind?: ReportKind;
  /** Optional. Puts the blocks that lead this kind of card first. Left out, the card keeps its order. */
  layout?: ReportLayout;
  title: string;
  /** The answer in one sentence. Always shown first. */
  summary: string;
  blocks: Block[];
  /** Folded behind one line. */
  more?: { label: string; blocks: Block[] };
  /** The places the report quotes, numbered from 1 in this order. A doc section points at them by number. */
  sources?: ReportSource[];
  source?: { name?: string; type?: "workflow" | "agent"; cost?: string; ran_at?: string };
};
