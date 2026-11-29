import { type ComponentType, type CSSProperties, type ReactNode, createElement, useMemo } from "react";
import { type Kit, kits } from "./kits.js";
import { type DrawOptions, type Element, type Node, drawReport } from "./tree.js";
import type { Block, Report } from "./types.js";

/** Your own component for one block type. It gets the block and the kit the card uses. */
export type BlockComponent<B extends Block = Block> = ComponentType<{ block: B; kit: Kit }>;
export type BlockComponents = { [T in Block["type"]]?: BlockComponent<Extract<Block, { type: T }>> };

export type ReportCardProps = DrawOptions & {
  report: Report;
  /** Draw some block types with your own components, such as `{ table: MyTable }`. */
  components?: BlockComponents;
};

const ATTR: Record<string, string> = { class: "className" };

function toReact(node: Node, key: number, kit: Kit, components?: BlockComponents): ReactNode {
  if (typeof node === "string") return node;
  const el = node as Element;
  const own = el.block && components?.[el.block.type];
  if (own) return createElement(own as BlockComponent, { key, block: el.block as Block, kit });
  const props: Record<string, unknown> = { key };
  for (const [name, value] of Object.entries(el.attrs)) if (value !== undefined) props[ATTR[name] ?? name] = value;
  if (el.style) props.style = el.style as CSSProperties;
  if (el.tag === "style") return createElement("style", { key, dangerouslySetInnerHTML: { __html: (el.children as string[]).join("") } });
  return createElement(el.tag, props, ...el.children.map((child, i) => toReact(child, i, kit, components)));
}

/**
 * A report as a React card. Same drawing as `renderReport`, so the HTML and React versions match.
 *
 *   <ReportCard report={report} kit="tailwind" />
 */
export function ReportCard({ report, kit, sourcesLabel, components }: ReportCardProps) {
  const k = typeof kit === "object" ? kit : kits[kit ?? "plain"];
  const tree = useMemo(() => drawReport(report, { kit: k, sourcesLabel }), [report, k, sourcesLabel]);
  return toReact(tree, 0, k, components) as ReactNode;
}
