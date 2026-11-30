import type { ReportTone } from "./types.js";

/**
 * A kit is the class names each part of a card gets. The report holds meaning only (a score, a tone),
 * never a colour or a size, so a new UI kit is one more of these maps. Start from one of the three below
 * and change what you like: `{ ...kits.tailwind, card: "my-card" }`.
 */
export type Kit = {
  card: string;
  head: string;
  title: string;
  when: string;
  sum: string;
  body: string;
  foot: string;
  more: string;
  moreLabel: string;
  moreBody: string;
  label: string;
  score: string;
  scoreNum: string;
  scoreMax: string;
  scoreSide: string;
  scoreLabel: string;
  bar: string;
  barFill: string;
  hl: string;
  hlLabel: string;
  hlHead: string;
  hlTitle: string;
  hlValue: string;
  hlSub: string;
  hlFacts: string;
  hlFact: string;
  hlFactLabel: string;
  hlFactValue: string;
  stats: string;
  stat: string;
  statLabel: string;
  statValue: string;
  change: string;
  seg: string;
  segPart: string;
  tally: string;
  tallyItem: string;
  dot: string;
  tallyNum: string;
  meterHead: string;
  meterText: string;
  bars: string;
  barsRow: string;
  barsLabel: string;
  barsTrack: string;
  barsNum: string;
  tableWrap: string;
  table: string;
  th: string;
  td: string;
  first: string;
  sub: string;
  pill: string;
  list: string;
  li: string;
  a: string;
  doc: string;
  docText: string;
  src: string;
  sources: string;
  fields: string;
  field: string;
  dt: string;
  dd: string;
  note: string;
  noteLabel: string;
  action: string;
  tick: string;
  actionMain: string;
  actionTitle: string;
  actionDetail: string;
  link: string;
  group: string;
  groupItem: string;
  /** A pill or badge in a tone. */
  tone: Record<ReportTone, string>;
  /** A filled bar or dot in a tone. */
  fill: Record<ReportTone, string>;
  /** A note box in a tone. */
  noteTone: Record<ReportTone, string>;
  /** A highlight box in a tone (plain is the usual one). */
  hlTone: Record<ReportTone, string>;
};

export type KitName = "plain" | "tailwind" | "bootstrap";

/** plain: your own CSS (start from styles/plain.css). tailwind: Tailwind CSS v4. bootstrap: Bootstrap 5.3. */
export const kits: Record<KitName, Kit> = {
  plain: {
    card: "rv-card", head: "rv-head", title: "rv-title", when: "rv-when", sum: "rv-sum", body: "rv-body", foot: "rv-foot",
    more: "rv-more", moreLabel: "rv-more-label", moreBody: "rv-body rv-more-body", label: "rv-label",
    score: "rv-score", scoreNum: "rv-score-n", scoreMax: "rv-score-max", scoreSide: "rv-score-side", scoreLabel: "rv-score-l",
    bar: "rv-bar", barFill: "rv-bar-fill",
    hl: "rv-hl", hlLabel: "rv-hl-label", hlHead: "rv-hl-head", hlTitle: "rv-hl-title", hlValue: "rv-hl-value", hlSub: "rv-hl-sub",
    hlFacts: "rv-hl-facts", hlFact: "rv-hl-fact", hlFactLabel: "rv-hl-fact-l", hlFactValue: "rv-hl-fact-v",
    stats: "rv-stats", stat: "rv-stat", statLabel: "rv-stat-l", statValue: "rv-stat-v", change: "rv-pill",
    seg: "rv-seg", segPart: "rv-seg-part", tally: "rv-tally", tallyItem: "rv-tally-item", dot: "rv-dot", tallyNum: "rv-tally-n",
    meterHead: "rv-meter-head", meterText: "rv-meter-text",
    bars: "rv-bars", barsRow: "rv-bars-row", barsLabel: "rv-bars-l", barsTrack: "rv-bars-track", barsNum: "rv-bars-n",
    tableWrap: "rv-table-wrap", table: "rv-table", th: "rv-th", td: "rv-td", first: "rv-first", sub: "rv-sub", pill: "rv-pill",
    list: "rv-list", li: "rv-li",
    a: "rv-a", doc: "rv-doc", docText: "rv-doc-text", src: "rv-src", sources: "rv-sources",
    fields: "rv-fields", field: "rv-field", dt: "rv-dt", dd: "rv-dd",
    note: "rv-note", noteLabel: "rv-note-label",
    action: "rv-action", tick: "rv-tick", actionMain: "rv-action-main", actionTitle: "rv-action-t", actionDetail: "rv-action-d", link: "rv-link",
    group: "rv-group", groupItem: "",
    tone: { good: "rv-good", warn: "rv-warn", bad: "rv-bad", plain: "rv-plain" },
    fill: { good: "rv-fill-good", warn: "rv-fill-warn", bad: "rv-fill-bad", plain: "rv-fill-plain" },
    noteTone: { good: "rv-note-good", warn: "rv-note-warn", bad: "rv-note-bad", plain: "rv-note-plain" },
    hlTone: { good: "rv-hl-good", warn: "rv-hl-warn", bad: "rv-hl-bad", plain: "" },
  },
  tailwind: {
    card: "rounded-2xl border border-neutral-200 bg-white text-neutral-900 shadow-sm overflow-hidden text-sm",
    head: "flex items-start justify-between gap-3 px-5 pt-4", title: "text-lg font-semibold tracking-tight m-0", when: "shrink-0 pt-1 text-xs text-neutral-500",
    sum: "m-0 px-5 pt-2 text-[15px] leading-6 text-neutral-600", body: "flex flex-col gap-4 px-5 py-4",
    foot: "flex items-center gap-3 border-t border-neutral-200 bg-neutral-50 px-5 py-3 text-[13px] text-neutral-500",
    more: "group", moreLabel: "cursor-pointer select-none text-[13px] font-medium text-neutral-600 hover:text-neutral-900", moreBody: "flex flex-col gap-4 pt-4",
    label: "mb-2 font-mono text-[11px] font-medium uppercase tracking-wider text-neutral-500",
    score: "flex items-end gap-4", scoreNum: "text-4xl font-semibold leading-none tracking-tight tabular-nums", scoreMax: "ml-1 text-sm font-normal text-neutral-500",
    scoreSide: "min-w-0 flex-1", scoreLabel: "mb-1.5 text-[13px] text-neutral-500",
    bar: "h-2 overflow-hidden rounded-full bg-neutral-100", barFill: "block h-full rounded-full bg-neutral-900",
    hl: "rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3.5", hlLabel: "mb-1 font-mono text-[11px] font-medium uppercase tracking-wider text-neutral-500",
    hlHead: "flex items-baseline justify-between gap-4", hlTitle: "min-w-0 text-lg font-semibold leading-6 tracking-tight text-neutral-900",
    hlValue: "shrink-0 text-3xl font-semibold leading-none tracking-tight tabular-nums text-neutral-900", hlSub: "mt-1.5 text-[13px] leading-5 text-neutral-600",
    hlFacts: "m-0 mt-3 flex flex-wrap gap-x-6 gap-y-2", hlFact: "min-w-0", hlFactLabel: "text-xs text-neutral-500", hlFactValue: "m-0 text-[13px] font-medium text-neutral-900",
    stats: "grid grid-cols-1 gap-2.5 sm:grid-cols-3", stat: "rounded-xl border border-neutral-200 px-4 py-3", statLabel: "text-[13px] text-neutral-500",
    statValue: "mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight tabular-nums", change: "rounded-full px-2 py-0.5 text-xs font-medium",
    seg: "mb-2.5 flex h-2 gap-[3px]", segPart: "rounded-full", tally: "m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 text-[13px] text-neutral-600",
    tallyItem: "flex items-center gap-1.5", dot: "inline-block size-2 rounded-full", tallyNum: "font-semibold text-neutral-900",
    meterHead: "mb-1.5 flex justify-between gap-3 text-[13px] text-neutral-600", meterText: "font-medium text-neutral-900 tabular-nums",
    bars: "grid grid-cols-[minmax(0,max-content)_minmax(72px,1fr)_max-content] items-center gap-x-3 gap-y-2 text-[13px]", barsRow: "contents",
    barsLabel: "max-w-64 truncate text-neutral-600", barsTrack: "block h-2 overflow-hidden rounded-full bg-neutral-100", barsNum: "text-right font-medium tabular-nums",
    tableWrap: "overflow-x-auto", table: "w-full border-collapse text-sm",
    th: "border-b border-neutral-200 pb-2 pr-3 text-left font-mono text-[11px] font-medium uppercase tracking-wider text-neutral-500",
    td: "border-b border-neutral-100 py-2.5 pr-3 align-top text-neutral-600", first: "font-medium text-neutral-900",
    sub: "mt-0.5 block text-xs font-normal leading-5 text-neutral-500", pill: "inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium",
    list: "m-0 flex list-disc flex-col gap-1.5 pl-5 text-neutral-700", li: "",
    a: "underline decoration-neutral-300 underline-offset-2 hover:decoration-neutral-600",
    doc: "flex flex-col gap-3", docText: "m-0 whitespace-pre-line leading-6 text-neutral-700", src: "ml-1 rounded bg-neutral-100 px-1 text-[11px] text-neutral-500 no-underline",
    sources: "m-0 flex list-decimal flex-col gap-1.5 pl-5 text-neutral-700 [overflow-wrap:anywhere] [&_a]:underline",
    fields: "m-0", field: "flex gap-4 border-b border-neutral-100 py-2 last:border-0", dt: "w-36 shrink-0 text-neutral-500", dd: "m-0 min-w-0 flex-1 break-words font-medium text-neutral-900",
    note: "rounded-xl px-3.5 py-3", noteLabel: "font-semibold",
    action: "flex items-center gap-3 rounded-xl border border-neutral-200 px-3.5 py-3", tick: "flex size-6 shrink-0 items-center justify-center rounded-full bg-green-100 text-xs text-green-700",
    actionMain: "min-w-0 flex-1", actionTitle: "font-medium", actionDetail: "text-[13px] text-neutral-500",
    link: "shrink-0 rounded-lg border border-neutral-200 px-2.5 py-1 text-[13px] font-medium text-neutral-900 no-underline hover:bg-neutral-50",
    group: "grid grid-cols-1 gap-4 sm:grid-cols-2", groupItem: "min-w-0",
    tone: { good: "bg-green-100 text-green-800", warn: "bg-amber-100 text-amber-800", bad: "bg-red-100 text-red-800", plain: "bg-neutral-100 text-neutral-700" },
    fill: { good: "bg-green-600", warn: "bg-amber-500", bad: "bg-red-600", plain: "bg-neutral-400" },
    noteTone: { good: "bg-green-50 text-green-900", warn: "bg-amber-50 text-amber-900", bad: "bg-red-50 text-red-900", plain: "bg-neutral-100 text-neutral-800" },
    hlTone: { good: "border-l-4 border-l-green-600", warn: "border-l-4 border-l-amber-500", bad: "border-l-4 border-l-red-600", plain: "" },
  },
  bootstrap: {
    card: "card shadow-sm", head: "card-body pb-0 d-flex justify-content-between align-items-start gap-3", title: "card-title h5 mb-0", when: "small text-secondary text-nowrap",
    sum: "px-3 pt-2 mb-0 text-secondary", body: "card-body d-flex flex-column gap-3", foot: "card-footer d-flex align-items-center gap-3 small text-secondary",
    more: "", moreLabel: "small fw-semibold text-secondary", moreBody: "d-flex flex-column gap-3 pt-3",
    label: "text-uppercase small text-secondary fw-semibold mb-2",
    score: "d-flex align-items-end gap-3", scoreNum: "display-6 fw-semibold lh-1", scoreMax: "fs-6 fw-normal text-secondary ms-1", scoreSide: "flex-grow-1", scoreLabel: "small text-secondary mb-1",
    bar: "progress", barFill: "progress-bar",
    hl: "border rounded-3 bg-body-tertiary px-3 py-3", hlLabel: "text-uppercase small text-secondary fw-semibold mb-1", hlHead: "d-flex align-items-baseline justify-content-between gap-3",
    hlTitle: "fs-5 fw-semibold text-break", hlValue: "fs-2 fw-semibold lh-1 flex-shrink-0", hlSub: "small text-secondary mt-1",
    hlFacts: "d-flex flex-wrap column-gap-4 row-gap-2 mb-0 mt-3", hlFact: "", hlFactLabel: "small fw-normal text-secondary", hlFactValue: "small fw-semibold mb-0 text-break",
    stats: "row row-cols-1 row-cols-sm-3 g-2", stat: "col", statLabel: "small text-secondary", statValue: "fs-4 fw-semibold d-flex align-items-center gap-2", change: "badge rounded-pill fs-6",
    seg: "progress-stacked mb-2", segPart: "progress-bar", tally: "list-unstyled d-flex flex-wrap column-gap-4 row-gap-1 small mb-0",
    tallyItem: "d-flex align-items-center gap-1", dot: "d-inline-block rounded-circle p-1", tallyNum: "fw-semibold",
    meterHead: "d-flex justify-content-between gap-3 small mb-1", meterText: "fw-semibold",
    bars: "d-flex flex-column gap-2 small", barsRow: "d-flex align-items-center gap-3", barsLabel: "text-truncate text-secondary col-4 col-sm-3", barsTrack: "progress flex-grow-1", barsNum: "fw-semibold text-end",
    tableWrap: "table-responsive", table: "table table-sm align-top mb-0", th: "text-uppercase small text-secondary fw-semibold", td: "", first: "fw-semibold",
    sub: "d-block fw-normal small text-secondary", pill: "badge rounded-pill",
    list: "ps-3 mb-0 d-flex flex-column gap-1", li: "",
    a: "link-body-emphasis link-offset-2",
    doc: "d-flex flex-column gap-3", docText: "mb-0", src: "badge text-bg-light ms-1 text-decoration-none", sources: "ps-3 mb-0 d-flex flex-column gap-1 text-break",
    fields: "mb-0", field: "d-flex gap-3 border-bottom py-2", dt: "text-secondary fw-normal col-4 col-sm-3", dd: "mb-0 fw-semibold flex-grow-1 text-break",
    note: "alert mb-0 py-2", noteLabel: "fw-semibold",
    action: "d-flex align-items-center gap-3 border rounded p-3", tick: "badge rounded-circle text-bg-success", actionMain: "flex-grow-1", actionTitle: "fw-semibold", actionDetail: "small text-secondary",
    link: "btn btn-sm btn-outline-secondary flex-shrink-0",
    group: "row row-cols-1 row-cols-sm-2 g-3", groupItem: "col",
    tone: { good: "text-bg-success", warn: "text-bg-warning", bad: "text-bg-danger", plain: "text-bg-secondary" },
    fill: { good: "bg-success", warn: "bg-warning", bad: "bg-danger", plain: "bg-secondary" },
    noteTone: { good: "alert-success", warn: "alert-warning", bad: "alert-danger", plain: "alert-secondary" },
    hlTone: { good: "border-start border-4 border-success", warn: "border-start border-4 border-warning", bad: "border-start border-4 border-danger", plain: "" },
  },
};
