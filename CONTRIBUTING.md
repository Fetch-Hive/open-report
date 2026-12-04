# Contributing

## Developer Certificate of Origin

By contributing, you agree to the [Developer Certificate of Origin](https://developercertificate.org/)
(DCO). Sign each commit with `Signed-off-by: Your Name <you@example.com>`
(`git commit -s`).

## Build and test

```bash
npm install
npm run typecheck
npm test
npm run build
```

The tests check that `validate()` agrees with `src/schema.json` (through ajv),
that every test report is valid, and that the HTML and React renderers write
the same markup in every kit.

## Test reports

Test reports live in `test/reports.json`. Add a report when you add or change
a block, a kit or a rule. Test outputs for `fromJson()` live in
`test/auto/golden.json` (see `test/auto/README.md`). Use made-up or public data
only: no customer data, no private URLs, no API keys.

## Pull requests

- This repository is the report language, its renderers and `fromJson()`. The
  hosted Fetch Hive app is out of scope.
- A change to the `fromJson()` rules needs a test output that shows it.
- The report says what things mean, never how they look. Do not add colours,
  sizes or layout to the schema; add them to a kit.
- A new block type needs: the schema, the TypeScript type, the drawing in
  `src/tree.ts`, all three kits, and at least one test report.
- No runtime dependencies. React stays an optional peer.
- Do not weaken the text rules: report text never becomes markup, and only
  `http` and `https` addresses become links.
