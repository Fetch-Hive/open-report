# Kits and components

## Kits

A kit is the class names each part of a card gets. Three come with the library:

| Kit | For | Styles |
| --- | --- | --- |
| `plain` | Your own CSS | Import `@fetch-hive/open-report/plain.css` and change its variables |
| `tailwind` | Tailwind CSS v4 | Your Tailwind build (add the library to your content sources) |
| `bootstrap` | Bootstrap 5.3 | Your Bootstrap CSS |

```ts
renderReport(report, { kit: "tailwind" });
<ReportCard report={report} kit="bootstrap" />
```

Make your own by changing any key of an existing kit:

```ts
import { kits } from "@fetch-hive/open-report";

const myKit = {
  ...kits.tailwind,
  card: "rounded-3xl border border-zinc-200 bg-white",
  tone: { ...kits.tailwind.tone, good: "bg-emerald-100 text-emerald-900" },
};
```

The keys and what they style are listed in [`src/kits.ts`](../src/kits.ts).
`tone`, `fill` and `noteTone` map each tone (`good`, `warn`, `bad`, `plain`) to
the classes for a pill, a filled bar or dot, and a note box.

Every card also carries a small fixed `<style>` for the phone table layout and
the fold swap. It is scoped to `[data-rv-card]` and does not depend on the kit.

### Tailwind

Tailwind only generates the classes it finds in your sources. Add the library:

```css
@import "tailwindcss";
@source "../node_modules/@fetch-hive/open-report/dist";
```

## Your own React components

Draw some block types with your own components and keep the rest:

```tsx
import { ReportCard, type BlockComponent } from "@fetch-hive/open-report/react";
import type { TableBlock } from "@fetch-hive/open-report";

const MyTable: BlockComponent<TableBlock> = ({ block }) => (
  <MyDataGrid columns={block.columns} rows={block.rows} />
);

<ReportCard report={report} components={{ table: MyTable }} />
```

Your component gets the block and the kit. Keep the text rules from
[the language](language.md#what-every-reader-does): your component is
responsible for drawing report text safely.

## Without React or the browser

`renderReport` returns an HTML string and works in Node, so you can draw a
report into an email, a PDF or a static page. `drawReport` returns the tree
both renderers use, if you want to write a renderer for another framework.
