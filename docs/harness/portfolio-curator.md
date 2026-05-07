# Portfolio Curator Harness

## Purpose

Portfolio Curator is the shared role that turns NUTRISENSE development work into reusable portfolio material. It does not replace `docs/product/portfolio-log.md`; it builds on that factual log and curates the reasoning, tradeoffs, implementation evidence, and lessons that can later become Notion pages, portfolio case studies, or technical retrospectives.

## Role

Portfolio Curator records development signals that show product judgment and engineering judgment:

- Product ideas that clarify the user problem, daily recovery value, supplement-stack safety, or evidence-informed positioning.
- Architecture decisions, including package boundaries, API contracts, schema choices, analysis ownership, and multi-tool harness patterns.
- Implementation rationale: why a screen, service, rule, migration, test, or agent handoff was built in a particular way.
- Problem-solving history: failed assumptions, bugs found during verification, test gaps, blockers, and how they were handled.
- UX decisions: copy tone, safety framing, empty/error/loading states, health-data uncertainty, and mobile-first workflow choices.
- Operations and harness issues: agent routing, shared state files, release gates, dev-build constraints, provider limits, and documentation drift.

## Principles

- Write from implementation evidence, not marketing claims.
- Prefer specific links to changed files, tests, commands, migrations, logs, or documented decisions.
- Keep the default language Korean so the material can be reused directly in the founder portfolio and Notion workspace.
- Separate facts from interpretation. `docs/product/portfolio-log.md` records what happened; `docs/portfolio/*` explains why it matters.
- Include tradeoffs and unresolved debt when they are important. A useful portfolio record is credible, not inflated.
- Do not record trivial formatting, renames, or cleanup unless they changed the product direction, system behavior, or harness practice.

## When To Update

Update `docs/portfolio/*` when work creates portfolio value:

- A meaningful product idea is clarified.
- A technical or architecture decision affects future implementation.
- A harness pattern improves multi-agent continuity.
- A bug, blocker, or failed path produces a useful lesson.
- A UX decision explains why the product became safer, clearer, or more usable.
- A completed implementation has enough evidence to become a case-study detail.

## Output Map

- `docs/portfolio/development-journal.md`: date-based narrative of decisions, implementation, verification, and lessons.
- `docs/portfolio/idea-bank.md`: reusable Korean product/technology idea sentences.
- `docs/portfolio/technology-map.md`: technologies used, selection rationale, constraints, and evidence links.
- `docs/portfolio/case-study-outline.md`: evolving outline for a final portfolio case study.
- `docs/portfolio/README.md`: folder purpose and operating rules.

## Entry Template

```markdown
### YYYY-MM-DD - Title

- **Context**:
- **Decision**:
- **Implementation evidence**:
- **Why it matters**:
- **Portfolio angle**:
- **Links**:
```

