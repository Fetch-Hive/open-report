import { LONG_TEXT_LENGTH } from "./valueTypes.js";
import { compact, union, uniq } from "./util.js";

/**
 * The shape of an output: a small tree that says what is where and what type
 * it is, with no data beyond a few short repeated values. The compiler reads
 * this instead of the raw output. A node always has `type`, `n` (times seen)
 * and `present` (times seen and not null), plus fields by type:
 *
 *   string  kinds, max_length, values (distinct short values, or null)
 *   number  integer, min, max
 *   object  kind: record | map | asset; record/asset: fields; map: entries, max_keys
 *   array   max_length, items, item_kinds, positions (lists of lists)
 *   mixed   types
 *
 * A container cut off by a limit has cut: true and no children.
 */
export type ShapeNode = {
  type: "null" | "string" | "number" | "boolean" | "object" | "array" | "mixed";
  n: number;
  present: number;
  kinds?: Record<string, number>;
  max_length?: number;
  values?: string[] | null;
  integer?: boolean;
  min?: number;
  max?: number;
  kind?: "record" | "map" | "asset";
  fields?: Record<string, ShapeNode>;
  entries?: ShapeNode | null;
  max_keys?: number;
  items?: ShapeNode | null;
  item_kinds?: Record<string, number>;
  positions?: (ShapeNode | null)[];
  types?: string[];
  cut?: boolean;
};

export type Shape = { shape_version: 1; parse: string; truncated: boolean; root: ShapeNode; wrapper_path?: string[] };

export const MAX_VALUES = 12;
export const MAX_VALUE_LENGTH = 40;
export const MAX_POSITIONS = 24;

function addCounts(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = (out[k] ?? 0) + v;
  return out;
}

/** Combines two observations of the same place. Never changes its arguments. */
export function merge(first: ShapeNode | null | undefined, second: ShapeNode | null | undefined): ShapeNode | null {
  if (first == null) return second ?? null;
  if (second == null) return first;
  const base = { n: first.n + second.n, present: first.present + second.present };
  if (first.type === "null") return { ...second, ...base };
  if (second.type === "null") return { ...first, ...base };
  if (first.type !== second.type || first.type === "mixed") {
    const types = [first, second].flatMap((node) => (node.type === "mixed" ? (node.types ?? []) : [node.type]));
    return { ...base, type: "mixed", types: uniq(types).sort() } as ShapeNode;
  }
  switch (first.type) {
    case "string": {
      let values = first.values && second.values ? union(first.values, second.values) : null;
      if (values && values.length > MAX_VALUES) values = null;
      return { ...base, type: "string", kinds: addCounts(first.kinds ?? {}, second.kinds ?? {}), max_length: Math.max(first.max_length ?? 0, second.max_length ?? 0), values };
    }
    case "number":
      return { ...base, type: "number", integer: !!(first.integer && second.integer), min: Math.min(first.min as number, second.min as number), max: Math.max(first.max as number, second.max as number) };
    case "boolean":
      return { ...base, type: "boolean" };
    case "object":
      return { ...base, ...mergeObject(first, second) } as ShapeNode;
    case "array":
      return { ...base, ...mergeArray(first, second) } as ShapeNode;
    default:
      return { ...base, type: first.type } as ShapeNode;
  }
}

function mergeObject(first: ShapeNode, second: ShapeNode): Partial<ShapeNode> {
  if (first.cut || second.cut) return { type: "object", kind: first.kind, cut: true };
  if (first.kind === "map" || second.kind === "map") {
    const a = asMap(first);
    const b = asMap(second);
    return { type: "object", kind: "map", entries: merge(a.entries, b.entries), max_keys: Math.max(a.max_keys ?? 0, b.max_keys ?? 0) };
  }
  const fields: Record<string, ShapeNode> = { ...(first.fields ?? {}) };
  for (const [key, node] of Object.entries(second.fields ?? {})) fields[key] = key in fields ? (merge(fields[key], node) as ShapeNode) : node;
  return { type: "object", kind: first.kind === "asset" && second.kind === "asset" ? "asset" : "record", fields };
}

/** Reads a record as a map: its fields become the entries. */
export function asMap(node: ShapeNode): ShapeNode {
  if (node.kind === "map") return node;
  const fields = Object.values(node.fields ?? {});
  const { fields: _drop, ...rest } = node;
  return { ...rest, kind: "map", entries: fields.reduce<ShapeNode | null>((memo, field) => merge(memo, field), null), max_keys: fields.length };
}

function mergeArray(first: ShapeNode, second: ShapeNode): Partial<ShapeNode> {
  const maxLength = Math.max(first.max_length ?? 0, second.max_length ?? 0);
  if (first.cut || second.cut) return { type: "array", cut: true, max_length: maxLength };
  let positions: (ShapeNode | null)[] | undefined;
  if (first.positions || second.positions) {
    const a = first.positions ?? [];
    const b = second.positions ?? [];
    positions = Array.from({ length: Math.max(a.length, b.length) }, (_, i) => merge(a[i], b[i]));
  }
  return compact({ type: "array", max_length: maxLength, items: merge(first.items, second.items), item_kinds: addCounts(first.item_kinds ?? {}, second.item_kinds ?? {}), positions }) as Partial<ShapeNode>;
}

// ---- reading a node ----

/** The single best description of a string field, or null for other types. */
export function semantic(node: ShapeNode): string | null {
  if (node.type !== "string") return null;
  const names = Object.keys(node.kinds ?? {}).filter((kind) => kind !== "empty");
  if (names.length === 0) return "empty";
  if (names.length === 1 && names[0] === "short_text" && isEnum(node)) return "enum";
  if (names.length === 1 && names[0] !== "digits") return names[0];
  if (names.every((n) => n === "number_like" || n === "digits") && names.includes("number_like")) return "number_like";
  if (names.includes("markdown") && names.every((n) => ["markdown", "long_text", "short_text"].includes(n))) return "markdown";
  if (names.includes("long_text") || (node.max_length ?? 0) > LONG_TEXT_LENGTH) return "long_text";
  return "short_text";
}

/** A few values repeated across many rows: a status, a category. */
export function isEnum(node: ShapeNode): boolean {
  const values = node.values;
  return !!values && values.length >= 1 && values.length <= 8 && node.present >= values.length * 2 && node.present >= 4;
}

export function presence(node: ShapeNode, parentCount: number | null | undefined): number {
  if (!parentCount || parentCount <= 0) return 0;
  return Math.round(Math.min(1, Math.max(0, node.present / parentCount)) * 1000) / 1000;
}

/** What a list holds: records, scalars, arrays, mixed or empty. */
export function itemKind(node: ShapeNode): string {
  const kinds = Object.entries(node.item_kinds ?? {}).filter(([, count]) => count > 0).map(([kind]) => kind);
  if (kinds.length === 0) return "empty";
  return kinds.length === 1 ? kinds[0] : "mixed";
}
