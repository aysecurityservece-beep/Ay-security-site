# AY Security – notes for developers and AI sessions

Full handoff doc (architecture, data model, flows, settings, open items):
https://claude.ai/artifact/SeSCbjTkNhaa9toWmqwZxB

- Static site in `public/` + one API in `netlify/functions/api.mjs`, data in Netlify Blobs. No build step.
- Deploy = push to `main` (Netlify auto-deploys, ~15 credits each). Keep `work` equal to `main`.
- Multi-company: `/t/<slug>/...`, data keys prefixed `t/<slug>/` (see `netlify/lib/core.mjs`).
- Office and technician UI are Hebrew (RTL); customer-facing texts are English.
- Before every push: run the suites in `tests/` (`node tests/server.mjs` then `node tests/e2e.js`, etc.; see the doc for order).
- Owner works from a phone only. Finish one feature fully (code, tests, deploy) before the next.
