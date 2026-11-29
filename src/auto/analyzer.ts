import { detect } from "./reader.js";
import { MAX_POSITIONS, MAX_VALUE_LENGTH, type Shape, type ShapeNode, merge } from "./shape.js";
import { type Json, type Obj, bytesize, compact, isObj, len, strip } from "./util.js";
import { stringKind } from "./valueTypes.js";

const MAX_ITEMS = 200;
const MAX_DEPTH = 6;
const MAX_PLACES = 60_000;
const MAX_BYTES = 5 * 1024 * 1024;
const WRAPPER_KEYS = ["output", "result", "results", "data", "response"];
const DOMAIN_KEY = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
const MAP_MIN_KEYS = 3;
const MAP_MIN_ALIKE = 0.6;

export type Analysis = { status: "ok" | "too_large" | "unanalyzable"; shape?: Shape; error?: string };

/** Turns one output into its shape. Never throws; a problem comes back as a status. */
export function analyze(output: Json): Analysis {
  try {
    const size = typeof output === "string" ? bytesize(output) : bytesize(JSON.stringify(output) ?? "");
    if (size > MAX_BYTES) return { status: "too_large" };
  } catch {
    // not serialisable: let analysis try
  }
  try {
    return new Analyzer().run(output);
  } catch (e) {
    return { status: "unanalyzable", error: String(e).slice(0, 300) };
  }
}

function base(type: ShapeNode["type"]): ShapeNode {
  return { type, n: 1, present: 1 };
}

class Analyzer {
  places = 0;
  truncated = false;

  run(output: Json): Analysis {
    const reading = detect(output);
    const root = this.node(reading.value, 0);
    const shape: Shape = { shape_version: 1, parse: reading.parse, truncated: this.truncated, root };
    const wrapper = wrapperPath(root);
    if (wrapper) shape.wrapper_path = wrapper;
    return { status: "ok", shape };
  }

  node(value: Json | undefined, depth: number): ShapeNode {
    this.places += 1;
    if (value === null || value === undefined) return { type: "null", n: 1, present: 0 };
    if (typeof value === "string") {
      const short = len(value) <= MAX_VALUE_LENGTH && strip(value) !== "";
      return { ...base("string"), kinds: { [stringKind(value)]: 1 }, max_length: len(value), values: short ? [value] : null };
    }
    if (typeof value === "boolean") return base("boolean");
    if (typeof value === "number") {
      if (!Number.isFinite(value)) return { ...base("mixed"), types: ["number"] };
      return { ...base("number"), integer: Number.isInteger(value), min: value, max: value };
    }
    if (Array.isArray(value)) return this.array(value, depth);
    return this.object(value, depth);
  }

  cut(depth: number): boolean {
    if (depth < MAX_DEPTH && this.places < MAX_PLACES) return false;
    this.truncated = true;
    return true;
  }

  object(hash: Obj, depth: number): ShapeNode {
    const entries = Object.entries(hash);
    const kind = typeof hash.file_url === "string" ? "asset" : undefined;
    if (entries.length > 0 && this.cut(depth)) return { ...base("object"), kind: kind ?? "record", cut: true };
    if (kind === undefined && isMap(hash)) {
      if (entries.length > MAX_ITEMS) this.truncated = true;
      const merged = entries.slice(0, MAX_ITEMS).reduce<ShapeNode | null>((memo, [, v]) => merge(memo, this.node(v, depth + 1)), null);
      return { ...base("object"), kind: "map", entries: merged, max_keys: entries.length };
    }
    if (entries.length > MAX_ITEMS) this.truncated = true;
    const fields: Record<string, ShapeNode> = {};
    for (const [key, v] of entries.slice(0, MAX_ITEMS)) fields[key] = this.node(v, depth + 1);
    return { ...base("object"), kind: kind ?? "record", fields };
  }

  array(array: Json[], depth: number): ShapeNode {
    const node: ShapeNode = { ...base("array"), max_length: array.length };
    if (array.length > 0 && this.cut(depth)) return { ...node, cut: true };
    if (array.length > MAX_ITEMS) this.truncated = true;
    const rows = array.slice(0, MAX_ITEMS);
    const kinds: Record<string, number> = {};
    let items: ShapeNode | null = null;
    for (const row of rows) {
      if (this.places >= MAX_PLACES) {
        this.truncated = true;
        break;
      }
      if (row !== null) {
        const k = isObj(row) ? "records" : Array.isArray(row) ? "arrays" : "scalars";
        kinds[k] = (kinds[k] ?? 0) + 1;
      }
      items = merge(items, this.node(row, depth + 1));
    }
    node.items = items;
    node.item_kinds = kinds;
    const kindNames = Object.keys(kinds);
    if (kindNames.length === 1 && kindNames[0] === "arrays") node.positions = this.positions(rows as Json[][], depth);
    return compact(node);
  }

  positions(rows: Json[][], depth: number): (ShapeNode | null)[] {
    const width = Math.min(Math.max(0, ...rows.map((r) => (Array.isArray(r) ? r.length : 0))), MAX_POSITIONS);
    return Array.from({ length: width }, (_, index) =>
      rows.reduce<ShapeNode | null>((memo, row) => (Array.isArray(row) && index < row.length ? merge(memo, this.node(row[index], depth + 2)) : memo), null),
    );
  }
}

function isMap(hash: Obj): boolean {
  const values = Object.values(hash);
  const keys = Object.keys(hash);
  const dataKeys = keys.every(dataKey);
  if (values.every((v) => isObj(v) && Object.keys(v).length > 0 && typeof v.file_url !== "string")) {
    if (!alike(values as Obj[])) return false;
    return keys.length >= MAP_MIN_KEYS || (dataKeys && keys.length >= 2);
  }
  return dataKeys && keys.length >= MAP_MIN_KEYS && sameScalarClass(values);
}

function alike(hashes: Obj[]): boolean {
  const all = new Set(hashes.flatMap((h) => Object.keys(h)));
  const average = hashes.reduce((sum, h) => sum + Object.keys(h).length, 0) / hashes.length;
  return average / all.size >= MAP_MIN_ALIKE;
}

function sameScalarClass(values: Json[]): boolean {
  const classes: string[] = [];
  for (const v of values) {
    if (v === null) continue;
    if (typeof v === "string") classes.push("string");
    else if (typeof v === "number") classes.push("number");
    else if (typeof v === "boolean") classes.push("boolean");
    else return false;
  }
  return classes.length > 0 && new Set(classes).size === 1;
}

function dataKey(key: string): boolean {
  return DOMAIN_KEY.test(key) || /^\d+$/.test(key) || ["date", "datetime", "url", "email", "id"].includes(stringKind(key));
}

function wrapperPath(root: ShapeNode): string[] | null {
  const path: string[] = [];
  let node = root;
  for (let i = 0; i < 2; i++) {
    if (!(node.type === "object" && node.kind === "record" && Object.keys(node.fields ?? {}).length === 1)) break;
    const [key, child] = Object.entries(node.fields ?? {})[0];
    if (!WRAPPER_KEYS.includes(key.toLowerCase()) || !["object", "array"].includes(child.type)) break;
    path.push(key);
    node = child;
  }
  return path.length ? path : null;
}
