# Any JSON to a report

`fromJson()` turns any JSON, or a text answer, into an Open Report. It uses
rules alone: no AI, no network, and the same input always gives the same
report. Use it when your agent or API already returns its own JSON and you
do not want to change it.

```ts
import { fromJson } from "@fetch-hive/open-report";

const report = fromJson(output, { title: "Keyword ideas" });
if (report) renderReport(report, { kit: "tailwind" });
```

`output` can be a value or a string. A string that holds JSON, as a whole or
in a fenced code block, is read as that JSON. Any other string is read as a
written answer.

It returns `null` when a report would say less than the raw output. Show the
output as it is in that case. This happens for:

- an empty output, or one that is only files or pictures;
- a time series (draw it as a line chart instead);
- a lone value, or JSON too deep to lay out.

## What it does

1. **Reads the shape.** It looks at what is where and what type it is: lists
   of records, numbers, short labels that repeat, dates, links, long text.
2. **Lays it out.** Each field gets a role by its type and its name. A number
   at the top is a stat, a list of records is a table, a short value that
   repeats is a category, a long text is a written section.
3. **Checks the layout against the data.** A block whose field is missing or
   the wrong type is dropped, and a column that is mostly empty is hidden.
   Numbers that do not add up (followers, domain authority, height) get no total.
4. **Writes the card.** The summary is the output's own summary field, the
   first sentence of a text answer, or a sentence made from the data: the top
   pick of a ranked list ("Highest score: Acme (92). 12 companies in all.") or
   what a check found ("2 failed and 5 warnings in 33 checks. First to fix:
   Title tag."). Never a sentence made up by a model. A ranked list leads
   with its top pick as a `highlight`, and a list of check results shows what
   failed first, then the warnings. A failed or skipped run leads with the
   reason it gives ("Failed: The link has expired."). Numbers, a score out of 100, counts by
   category, the main table and next steps go on the card; the rest goes
   under "Show more". A table or list only one or two rows too long is shown
   whole. A column with the same value on every row is left out, and yes or
   no flags such as "Is verified" move to the end.

Labels come only from field names (`share_of_voice` becomes "Share of
voice"). Values are never turned into labels or instructions.

## The layout on its own

`layoutFor(output)` returns the checked layout before the card is written:
which blocks fit, and where in the output each one reads its data. It is
useful if you want to draw the output your own way.

```ts
import { layoutFor } from "@fetch-hive/open-report";

const { status, spec } = layoutFor(output);
// status: "ready" | "plain" | "empty" | "not_applicable" | "too_large"
```

## Tested

The rules are a port of the engine behind Fetch Hive's automatic reports.
The tests run both on 341 outputs (made-up ones and real responses from public APIs) and check every stage (shape,
layout and finished card) gives the same result, and that every card passes
`validate()`. Two small known differences:

- JavaScript puts object keys that look like whole numbers (`"0"`, `"2024"`)
  first, so such a field can move up a list.
- A tiny decimal such as 0.0001 is written "0", not "0.0".
