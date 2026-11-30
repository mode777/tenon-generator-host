# Project memory

Recurring, project-wide lessons only. Not a session log.

- When the execution import map changes, regenerate the execution-realm CSP SHA-256 in `SPEC.md` §§7.3 and 10.2 and the response header; `script-src 'self' blob:` alone blocks the inline map. Evidence: `spikes/m0/report.md`, D-14.
