import { type Kit, type KitName, kits } from "./kits.js";
import type { Block, Report, ReportSource, ReportTone, TableBlock } from "./types.js";

/**
 * One drawing of a report as a small tree of elements. The HTML renderer and the React renderer both
 * draw this same tree, so a card looks the same whichever one a page uses.
 */
export type Node = string | Element;
export type Element = {
  tag: string;
  attrs: Record<string, string | undefined>;
  /** Inline style, as CSS property names in camelCase. */
  style?: Record<string, string>;
  children: Node[];
  /** Set on the element that holds one block, so a React page can swap in its own component. */
  block?: Block;
};

export const BLOCK_TYPES = ["score", "highlight", "stats", "tally", "meter", "bars", "table", "list", "doc", "fields", "note", "action", "group"] as const;

export type DrawOptions = {
  /** A kit name or your own class map. Default "plain". */
  kit?: KitName | Kit;
  /** The word above the source list. Default "Sources". */
  sourcesLabel?: string;
};

function el(tag: string, attrs: Element["attrs"], children: Node[] = [], style?: Element["style"]): Element {
  return { tag, attrs, children, style };
}
function cls(...names: (string | undefined | false)[]): string | undefined {
  const joined = names.filter(Boolean).join(" ").trim();
  return joined || undefined;
}

/** True for a block type this version can draw. A newer report's unknown block is skipped. */
export function isKnownBlock(block: unknown): block is Block {
  return !!block && typeof block === "object" && (BLOCK_TYPES as readonly string[]).includes((block as { type?: string }).type ?? "");
}

export function toneOf(value: unknown): ReportTone {
  return value === "good" || value === "warn" || value === "bad" ? value : "plain";
}
function share(value: number, of: number): number {
  return of > 0 ? Math.max(0, Math.min(100, (value / of) * 100)) : 0;
}
export function isSafeUrl(url: unknown): url is string {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}

// ---- Text: web addresses become links, nothing else becomes markup ----

/** A markdown link "[label](https://...)" or a bare http(s) address inside running text. */
const LINK_IN_TEXT = /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)|https?:\/\/[^\s<>"'`]+/gi;
/** Punctuation that ends a sentence rather than the address ("see https://a.com/x."). */
const TRAILING = /[.,;:!?'"’”»]+$/;

function trimAddress(raw: string): string {
  let url = raw.replace(TRAILING, "");
  for (const [open, close] of [["(", ")"], ["[", "]"]] as const) {
    while (url.endsWith(close) && url.split(close).length > url.split(open).length) url = url.slice(0, -1).replace(TRAILING, "");
  }
  return url;
}

/** "https://www.example.com/a/path/" reads as "example.com/a/path", cut at 60 letters. */
export function shownAddress(url: string): string {
  const plain = url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
  return plain.length > 60 ? `${plain.slice(0, 59)}…` : plain;
}

function link(url: string, label: string, className: string | undefined): Element {
  return el("a", { class: className, href: url, title: url, target: "_blank", rel: "noopener noreferrer" }, [label]);
}

/** Text with its web addresses made into links. */
export function linked(value: unknown, linkClass?: string): Node[] {
  const text = value == null ? "" : String(value);
  const out: Node[] = [];
  let last = 0;
  for (const match of text.matchAll(LINK_IN_TEXT)) {
    const start = match.index ?? 0;
    const url = match[2] ?? trimAddress(match[0]);
    const label = match[2] ? match[1] : shownAddress(url);
    if (start > last) out.push(text.slice(last, start));
    out.push(link(url, label, linkClass));
    last = start + (match[2] ? match[0].length : url.length);
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** A long word with no spaces (an address, an id) may break anywhere, so it never pushes a table off the card. */
function breaks(value: unknown): Element["style"] {
  return /\S{28,}/.test(String(value ?? "")) ? { overflowWrap: "anywhere", wordBreak: "break-word" } : undefined;
}

/** "2026-11-22T07:23:00Z" reads as "22 Nov 2026, 07:23"; anything else is shown as it is. */
export function readableTime(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return value;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}, ${m[4]}:${m[5]}`;
}

// ---- Report-level helpers ----

/** The report's sources that can be linked (web addresses only), by number: 1 is the first. */
export function reportSources(report: Report): Map<number, ReportSource> {
  const found = new Map<number, ReportSource>();
  (Array.isArray(report.sources) ? report.sources : []).forEach((source, index) => {
    if (source && isSafeUrl(source.url)) found.set(index + 1, source);
  });
  return found;
}

/** The folded blocks that are a card block in full, by the id of the block they replace. */
export function wholeBlocks(report: Report): Map<string, Block> {
  const ids = new Set<string>();
  const collect = (blocks: Block[] | undefined) =>
    (blocks ?? []).forEach((block) => {
      if (block?.id) ids.add(block.id);
      if (block?.type === "group") collect(block.blocks);
    });
  collect(report.blocks);
  const whole = new Map<string, Block>();
  (report.more?.blocks ?? []).forEach((block) => {
    if (block?.replaces && ids.has(block.replaces) && !whole.has(block.replaces) && isKnownBlock(block)) whole.set(block.replaces, block);
  });
  return whole;
}

/** A table that would not fit a phone: four or more columns, or three with a long text outside the first column. */
export function stacks(block: Pick<TableBlock, "columns" | "rows">): boolean {
  if (block.columns.length >= 4) return true;
  if (block.columns.length < 3) return false;
  return block.rows.some((row) => row.slice(1).some((cell) => (typeof cell === "string" ? cell : `${cell.text} ${cell.sub ?? ""}`).length > 40));
}

/**
 * Layout every card carries whatever the kit. On a narrow card (a phone) a wide table turns each row into a
 * small card: the first column as its heading and every other cell as "label  value". With a fold that holds
 * whole versions of card blocks, opening it swaps the short block for the whole one in the same place.
 */
export const STACK_CSS =
  "[data-rv-card]{container-type:inline-size}@container (max-width:480px){[data-rv-card] [data-rv-stack] thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}[data-rv-card] [data-rv-stack] table,[data-rv-card] [data-rv-stack] tbody,[data-rv-card] [data-rv-stack] tr{display:block;width:100%}[data-rv-card] [data-rv-stack] tr{padding:12px 0;border-bottom:1px solid rgba(0,0,0,.1)}[data-rv-card] [data-rv-stack] tr:last-child{border-bottom:0}[data-rv-card] [data-rv-stack] td{display:grid;grid-template-columns:minmax(84px,38%) minmax(0,1fr);gap:12px;padding:3px 0;border:0;overflow-wrap:anywhere;background:none;box-shadow:none}[data-rv-card] [data-rv-stack] td::before{content:attr(data-label);font-size:11px;line-height:20px;letter-spacing:.04em;text-transform:uppercase;opacity:.6;overflow-wrap:normal}[data-rv-card] [data-rv-stack] td:first-child{display:block;padding-bottom:6px}[data-rv-card] [data-rv-stack] td:first-child::before{content:none}[data-rv-card] [data-rv-stack] td[data-rv-empty]{display:none}}";
export const SWAP_CSS =
  "[data-rv-full]{display:none}[data-rv-card]:has(details[data-rv-more][open]) [data-rv-full]{display:block}[data-rv-card]:has(details[data-rv-more][open]) [data-rv-short]{display:none}";

// ---- The drawing ----

type Ctx = { k: Kit; sources: Map<number, ReportSource>; sourcesLabel: string };

function label(text: string, k: Kit): Element {
  return el("div", { class: k.label }, [text]);
}
function titled(block: { title?: string }, k: Kit): Node[] {
  return block.title ? [label(block.title, k)] : [];
}
function bar(value: number, of: number, k: Kit, min = 0): Element {
  const width = value > 0 ? Math.max(min, share(value, of)) : 0;
  return el("span", { class: k.barFill }, [], { width: `${width}%` });
}

function drawBlock(b: Block, ctx: Ctx, swaps?: Map<string, Block>): Element | null {
  const { k } = ctx;
  const a = k.a;
  switch (b.type) {
    case "score": {
      const max = b.max && b.max > 0 ? b.max : 100;
      return el("div", { class: k.score }, [
        el("div", { class: k.scoreNum }, [String(b.value), el("span", { class: k.scoreMax }, [`/ ${max}`])]),
        el("div", { class: k.scoreSide }, [el("div", { class: k.scoreLabel }, [b.label]), el("div", { class: k.bar }, [bar(b.value, max, k)])]),
      ]);
    }
    case "highlight":
      return el("div", { class: cls(k.hl, k.hlTone[toneOf(b.tone)]) }, [
        ...(b.label ? [el("div", { class: k.hlLabel }, [b.label])] : []),
        el("div", { class: k.hlHead }, [el("div", { class: k.hlTitle, dir: "auto" }, linked(b.title, a), breaks(b.title)), ...(b.value ? [el("div", { class: k.hlValue }, [b.value])] : [])]),
        ...(b.sub ? [el("div", { class: k.hlSub, dir: "auto" }, linked(b.sub, a), breaks(b.sub))] : []),
        ...(b.facts?.length
          ? [el("dl", { class: k.hlFacts }, b.facts.slice(0, 4).map((f) => el("div", { class: k.hlFact }, [el("dt", { class: k.hlFactLabel }, [f.label]), el("dd", { class: k.hlFactValue, dir: "auto" }, linked(f.value, a), breaks(f.value))])))]
          : []),
      ]);
    case "stats":
      return el(
        "div",
        { class: k.stats },
        b.items.slice(0, 3).map((i) =>
          el("div", { class: k.stat }, [
            el("div", { class: k.statLabel }, [i.label]),
            el("div", { class: k.statValue }, [i.value, ...(i.change ? [el("span", { class: cls(k.change, k.tone[toneOf(i.tone)]) }, [i.change])] : [])]),
          ]),
        ),
      );
    case "tally": {
      const total = b.items.reduce((sum, i) => sum + Math.max(0, i.value), 0);
      const seg = total > 0 ? [el("div", { class: k.seg }, b.items.filter((i) => i.value > 0).map((i) => el("span", { class: cls(k.segPart, k.fill[toneOf(i.tone)]) }, [], { width: `${(i.value / total) * 100}%` })))] : [];
      return el("div", {}, [
        ...titled(b, k),
        ...seg,
        el("ul", { class: k.tally }, b.items.map((i) => el("li", { class: k.tallyItem }, [el("span", { class: cls(k.dot, k.fill[toneOf(i.tone)]) }), el("span", { class: k.tallyNum }, [String(i.value)]), ` ${i.label}`]))),
      ]);
    }
    case "meter":
      return el("div", {}, [
        el("div", { class: k.meterHead }, [el("span", {}, [b.label]), el("span", { class: k.meterText }, [b.text ?? `${b.value} / ${b.of}`])]),
        el("div", { class: k.bar }, [bar(b.value, b.of, k)]),
      ]);
    case "bars": {
      const top = Math.max(0, ...b.items.map((i) => i.value));
      return el("div", {}, [
        ...titled(b, k),
        el(
          "div",
          { class: k.bars },
          b.items.map((i) =>
            el("div", { class: k.barsRow }, [
              el("span", { class: k.barsLabel, dir: "auto" }, [i.label]),
              el("span", { class: k.barsTrack }, [bar(i.value, top, k, 2)]),
              el("span", { class: k.barsNum }, [i.text ?? String(i.value)]),
            ]),
          ),
        ),
      ]);
    }
    case "table":
      return el("div", {}, [
        ...titled(b, k),
        el("div", { class: k.tableWrap, "data-rv-stack": stacks(b) ? "" : undefined }, [
          el("table", { class: k.table }, [
            el("thead", {}, [el("tr", {}, b.columns.map((c) => el("th", { class: k.th }, [c])))]),
            el(
              "tbody",
              {},
              b.rows.map((row) =>
                el(
                  "tr",
                  {},
                  row.map((cell, j) => {
                    const c = typeof cell === "string" ? { text: cell } : cell;
                    const text: Node[] = "tone" in c && c.tone ? [el("span", { class: cls(k.pill, k.tone[toneOf(c.tone)]) }, [c.text])] : linked(c.text, a);
                    const sub: Node[] = "sub" in c && c.sub ? [el("span", { class: k.sub }, linked(c.sub, a))] : [];
                    return el(
                      "td",
                      { class: cls(k.td, j === 0 && k.first), dir: "auto", "data-label": b.columns[j] ?? "", "data-rv-empty": c.text || ("sub" in c && c.sub) ? undefined : "" },
                      [el("div", {}, [...text, ...sub])],
                      breaks(`${c.text} ${("sub" in c && c.sub) || ""}`),
                    );
                  }),
                ),
              ),
            ),
          ]),
        ]),
      ]);
    case "list":
      return el("div", {}, [...titled(b, k), el("ul", { class: k.list, "data-tone": toneOf(b.tone) }, b.items.map((i) => el("li", { class: k.li, dir: "auto" }, linked(i, a), breaks(i))))]);
    case "doc":
      return el("div", { class: k.doc }, [
        ...titled(b, k),
        ...b.sections.map((s) =>
          el("div", {}, [
            ...(s.heading ? [label(s.heading, k)] : []),
            el(
              "p",
              { class: k.docText, dir: "auto" },
              [
                ...linked(s.text, a),
                ...(s.sources ?? []).map((n) => {
                  const source = ctx.sources.get(n);
                  return source
                    ? el("a", { class: k.src, href: source.url, title: source.title || source.url, target: "_blank", rel: "noopener noreferrer" }, [String(n)])
                    : el("span", { class: k.src }, [String(n)]);
                }),
              ],
              { whiteSpace: "pre-line", overflowWrap: "anywhere" },
            ),
          ]),
        ),
      ]);
    case "fields":
      return el("div", {}, [
        ...titled(b, k),
        el("dl", { class: k.fields }, b.items.map((i) => el("div", { class: k.field }, [el("dt", { class: k.dt, dir: "auto" }, [i.label]), el("dd", { class: k.dd, dir: "auto" }, linked(i.value, a), breaks(i.value))]))),
      ]);
    case "note":
      return el("div", { class: cls(k.note, k.noteTone[toneOf(b.tone ?? "warn")]), dir: "auto" }, [el("span", { class: k.noteLabel }, [`${b.label}:`]), " ", ...linked(b.text, a)]);
    case "action":
      return el("div", { class: k.action }, [
        el("span", { class: k.tick }, ["✓"]),
        el("div", { class: k.actionMain }, [el("div", { class: k.actionTitle }, [b.title]), ...(b.detail ? [el("div", { class: k.actionDetail }, linked(b.detail, a))] : [])]),
        ...(b.link && isSafeUrl(b.link.url) ? [el("a", { class: k.link, href: b.link.url, target: "_blank", rel: "noopener noreferrer" }, [b.link.label])] : []),
      ]);
    case "group":
      return el("div", { class: k.group }, drawBlocks(b.blocks, ctx, k.groupItem, swaps));
    default:
      return null;
  }
}

function drawBlocks(blocks: Block[] | undefined, ctx: Ctx, wrap?: string, swaps?: Map<string, Block>): Node[] {
  return (blocks ?? []).filter(isKnownBlock).map((b) => {
    const whole = b.id && swaps ? swaps.get(b.id) : undefined;
    const one = (block: Block) => ({ ...(drawBlock(block, ctx, swaps) as Element), block });
    const drawn: Element = whole ? el("div", {}, [el("div", { "data-rv-short": "" }, [one(b)]), el("div", { "data-rv-full": "" }, [one(whole)])]) : one(b);
    return wrap === undefined ? drawn : el("div", { class: wrap || undefined }, [drawn]);
  });
}

function drawSources(ctx: Ctx): Node[] {
  if (!ctx.sources.size) return [];
  return [
    el("div", {}, [
      label(ctx.sourcesLabel, ctx.k),
      el(
        "ol",
        { class: ctx.k.sources },
        [...ctx.sources].map(([n, s]) => el("li", { value: String(n) }, [link(s.url, s.title || shownAddress(s.url), ctx.k.a)])),
      ),
    ]),
  ];
}

/** The block types that lead each layout, in the order they go first. */
const LEADS: Record<string, string[]> = { ranking: ["highlight"], check: ["score", "tally"], numbers: ["stats", "score"], document: ["doc"], record: ["fields"] };

/** The card's blocks with the ones that lead its layout moved to the front, the rest in their own order. */
export function laidOut(report: Report): Block[] {
  const blocks = report.blocks ?? [];
  const leads = report.layout ? LEADS[report.layout] : undefined;
  if (!leads) return blocks;
  const rank = (b: Block) => {
    const i = leads.indexOf(b?.type);
    return i < 0 ? leads.length : i;
  };
  return blocks.map((b, i) => [b, i] as const).sort((x, y) => rank(x[0]) - rank(y[0]) || x[1] - y[1]).map(([b]) => b);
}

/** The whole card as a tree. Both renderers draw this. */
export function drawReport(report: Report, options: DrawOptions = {}): Element {
  const k = typeof options.kit === "object" ? options.kit : kits[options.kit ?? "plain"];
  const ctx: Ctx = { k, sources: reportSources(report), sourcesLabel: options.sourcesLabel ?? "Sources" };
  const whole = wholeBlocks(report);
  const rest = (report.more?.blocks ?? []).filter((b) => !(b?.replaces && whole.get(b.replaces) === b));
  const more: Node[] =
    report.more && report.more.blocks?.length
      ? [el("details", { class: k.more || undefined, "data-rv-more": "" }, [el("summary", { class: k.moreLabel }, [report.more.label]), el("div", { class: k.moreBody }, [...drawBlocks(rest, ctx), ...drawSources(ctx)])])]
      : drawSources(ctx);
  const source = report.source;
  const footParts = [source?.name, source?.cost].filter((part): part is string => !!part);
  const foot: Node[] = footParts.length ? [el("footer", { class: k.foot }, footParts.flatMap((part, i) => [...(i ? [el("span", {}, ["·"])] : []), el("span", {}, [part])]))] : [];
  return el("article", { class: k.card, "data-rv-card": "", "data-kind": report.kind, "data-layout": report.layout }, [
    el("style", {}, [STACK_CSS + (whole.size ? SWAP_CSS : "")]),
    el("header", { class: k.head }, [el("h3", { class: k.title, dir: "auto" }, [report.title]), ...(source?.ran_at ? [el("span", { class: k.when }, [readableTime(source.ran_at)])] : [])]),
    el("p", { class: k.sum, dir: "auto" }, linked(report.summary, k.a)),
    el("div", { class: k.body }, [...drawBlocks(laidOut(report), ctx, undefined, whole), ...more]),
    ...foot,
  ]);
}
