# Agent Instructions

## Preserve the flat primary buttons

- Primary buttons (`.primary-action` in `app/globals.css`) are flat, with no gradient or glow. In light mode they are ink (`#1A1614`, white text, `#453D37` on hover), like the header's "Post a Job"; in dark mode they are white (`#EDEDED`, ink text `#0A0A0A`). The owner approved the dark-mode white on 2026-12-06 and the light-mode ink the same day; it replaced the sunset gradient (sun → coral → rose) of 2026-12-05. Change this appearance only when the user explicitly requests a button redesign.
- One primary action per view; secondary actions are white with a hairline border. Don't add colored glow shadows to primary buttons.
- The sunset gradient stays as an accent only: headline words (`.gradient-text`), the sunset ring on highlighted cards, badges and decorative washes. Performance, Lighthouse, and accessibility updates must preserve these; report contrast findings as follow-up work.
- Before deploying performance changes, verify that Browse jobs, Search jobs, and Apply still render as ink buttons on the job board in light mode; verify the same buttons on the live site after deployment.
- Exception (approved by the owner on 2026-12-04): the glaze arm of the design experiment (`docs/experiments.md`) shows glaze-gradient buttons, scoped to `:root[data-design="glaze"]`. Control visitors, and everyone outside the experiment, see the ink buttons. Check with `?design=control` and with no preview.
- Dark mode (approved by the owner on 2026-12-06): no gradients or glows. The sunset accents are flat coral `#FF9A8B`, and the grounds are neutral Geist black (`#0A0A0A` page, `#111111` surfaces). The overrides live in `:root[data-theme="dark"]` in `app/globals.css`. Shadow values live in `--ugc-shadow-*` because Tailwind bakes literal `@theme` shadows into its utilities.

## Landing the Plane (Session Completion)

**When ending a work session**, you MUST complete ALL steps below. Work is NOT complete until `git push` succeeds.

**MANDATORY WORKFLOW:**

1. **File issues for remaining work** - Use `list_todos` to review open items; create new todos for anything that needs follow-up
2. **Run quality gates** (if code changed) - Tests, linters, builds
3. **PUSH TO REMOTE** - This is MANDATORY:
   ```bash
   git pull --rebase
   git push
   git status  # MUST show "up to date with origin"
   ```
4. **Clean up** - Clear stashes, prune remote branches
5. **Verify** - All changes committed AND pushed
6. **Hand off** - Provide context for next session

**CRITICAL RULES:**
- Work is NOT complete until `git push` succeeds
- NEVER stop before pushing - that leaves work stranded locally
- NEVER say "ready to push when you are" - YOU must push
- If push fails, resolve and retry until it succeeds
