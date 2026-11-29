# Security Policy

## Reporting a vulnerability

Email **tom@fetchhive.com**. Do not open a public GitHub issue for
security reports.

We aim to acknowledge reports within 5 business days and to ship a fix or
mitigation within 90 days of a confirmed vulnerability, following coordinated
disclosure.

## Scope

This repository is the Open Report library (`@fetch-hive/open-report`): the
report schema, the checker, and the HTML and React renderers.

Reports often hold text written by an AI agent or copied from the web, so the
renderers treat every value as untrusted. In scope:

- Report text that becomes markup or runs script (HTML injection, XSS)
- A link with a scheme other than `http` or `https` (`javascript:`, `data:`)
- A report that makes a renderer hang or crash the page
- A report that passes `validate()` but breaks the JSON Schema rules, or the reverse

Please include:

- Affected version / commit
- The report JSON that shows it
- The renderer (HTML or React) and the kit
- Impact

Out of scope: a custom kit or a custom React block component of your own that
renders text unsafely.
