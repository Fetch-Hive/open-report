# Governance

## Maintainers

Fetch Hive maintains this project. Reviews land through GitHub pull requests
on `Fetch-Hive/open-report`.

## Cadence

Maintainers review the issue and PR backlog at least monthly. Security
fixes can ship as patch releases on the same day.

## Versioning

This project follows Semantic Versioning.

- **0.x**: the JavaScript API may change with minor bumps. Document breaking
  changes in the release notes.
- **1.0+**: the exported functions, the React props and the kit keys follow
  semver.

The report format has its own `version` field (today `2`). Adding an optional
field or a new block type keeps the version, because readers skip what they do
not know. Removing or changing the meaning of a field needs a new report
version.

## Licence

Apache License 2.0. See `LICENSE` and `NOTICE`.
