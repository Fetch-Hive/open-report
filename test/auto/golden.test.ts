import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyze } from "../../src/auto/analyzer";
import { autoFinished } from "../../src/auto/finished";
import { fromJson, layoutFor } from "../../src/auto";
import { validate } from "../../src/validate";

// Results of the original rule engine for the same outputs. GOLDEN=path adds a private set.
type Case = { title: string; output: unknown; analysis_status: string; shape: unknown; status: string; spec: unknown; finished: unknown };
const load = (path: string | URL) => Object.entries(JSON.parse(readFileSync(path, "utf8")) as Record<string, Case>);
// Known, accepted differences. JavaScript reads 199.00 inside a JSON string as the whole number 199,
// where Ruby keeps it a decimal. Whole numbers in a plain object are made the same before the comparison.
const SKIP_SHAPE = new Set(["out_rv74_agent_reply_support_ticket_triage"]);
// JavaScript puts object keys that look like whole numbers ("0") first, so a field called "0" moves up a list.
const SKIP_LAYOUT = new Set(["out_rv61_keys_with_dots_spaces_slashes_and_symbols"]);
// Ruby writes 0.0001 rounded to two places as "0.0"; this library writes "0".
const SKIP_FINISHED = new Set(["out_rv59_numbers_at_the_extremes"]);

const cases = [...load(new URL("./golden.json", import.meta.url)), ...(process.env.GOLDEN ? load(process.env.GOLDEN) : [])];
const plain = (value: unknown) => JSON.parse(JSON.stringify(value ?? null));

// Accepted differences in finished reports, made the same on both sides before comparing:
// - Ruby writes a decimal that rounds to a whole number as "2.0"; this library writes "2". The ids
//   that pair a cut block with its whole block are worked out from that text, so they differ too.
// - Ruby's sort is not stable, so bars with the same value can come in either order.
function same(value: unknown): unknown {
  if (typeof value === "string") return /^-?[\d,]+\.0$/.test(value) ? value.slice(0, -2) : value;
  if (Array.isArray(value)) return value.map(same);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) out[key] = key === "id" || key === "replaces" ? "id" : same(entry);
    if ((out.type === "bars" || out.type === "tally") && Array.isArray(out.items)) {
      out.items = [...(out.items as { value: number; label: string }[])].sort((a, b) => b.value - a.value || String(a.label).localeCompare(String(b.label)));
    }
    return out;
  }
  return value;
}

describe("shape", () => {
  it.each(cases)("%s", (key, c) => {
    if (SKIP_SHAPE.has(key)) return;
    const result = analyze(c.output as never);
    expect(result.status).toBe(c.analysis_status);
    if (c.shape) expect(plain(result.shape)).toEqual(c.shape);
  });
});

describe("layout", () => {
  it.each(cases)("%s", (key, c) => {
    if (SKIP_SHAPE.has(key)) return;
    if (SKIP_LAYOUT.has(key)) return;
    const result = layoutFor(c.output);
    expect(result.status).toBe(c.status);
    expect(plain(result.spec)).toEqual(c.spec);
  });
});

describe("finished report", () => {
  it.each(cases)("%s", (key, c) => {
    if (SKIP_SHAPE.has(key)) return;
    if (SKIP_FINISHED.has(key)) return;
    expect(same(plain(autoFinished(c.spec as never, c.output as never, { name: c.title })))).toEqual(same(c.finished));
  });
});

describe("fromJson", () => {
  it.each(cases)("%s", (key, c) => {
    if (SKIP_SHAPE.has(key) || SKIP_LAYOUT.has(key) || SKIP_FINISHED.has(key)) return;
    const report = fromJson(c.output, { title: c.title });
    expect(same(plain(report))).toEqual(same(c.finished));
    // Every report it makes passes the library's own checker.
    if (report) expect(validate(report)).toEqual([]);
  });
});
