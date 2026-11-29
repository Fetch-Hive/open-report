import { analyze } from "./analyzer.js";
import { compile, type Spec } from "./compiler.js";
import { lint } from "./lint.js";
import { autoFinished, type FinishedMeta } from "./finished.js";
import type { Json } from "./util.js";
import type { Report } from "../types.js";

export type LayoutStatus = "ready" | "plain" | "empty" | "not_applicable" | "too_large";
export type Layout = { status: LayoutStatus; spec: Spec | null };

/**
 * The automatic layout for an output, checked against that output: which
 * blocks fit and where each one reads its data. `ready` has a spec; `plain`
 * means the output is best shown as it is; `empty` means there is nothing in
 * it; `not_applicable` means it is only files or pictures.
 */
export function layoutFor(output: unknown): Layout {
  try {
    const analysis = analyze(output as Json);
    if (analysis.status === "too_large") return { status: "too_large", spec: null };
    if (analysis.status !== "ok" || !analysis.shape) return { status: "plain", spec: null };
    const compiled = compile(analysis.shape);
    if (compiled.status === "empty" || compiled.status === "not_applicable") return { status: compiled.status, spec: null };
    if (compiled.status !== "report" || !compiled.spec) return { status: "plain", spec: null };
    const checked = lint(compiled.spec, output as Json);
    return checked.spec ? { status: "ready", spec: checked.spec } : { status: "plain", spec: null };
  } catch {
    return { status: "plain", spec: null };
  }
}

export type FromJsonOptions = { title?: string };

/**
 * Turns any JSON (or a text answer) into an Open Report, with rules alone: no
 * AI, no network, and the same input always gives the same report. Returns
 * null when a report would say less than the raw output, such as for a time
 * series, a lone value or raw JSON nobody could read.
 */
export function fromJson(output: unknown, options: FromJsonOptions = {}): Report | null {
  const layout = layoutFor(output);
  if (layout.status !== "ready" && layout.status !== "plain") return null;
  const meta: FinishedMeta = options.title ? { name: options.title } : {};
  return autoFinished(layout.spec, output as Json, meta) as Report | null;
}

export { analyze, compile, lint, autoFinished };
export type { Spec };
