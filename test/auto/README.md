# Test outputs for fromJson()

`golden.json` holds outputs and the results the original rule engine (Ruby,
in Fetch Hive) gives for them: the shape, the layout and the finished report.
`golden.test.ts` checks this library gives the same at every stage.

- `out_*`: made-up outputs written for the engine's own tests.
- `syn_*`: generated outputs (seeded, so always the same).
- `api_*`: real responses from free public APIs, saved once: DummyJSON and
  JSONPlaceholder (fake data), USGS earthquakes, World Bank, npm, PyPI,
  crates.io, Open Library, Frankfurter, REST Countries, Open-Meteo, Art
  Institute of Chicago, The Met, Nobel Prize, openFDA, Data USA, OpenAlex,
  Crossref, ROR, Wikidata, Nager.Date, Zippopotam, and a few small fun APIs.
  Each belongs to its provider and is used here only as test data.

`GOLDEN=path npx vitest run test/auto` adds a private set kept outside git.
