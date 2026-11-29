import schemaJson from "./schema.json" with { type: "json" };
import type { Report } from "./types.js";

/** One thing wrong with a report: where (a path such as "blocks[2].rows[0]") and what. */
export type ReportProblem = { path: string; message: string };

type Schema = {
  $ref?: string;
  type?: string;
  enum?: unknown[];
  required?: string[];
  properties?: Record<string, Schema>;
  additionalProperties?: boolean;
  items?: Schema;
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  pattern?: string;
  oneOf?: Schema[];
  definitions?: Record<string, Schema>;
};

const root = schemaJson as unknown as Schema;

function resolve(s: Schema): Schema {
  if (!s.$ref) return s;
  const name = s.$ref.replace("#/definitions/", "");
  const found = root.definitions?.[name];
  if (!found) throw new Error(`schema.json has no definition ${name}`);
  return resolve(found);
}

function typeOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}
function fits(type: string, value: unknown): boolean {
  const actual = typeOf(value);
  return actual === type || (type === "number" && actual === "integer");
}
function at(path: string, key: string | number): string {
  return typeof key === "number" ? `${path}[${key}]` : path ? `${path}.${key}` : key;
}
function said(value: unknown): string {
  return typeof value === "string" ? JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}...` : value) : JSON.stringify(value);
}

function check(raw: Schema, value: unknown, path: string, out: ReportProblem[]): void {
  const s = resolve(raw);
  if (s.oneOf) {
    const branches = s.oneOf.map(resolve);
    const known = branches.flatMap((b) => b.properties?.type?.enum ?? []);
    if (known.length === branches.length) {
      // A block: pick the branch by its "type", so the message speaks about that block and not about all twelve.
      const type = value && typeof value === "object" ? (value as { type?: unknown }).type : undefined;
      const branch = branches.find((b) => b.properties?.type?.enum?.includes(type));
      if (branch) return check(branch, value, path, out);
      out.push({ path: at(path, "type"), message: `unknown block type ${said(type)}; one of ${known.join(", ")}` });
      return;
    }
    // Anything else (a table cell is a text or {text, sub, tone}): exactly one branch must fit.
    const tries = branches.map((b) => {
      const found: ReportProblem[] = [];
      check(b, value, path, found);
      return found;
    });
    const fitting = tries.filter((found) => found.length === 0).length;
    if (fitting === 1) return;
    if (fitting > 1) {
      out.push({ path, message: "fits more than one shape" });
      return;
    }
    // Report the problems of the branch of the same type as the value, or of the closest one.
    const sameType = branches.findIndex((b) => !b.type || fits(b.type, value));
    out.push(...(sameType >= 0 ? tries[sameType] : tries.reduce((a, b) => (b.length < a.length ? b : a))));
    return;
  }
  if (s.enum && !s.enum.includes(value)) {
    out.push({ path, message: `must be one of ${s.enum.map(said).join(", ")}, not ${said(value)}` });
    return;
  }
  if (s.type && !fits(s.type, value)) {
    out.push({ path, message: `must be ${s.type === "array" || s.type === "object" || s.type === "integer" ? "an" : "a"} ${s.type}, not ${typeOf(value)}` });
    return;
  }
  if (typeof value === "string" && s.pattern && !new RegExp(s.pattern).test(value)) {
    out.push({ path, message: s.pattern === "\\S" ? "must not be empty" : `${said(value)} does not match ${s.pattern}` });
  }
  if (typeof value === "number" && s.minimum !== undefined && value < s.minimum) out.push({ path, message: `must be at least ${s.minimum}` });
  if (Array.isArray(value)) {
    if (s.minItems !== undefined && value.length < s.minItems) out.push({ path, message: `needs at least ${s.minItems} item${s.minItems === 1 ? "" : "s"}` });
    if (s.maxItems !== undefined && value.length > s.maxItems) out.push({ path, message: `takes at most ${s.maxItems} items` });
    if (s.items) value.forEach((item, i) => check(s.items as Schema, item, at(path, i), out));
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    for (const key of s.required ?? []) if (!(key in obj)) out.push({ path: at(path, key), message: "is missing" });
    for (const [key, item] of Object.entries(obj)) {
      const sub = s.properties?.[key];
      if (sub) check(sub, item, at(path, key), out);
      else if (s.additionalProperties === false) out.push({ path: at(path, key), message: "is not part of the report language" });
    }
  }
}

/**
 * Checks a value against the report language (schema.json). Returns every problem found, or an empty list.
 * Same rules as the JSON Schema, with messages written for people.
 */
export function validate(value: unknown): ReportProblem[] {
  const out: ReportProblem[] = [];
  check(root, value, "", out);
  return out;
}

/** True when `validate` finds nothing wrong. */
export function isReport(value: unknown): value is Report {
  return validate(value).length === 0;
}
