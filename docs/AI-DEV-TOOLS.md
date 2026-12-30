# AI development tools

These are **coding-agent tools**, not storefront runtime libraries. They belong in the repository's agent/tooling workflow; do not import them into the public storefront JavaScript bundle.

## Reviewed repositories

| Tool | Upstream | Intended use in StrDustShop | Guardrail |
|---|---|---|---|
| Ponytail | https://github.com/DietrichGebert/ponytail | Keep AI-generated code focused; review changes for unnecessary code, missing tests, security and performance issues. | Do not optimize for fewer lines at the expense of validation, security, accessibility or tests. |
| Hallmark | https://github.com/nutlope/hallmark | Design skill for new pages and explicitly requested redesigns; browser-based visual quality checks. | Do not run a wholesale redesign on the existing storefront by default. Preserve the approved dark luxury design system. |
| Impeccable | https://github.com/pbakaus/impeccable | Targeted UI critique, accessibility/responsive/performance audit, and polish of existing components. | Prefer this for existing UI; preserve product content, checkout wiring, responsive behavior and current design tokens. |
| Graphify | https://github.com/Graphify-Labs/graphify | Build a local knowledge graph of the codebase to trace page, API, Firebase and workflow relationships. | Generated graph output is analysis artefact only; do not deploy it or commit large generated outputs unless explicitly needed. |

## Install into a coding-agent environment

Run from the repository root in a supported coding-agent terminal:

```bash
npx skills add DietrichGebert/ponytail
npx skills add nutlope/hallmark
npx impeccable install
uv tool install graphifyy
graphify install --project --platform codex
```

The commands are opt-in. They install agent skills/tooling, not storefront dependencies. Graphify requires Python 3.11.5–3.14 and uv (or pipx); the project-scoped Codex install writes its skill and supporting references under `.agents/skills/`.

## Recommended workflow

1. Use Graphify when exploring architecture or tracing a cross-file feature.
2. Use Ponytail when planning or reviewing code changes.
3. Use Impeccable for focused review of existing storefront/admin UI.
4. Use Hallmark only when explicitly designing a new page or when a Hallmark redesign is specifically requested.

## Storefront invariants

- Do not change existing product prices or inventory unless explicitly requested.
- Do not change Firebase authentication, Firestore data/rules, checkout/order behavior or payment integrations as part of a visual/tooling task.
- Do not add these tools to production `dependencies` or ship their code to visitors.
- Keep StrDustShop's approved Obsidian Black / Forest Green / Pearl White visual direction.
- Run existing checks and the Playwright smoke suite after relevant changes.
- Review generated diffs before merging; no tool is authorized to auto-merge or deploy changes.

## Licensing

Upstream repositories identify these licenses: Ponytail — MIT; Hallmark — MIT; Impeccable — Apache-2.0; Graphify — mixed licensing (repository reports Apache-2.0 and MIT). If copying source files into this repository, retain the relevant license and attribution notices. The install commands above fetch tools from their upstream projects rather than vendoring their source here.
