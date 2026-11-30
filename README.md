# open-report

_An open-source project by [Fetch Hive](https://fetchhive.com)._

**Any agent answer, as a clean report card in your own UI.** Your agent fills in
a small JSON report that says what things mean: a score, three numbers, a
table, next steps. Your page draws it with your own design: React, Tailwind,
Bootstrap, plain CSS, or your own components.

- **No AI needed to draw it.** The same answer always gives the same card, for
  free. The schema doubles as a structured output format for OpenAI, Claude and
  other models.
- **Safe defaults.** Report text never becomes markup. Only `http` and `https`
  addresses become links. A block type the page does not know is skipped.
- **Made for real answers.** Tested on 69 reports in three UI kits, on desktop
  and phone. Wide tables turn into one small card per row on a phone.

Prefer answers drawn for you, from workflows and agents you build without code?
https://fetchhive.com

## Quick start

```bash
npm install @fetch-hive/open-report
```

```tsx
import { ReportCard } from "@fetch-hive/open-report/react";
import "@fetch-hive/open-report/plain.css"; // or kit="tailwind" / kit="bootstrap"

<ReportCard report={answer} />
```

A report:

```json
{
  "version": 2,
  "title": "Backlinks for example.com",
  "summary": "example.com has 1,124 backlinks from 106 sites.",
  "blocks": [
    { "type": "stats", "items": [
      { "label": "Backlinks", "value": "1,124" },
      { "label": "Referring sites", "value": "106" },
      { "label": "Nofollow", "value": "117", "change": "-4%", "tone": "good" }
    ] },
    { "type": "table", "columns": ["Page", "Links", "Sites"], "rows": [
      ["example.com", "1,026", "90"],
      ["example.com/pricing", "31", "1"]
    ] },
    { "type": "list", "title": "What to do next", "items": [
      "Ask the 12 sites that link to your old domain to update the link."
    ] }
  ]
}
```

## Three steps

### 1. Your agent writes the report

Pass the schema as the model's output format, so every answer comes back ready
to draw.

```ts
import { schema } from "@fetch-hive/open-report";

const response = await openai.responses.create({
  model: "gpt-5",
  input: "Check example.com for broken links and report what you found.",
  text: { format: { type: "json_schema", name: "report", schema } },
});
```

### 2. Check it

```ts
import { validate } from "@fetch-hive/open-report";

validate(answer);
// [] when it is fine, or
// [{ path: "blocks[1].rows", message: "must be an array, not string" }]
```

### 3. Draw it

```tsx
// React
<ReportCard report={answer} kit="tailwind" />

// Any page, no framework (works in Node too)
import { renderReport, mountReport } from "@fetch-hive/open-report";
const html = renderReport(answer, { kit: "bootstrap" });
mountReport(document.getElementById("answer"), answer, { kit: "plain" });
```

Your own look: a kit is a map of class names.

```ts
import { kits, renderReport } from "@fetch-hive/open-report";
renderReport(answer, { kit: { ...kits.tailwind, card: "rounded-3xl border p-2" } });
```

Your own components, per block type (React):

```tsx
<ReportCard report={answer} components={{ table: MyDataGrid }} />
```

Details: [Kits and components](docs/kits.md).

## Already have JSON?

Your agent or API returns its own JSON and you do not want to change it?
`fromJson()` turns any JSON, or a text answer, into a report with rules
alone: no AI, no cost, and the same input always gives the same card.

```ts
import { fromJson, renderReport } from "@fetch-hive/open-report";

const report = fromJson(output, { title: "Keyword ideas" });
const html = report ? renderReport(report, { kit: "tailwind" }) : null;
```

It returns `null` when a card would say less than the raw output. Details:
[Any JSON to a report](docs/from-json.md).

## The blocks

`score` · `highlight` · `stats` · `tally` · `meter` · `bars` · `table` · `list` · `doc` ·
`fields` · `note` · `action` · `group`

Every report has a `title`, a one-sentence `summary` (the answer, always shown
first) and `blocks`. A tone is `good`, `warn`, `bad` or `plain`: a meaning, not
a colour. Full reference: [The report language](docs/language.md).

## Playground

```bash
npm install && npm run build
npx esbuild dist/index.js --bundle --format=iife --global-name=OpenReport --outfile=examples/open-report.js
npx serve .   # then open /examples/playground.html
```

Paste a report, or any JSON, and see it checked (or turned into a report) and drawn in plain CSS, Tailwind and
Bootstrap side by side.

## Security

Every value in a report is treated as untrusted text. Report
vulnerabilities to tom@fetchhive.com. See `SECURITY.md`.

## Docs

- [The report language](docs/language.md)
- [Kits and components](docs/kits.md)
- [Any JSON to a report](docs/from-json.md)
- [JSON Schema](src/schema.json)
- [Contributing](CONTRIBUTING.md)
- [Governance](GOVERNANCE.md)

## Licence

Apache License 2.0. See `LICENSE` and `NOTICE`.
