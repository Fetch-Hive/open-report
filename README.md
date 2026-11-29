# Open Report

Turn any agent answer into a clean report card in your own UI. By [Fetch Hive](https://fetchhive.com).

A report is a small JSON object that says what an answer **means**: a score out of 100, three headline numbers, a table, a short list of next steps, a note about what was missing. It never says how anything looks. Your page draws it with your own design: plain CSS, Tailwind, Bootstrap, React, or your own components.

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
    { "type": "list", "title": "What to do next", "items": ["Ask the 12 sites that link to your old domain to update the link."] }
  ]
}
```

- **No AI needed to draw it.** The same answer always gives the same card, for free. Your agent only has to fill in the JSON, and the schema works as a structured output format for OpenAI, Claude and others.
- **Safe.** Text is never turned into markup. Only http and https addresses become links.
- **Made for real answers.** Tested on 69 real-world reports in three UI kits, on desktop and phone. Wide tables turn into one small card per row on a phone.
- **No dependencies.** React is optional.

## Install

```sh
npm install @fetch-hive/open-report
```

## Use it

### 1. Check an answer

```ts
import { validate } from "@fetch-hive/open-report";

const problems = validate(answer);
// [] when it is fine, or [{ path: "blocks[1].rows", message: "must be an array, not string" }]
```

### 2. Draw it

**React**

```tsx
import { ReportCard } from "@fetch-hive/open-report/react";
import "@fetch-hive/open-report/plain.css"; // or use kit="tailwind" / kit="bootstrap"

<ReportCard report={answer} />
<ReportCard report={answer} kit="tailwind" />
```

**Any page, no framework**

```ts
import { renderReport, mountReport } from "@fetch-hive/open-report";

const html = renderReport(answer, { kit: "bootstrap" }); // a string, works in Node too
mountReport(document.getElementById("answer"), answer, { kit: "tailwind" });
```

**Your own look.** A kit is a map of class names. Start from one and change what you like:

```ts
import { kits, renderReport } from "@fetch-hive/open-report";

renderReport(answer, { kit: { ...kits.tailwind, card: "rounded-3xl border p-2" } });
```

**Your own components** (React). Draw some block types yourself and keep the rest:

```tsx
<ReportCard report={answer} components={{ table: MyDataGrid }} />
```

### 3. Have your agent write it

Pass the schema as the agent's output format, so every answer comes back ready to draw.

```ts
import { schema } from "@fetch-hive/open-report";

// OpenAI Responses API
const response = await openai.responses.create({
  model: "gpt-5",
  input: "Check example.com for broken links and report what you found.",
  text: { format: { type: "json_schema", name: "report", schema } },
});
```

## The blocks

| Block | Means |
| --- | --- |
| `score` | One number out of a maximum, such as 70 / 100 |
| `stats` | Up to three headline numbers, each with an optional change and tone |
| `tally` | Counts by tone, such as 16 passed, 7 warnings, 2 failed |
| `meter` | One share of a whole, such as 1,026 of 1,124 |
| `bars` | A short ranked list of numbers |
| `table` | Columns and rows; a cell can have a second line and a tone |
| `list` | A list of short texts, such as next steps |
| `doc` | A written piece in headed sections, with numbered sources |
| `fields` | Label and value pairs |
| `note` | What was not found or is still needed |
| `action` | Something that was done in another app, with a link |
| `group` | Blocks side by side |

Every report has a `title`, a one-sentence `summary` (the answer, always shown first) and `blocks`. Optional: `more` (blocks folded behind one line), `sources` (the addresses a `doc` quotes by number) and `source` (what made it, its cost and when it ran). A tone is one of `good`, `warn`, `bad` or `plain`: a meaning, not a colour.

The full rules are in [`schema.json`](src/schema.json) (JSON Schema, draft-04 and draft-07 compatible). A reader skips a block type it does not know, so newer answers still draw in older pages.

## Contributing

```sh
npm install
npm test        # the checker against the JSON Schema, HTML and React drawing the same card, safety
npm run typecheck
npm run build
```

## Licence

MIT. Made by [Fetch Hive](https://fetchhive.com), where every workflow and agent answer is drawn as an Open Report card automatically.
