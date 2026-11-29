# Open Report

Public open source library (Apache 2.0, like Fetch-Hive/openapi-mcp). Rules for this repo:
- No secrets, internal hostnames, customer data or internal details in git. Test reports use made-up or public data only.
- No GitHub Actions. Run `npm test`, `npm run typecheck` and `npm run build` locally before pushing.
- No runtime dependencies. React is an optional peer.
- `src/schema.json` is the language. The checker (`src/validate.ts`) must agree with it (the tests check this with ajv).
- HTML and React draw the same tree (`src/tree.ts`); the tests check they write the same markup.
- Plain words in docs and messages. No long dashes.
