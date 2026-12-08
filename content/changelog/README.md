# Changelog

One file per week, named after that week's Monday (`2026-11-30.md` covers Mon Nov 30 to Sun Dec 6). Published at
`/changelog` and sent once a month to the email lists (`lib/changelog/`, `docs/changelog.md`).

```md
---
week: 2026-11-30
---

## For creators

- **Short title.** One or two sentences on what changed and why it helps. [Optional link](/path)

## For brands

- **Short title.** ...
```

Rules (also in `.claude/changelog-prompt.md`, which drafts these from merged PRs):
- Only changes people can see or use. No infrastructure, refactors, tests, deploys or analytics plumbing.
- Write for the reader: what they can do now, not how it was built. No PR numbers or code names.
- A section may be left out when nothing changed for that audience.
- Only `**bold**` titles, `[links](/path)` and plain text are rendered. Links are site paths or https URLs.
