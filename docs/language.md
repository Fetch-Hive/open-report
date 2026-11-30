# The report language

A report is one answer with every value already filled in, ready to draw. It
says what each thing means (a score, a tally, a tone) and never how it looks,
so any UI kit can draw it. The full rules are in [`src/schema.json`](../src/schema.json)
(JSON Schema, keywords shared by draft-04 and draft-07).

## The report

| Field | Required | Means |
| --- | --- | --- |
| `version` | yes | Always `2` |
| `title` | yes | What the report is about |
| `summary` | yes | The answer in one sentence. Always shown first. Never empty. |
| `blocks` | yes | The body, top to bottom |
| `kind` | no | A hint: `written_piece`, `shortlist`, `check`, `numbers`, `record` or `receipt` |
| `more` | no | `{ label, blocks }`: blocks folded behind one line, such as "Show every lead" |
| `sources` | no | `[{ title?, url }]`: the addresses a `doc` block quotes, numbered from 1 |
| `source` | no | `{ name?, type?, cost?, ran_at? }`: what made the report, its cost and when it ran |

## The blocks

| Block | Means | Fields |
| --- | --- | --- |
| `score` | One number out of a maximum, such as 70 / 100 | `label`, `value`, `max?` (100) |
| `highlight` | The one thing to see first, such as the top pick of a shortlist | `label?`, `title`, `value?`, `sub?`, `tone?`, `facts?: [{ label, value }]` (up to 4) |
| `stats` | Up to three headline numbers | `items: [{ label, value, change?, tone? }]` |
| `tally` | Counts by tone, such as 16 passed, 7 warnings, 2 failed | `title?`, `items: [{ label, value, tone }]` |
| `meter` | One share of a whole, such as 1,026 of 1,124 | `label`, `value`, `of`, `text?` |
| `bars` | A short ranked list of numbers | `title?`, `items: [{ label, value, text? }]` |
| `table` | Columns and rows | `title?`, `columns`, `rows`; a cell is a text or `{ text, sub?, tone? }` |
| `list` | Short texts, such as next steps | `title?`, `tone?`, `items` |
| `doc` | A written piece in headed sections | `title?`, `sections: [{ heading?, text, sources? }]` |
| `fields` | Label and value pairs | `title?`, `items: [{ label, value }]` |
| `note` | What was not found or is still needed | `label`, `text`, `tone?` (warn) |
| `action` | Something done in another app | `title`, `detail?`, `link?: { label, url }` |
| `group` | Blocks side by side | `blocks` |

Any block can have an `id`. A block under `more` with `replaces` set to that id
is the same block in full: when the fold opens, it is drawn in place of the
short one, so a table grows where it stands and nothing is shown twice.

## Layout

A report can set `layout` to say what kind of card it is. A reader then puts
the blocks that lead that kind first and keeps the rest in their order:

| `layout` | Leads with |
| --- | --- |
| `ranking` | `highlight` |
| `check` | `score`, `tally` |
| `numbers` | `stats` |
| `document` | `doc` |
| `record` | `fields` |

Left out, the card keeps the order of `blocks`. `laidOut(report)` gives the
blocks in the order both renderers draw them.

## Tones

`good`, `warn`, `bad` and `plain` say what a value means. Each kit decides the
colour. Anything else is read as `plain`.

## What every reader does

These rules hold in both renderers and should hold in yours:

- **Text is text.** No value is ever turned into markup.
- **Links.** A bare `http` or `https` address, or a markdown link
  `[label](https://...)`, becomes a link that opens in a new tab. It shows the
  short address (no `https://`, no `www.`, cut at 60 letters). Any other scheme
  stays plain text.
- **Direction.** Every text sets `dir="auto"`, so Arabic and Hebrew read right
  to left inside an English card.
- **Long words.** A word of 28 letters or more (an address, an id) may break
  anywhere, so it never pushes a table off the card.
- **Unknown blocks are skipped**, so a newer report still draws in an older page.
- **Stats** show at most three items.
- **Phones.** A table with four or more columns, or three with a long text
  outside the first column, turns each row into a small card on a narrow card:
  the first column as its heading, every other cell as label and value.
- **Sources.** A `doc` section's numbers link to `sources`, which are listed at
  the end of the card (inside the fold when there is one).

## Versioning

Adding an optional field or a new block type keeps `version: 2`, because
readers skip what they do not know. Removing a field or changing what it means
needs a new version.
