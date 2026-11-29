import Ajv from "ajv";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type Report, kits, renderReport, schema, stacks, validate } from "../src/index";
import { ReportCard } from "../src/react";
import reports from "./reports.json";

const all = Object.entries(reports as Record<string, Report>);
const ajv = new Ajv({ strict: false });
const schemaCheck = ajv.compile({ ...schema, $schema: undefined, $id: undefined });

/** React writes `data-x=""` where the HTML renderer writes `data-x`, and &#x27; for &#39;; nothing else differs. */
function same(html: string): string {
  return html.replace(/=""/g, "").replace(/&#x27;/g, "&#39;");
}

describe("the language", () => {
  it("has test reports of every block type", () => {
    const types = new Set<string>();
    const walk = (blocks: Report["blocks"]) => blocks.forEach((b) => (types.add(b.type), b.type === "group" && walk(b.blocks)));
    all.forEach(([, r]) => (walk(r.blocks), walk(r.more?.blocks ?? [])));
    expect([...types].sort()).toEqual(["action", "bars", "doc", "fields", "group", "list", "meter", "note", "score", "stats", "table", "tally"]);
  });

  it.each(all)("%s is a valid report, by the checker and by a JSON Schema validator", (_, report) => {
    expect(validate(report)).toEqual([]);
    expect(schemaCheck(report)).toBe(true);
  });

  it("says what is wrong, in words, with where", () => {
    const problems = validate({
      version: 2,
      title: "Leads",
      summary: " ",
      blocks: [{ type: "stats", items: [] }, { type: "table", columns: ["A"], rows: "x" }, { type: "chart" }],
      extra: 1,
    });
    expect(problems).toEqual([
      { path: "summary", message: "must not be empty" },
      { path: "blocks[0].items", message: "needs at least 1 item" },
      { path: "blocks[1].rows", message: "must be an array, not string" },
      { path: "blocks[2].type", message: expect.stringContaining('unknown block type "chart"') },
      { path: "extra", message: "is not part of the report language" },
    ]);
  });

  it("agrees with the JSON Schema on broken reports", () => {
    const broken = [
      {},
      { version: 1, title: "a", summary: "b", blocks: [] },
      { version: 2, title: "a", summary: "b", blocks: [{ type: "action", title: "x", link: { label: "go", url: "javascript:alert(1)" } }] },
      { version: 2, title: "a", summary: "b", blocks: [{ type: "stats", items: [1, 2, 3, 4] }] },
      { version: 2, title: "a", summary: "b", blocks: [], sources: [{ url: "ftp://x" }] },
    ];
    for (const value of broken) {
      expect(validate(value).length > 0).toBe(true);
      expect(schemaCheck(value)).toBe(false);
    }
  });
});

describe("the renderers", () => {
  it.each(all)("%s draws the same card in HTML and React, in every kit", (_, report) => {
    for (const kit of ["plain", "tailwind", "bootstrap"] as const) {
      const html = renderReport(report, { kit });
      expect(html).toContain("data-rv-card");
      expect(same(renderToStaticMarkup(<ReportCard report={report} kit={kit} />))).toBe(same(html));
    }
  });

  it("never turns report text into markup, and links only web addresses", () => {
    const html = renderReport({
      version: 2,
      title: "<b>x</b>",
      summary: "See https://example.com/a. and [docs](https://example.com/docs)",
      blocks: [
        { type: "list", items: ["<script>alert(1)</script>", "javascript:alert(1)"] },
        { type: "action", title: "Sent", link: { label: "Open", url: "javascript:alert(1)" } },
      ],
    });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>");
    expect(html).not.toContain('href="javascript');
    expect(html).toContain('href="https://example.com/a"');
    expect(html).toContain(">docs</a>");
  });

  it("links a doc section's numbers to the sources and lists them", () => {
    const html = renderReport({
      version: 2,
      title: "Refunds",
      summary: "30 days.",
      blocks: [{ type: "doc", sections: [{ text: "Annual plans differ.", sources: [1, 4] }] }],
      sources: [{ title: "Policy", url: "https://help.example/refunds" }],
    });
    expect(html).toMatch(/<a class="rv-src" href="https:\/\/help.example\/refunds"[^>]*>1<\/a>/);
    expect(html).toContain('<span class="rv-src">4</span>');
    expect(html).toContain(">Policy</a>");
  });

  it("skips a block type it does not know, so newer reports still draw", () => {
    const report = { version: 2, title: "a", summary: "b", blocks: [{ type: "chart" }, { type: "list", items: ["kept"] }] } as unknown as Report;
    expect(renderReport(report)).toContain("kept");
  });

  it("lets a React page draw a block type with its own component", () => {
    const html = renderToStaticMarkup(
      <ReportCard report={{ version: 2, title: "a", summary: "b", blocks: [{ type: "list", items: ["x"] }] }} components={{ list: ({ block }) => <p>mine: {block.items.length}</p> }} />,
    );
    expect(html).toContain("<p>mine: 1</p>");
  });

  it("stacks wide tables on phones and keeps short ones as tables", () => {
    expect(stacks({ columns: ["Page", "Links", "Sites"], rows: [["/a", "3", "2"]] })).toBe(false);
    expect(stacks({ columns: ["A", "B", "C", "D"], rows: [] })).toBe(true);
    expect(renderReport({ version: 2, title: "a", summary: "b", blocks: [{ type: "table", columns: ["A", "B", "C", "D"], rows: [["1", "2", "3", ""]] }] })).toContain("data-rv-stack");
  });

  it("takes a kit of your own", () => {
    const html = renderReport({ version: 2, title: "a", summary: "b", blocks: [] }, { kit: { ...kits.plain, card: "my-card" } });
    expect(html.startsWith('<article class="my-card"')).toBe(true);
  });
});
