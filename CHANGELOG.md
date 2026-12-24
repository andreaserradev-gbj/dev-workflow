# Changelog

All notable changes to this project should be documented in this file.

<!-- LOCAL-RELEASES-START -->

## v1.47.0 - 2026-12-24

### Added

- **`/dev-explain-code` — show and explain code in the Herdr desktop Neovim sidebar.** Optional, script-free helper skill for Herdr desktop users running [herdr-nvim](https://github.com/ChmaraX/herdr-nvim). Triggers only on explicit editor/sidebar requests ("show me that in nvim") or `/dev-explain-code [file:line ref or question]`, verifies the cited file stays inside the project root, opens it via `herdr-nvim open --no-focus <abs-path>:<line>` without stealing focus, and keeps the explanation in chat (falling back cleanly to inline prose when `herdr-nvim` is absent).

## v1.46.0 - 2026-12-10

### Changed

- **Core architecture deepening across `dev-workflow-core`, `dev-workflow-cli`, `dev-dashboard`, and `dev-dashboard-tui`.**
  - **Config seam relocation & CLI bundle hygiene**: Moved `watchConfig` (`chokidar`) into `watcher.ts` (fixing its eager `CONFIG_PATH` default to lazy `getConfigPath()` and normalizing `scanDirs` before `expandHome`), quarantined server-only CLI/network flags (`parseCliArgs`, `loadConfig`, `validateScanDirs`, `'0.0.0.0'`, `DEV_DASHBOARD_HOST`) into `server-config.ts` on `dev-workflow-core/live`, merged `scan-dirs.ts` into chokidar-free `config.ts` on the main barrel (`.`), unified `~/.dev-wiki` defaults (`expandWikiDir`/`resolveWikiDir`) and per-platform `terminal` patch merging in `updateConfig`, and added an automated CLI bundle-hygiene gate in `tests/test-scripts.sh`.
  - **`LivePortfolio` deepening & pass-through deletion**: Consolidated initial scanning, sorted `DashboardState`, `.dev/` watching, optional `watchConfig` reload, 5-minute sleep/wake diffing rescans, and dead-project pruning into `LivePortfolio` on `dev-workflow-core/live`; moved pure `sortProjects` (with `localeCompare` tie-breakers and `Number.isFinite` date guard) to `scanner.ts` on `.`; wired both the dashboard server (with a server-local terminal cache) and the TUI (with opt-in live `watchConfig` reload when `--scan` is omitted) to `LivePortfolio`; deleted all 5 dashboard server pass-through files plus audited duplicate parser/scanner tests and orphaned fixtures, ratcheting `KNIP_BASELINE_ISSUES` from `14` down to `7`.
  - **Single-pass `inspectFeature`**: Consolidated `parseFeature`, `buildFeatureDetail`, `progress-summary`, `gate-check`, and `resume-context` onto a single-pass `inspectFeature` module (at most one `readdir` and one read per markdown file, eliminating up to 3× redundant sub-PRD reads per feature), locked behind pre-refactor golden `--json` characterization tests and cross-surface parity tests.

### Fixed

- **CLI `gate-check` and `progress-summary` drift**: `gate-check` now detects ranged master-plan sub-PRDs, surfaces sub-PRD parse warnings (capped at 20), and reports `allComplete: false` when additive-extension sub-PRDs still have pending steps; `progress-summary` includes additive-extension sub-PRD progress and applies `countsAuthoritative: false` suppression on redundant-hybrid sub-PRDs (while excluding additive-extension sub-PRDs).
- **Three latent `watcher.ts` bugs**: `.dev` discovery now reuses `buildGlobPatterns` and ignores `**/.dev-archive/**`; startup `knownFeatures` seeding preserves the `archived` flag; rescan cleanup matches stored metadata directly instead of calling `parsePath(key)`.

## v1.45.1 - 2026-12-08

### Changed

- **`/hc-watch` — audit worker output and diffs instead of re-running passing checks.** Stopped re-running verification commands whose passing output is already visible in `hc read`, eliminating duplicated test/build time during supervision. The loop now skims worker progress on `hc wait` timeouts to spot stalls or mid-turn drift, audits visible command output alongside `git status` and `git diff` for scope drift, bugs, or stale checks, runs a targeted check itself only when evidence is missing, truncated, stale, or contradicted, and reviews the full phase diff before requesting the local commit at the phase gate.

## v1.45.0 - 2026-12-07

### Added

- **`/hc-watch` — watch and coordinate a Herdr desktop (`herdr-core` / `hc`) worker agent.** Optional, script-free helper skill for supervising a coding agent running in a Herdr desktop terminal against a `dev-plan` directory (`.dev/<feature>/`) or any plan file. Operates as a read-only coordinator: confirms `hc` reports a recognized agent state, waits via `hc wait`, independently runs each step's verification command in `<repo>`, gates outbound replies through an explicit Approval Gate (including optional relay-only mode), and reviews the phase diff against the plan before reporting back. Distinct from `/dev-orchestrator`, which remains in-session and herdr-free.

## v1.44.0 - 2026-10-22

### Changed

- **TUI: responsive layout with a fixed-width detail pane.** The detail pane collapsed to a one-character column on narrow terminals: it was the only elastic column (`flexGrow={1} flexBasis={0}`, no `minWidth`), so Yoga gave it whatever was left — zero once the rail and list floors were subtracted — and its prose re-wrapped one character per line. A new pure resolver (`tools/dev-dashboard-tui/src/layout.ts`) turns `stdout.columns` into an explicit layout, and the shell passes widths down instead of leaning on flex shrink. The detail holds **60 columns** the whole way down and only takes the viewport width below 60; the other panes give way first — the rail narrows 28 → 16 below 134 columns and disappears below 116, the list absorbs the surplus on wide terminals and narrows below that, and below 76 columns a one-line feature strip (`‹ previous › selected`) replaces the list so the feature stays navigable. Every breakpoint is unit-tested against the resolver, and the rendered pane widths are asserted at eight terminal widths through a new `renderAtWidth` harness (ink's own `render()` on a fake TTY — `ink-testing-library` hard-codes 100 columns).

- **TUI: Phases moves to the top of the detail pane.** The phase list — the information read first — sat below Next Action, Decisions and Blockers in one scrolling body. It now renders directly under the name/status header, and the order (Phases → Next Action → Decisions → Blockers → Sub-PRDs → Session History) is pinned by an `indexOf` assertion. A checkpoint-only feature still renders no Phases section.

- **TUI: keyboard focus follows the visible panes.** Hiding the rail previously would have stranded the focus on an unrendered pane and silently swallowed `j`/`k`. `useNavigation` now takes the layout's `showRail`, restricts `h`/`l` to the visible panes, re-clamps the focus when a resize removes the focused pane, and branches on the clamped focus inside the key handler. Below 76 columns a compact feature row drops the progress bar and counts (keeping marker + status dot + name), the pill and help rows clip instead of spilling past the terminal edge, and the help bar swaps to a short variant below 85 columns so the keys stay readable.

## v1.43.0 - 2026-10-14

### Changed

- **`/dev-orchestrator` rewritten: Herdr per-step delegation → whole-feature in-session runner.** One agent session now executes every phase of a checkpointed feature end-to-end instead of spawning a fresh Herdr worker per PRD step. The per-step design paid pane + session startup per spawn and each worker was amnesiac by construction; Herdr imposed none of it (one `agent start` is a persistent session), so the protocol, not the tool, was the defect. The Herdr protocol is deleted entirely — `HERDR_ENV` gating, the degraded dev-resume duplicate, the worker/pane loop, and permission triage are gone; git history and the archived PRD keep it. The session now re-derives position from `resume-context` plus a direct `checkpoint.md` read, executes steps under embedded lane rules (fix reversible / pick-and-log local preference / page on the rest), ticks each marker only on the verification it ran itself, and at every gate delivers a recap (impact, choices with forks, evidence file:line + test names, gaps), writes a checkpoint with the decision trail via `checkpoint-write`, and auto-continues to the next phase without asking. Paging contract: verification failing with no fix after one attempt (the same repair failing twice = stop), architectural preference calls, external/irreversible actions, missing key files, drifted branch. The skill's name, scripts, and CLI surface are unchanged; `allowed-tools` gains `Edit`/`Write`. `gate-check`'s shipped `GATE_CONTRACT` string stays shared and consumer-agnostic: recap → checkpoint-write → continue, auto-continue for whole-feature runs and ask-and-wait for step-level runs (`dev-resume`), and `gate-check` now surfaces PRD parse warnings — an optional `warnings` field in the `--json` payload plus `WARNING:` lines in text output, present only when rows carry unreadable status markers. A new no-herdr guard in `tests/test-scripts.sh` (targeting the skill's hand-written files — `SKILL.md` + `scripts/*.sh`, not the derived bundle copies; FAILs when `SKILL.md` is missing) pins herdr-independence, observed failing before first trusted pass; README, Codex docs, and CLAUDE.md describe the new behavior; suite at 50 passed / 0 failed.

## v1.42.1 - 2026-10-14

### Fixed

- **Dashboard: sanitize all rendered markdown (Socket `gptAnomaly`).** `tools/dev-dashboard` rendered PRD-adjacent text (checkpoint `nextAction`, decisions, blockers) to `dangerouslySetInnerHTML` through `marked` with no sanitizer, so raw HTML, event handlers, and `javascript:`/`data:` URLs from `.dev/` content executed in the dashboard page. `markdown.ts` now runs DOMPurify (defaults + `http(s)`/`mailto`/relative URI allowlist) on both `render` and `renderInline`; link text survives, schemes are stripped inert. Covered by new XSS-vector tests in `test/markdown.test.ts` (jsdom).

### Changed

- **CLI bundle ships unminified.** `bin/dev-workflow.cjs` and per-skill copies are esbuild-bundled with `minify: false` (184KB → 416KB): the skills.sh Gen Agent Trust Hub scanner flagged the minified artifact as OBFUSCATION (MEDIUM on dev-plan/dev-resume). Behavior unchanged; all 133 CLI tests and the 49-script suite pass.
- **Stale skills.sh findings no longer trip the audit gate.** `scripts/check-skills-audit.sh` `--fail-on` now excludes findings older than `STALE_DAYS` (7) from the triggered-alert computation — a stale risk level describes an artifact no longer in the repo; fresh scans follow every release. Stale rows remain visible with their `[STALE]` marker.
- **Added `SECURITY.md`** documenting the trust model: `.dev/` markdown is untrusted data, dashboard rendering is sanitized, process launches are `execFile` arg-arrays, and which scanner categories are inherent to the product shape.

## v1.42.0 - 2026-10-14

### Added

- **`/dev-orchestrator` — run one PRD phase by delegation in Herdr.** A coordinator agent skill for work inside a Herdr pane: it resumes the feature checkpoint, transcribes the current phase's PRD steps into worker briefs (step text, verification commands, required report shape — inlined, so worktree workers don't need the gitignored PRD), launches one worker at a time (`herdr agent start --kind omp` in a split pane), and gates each step's marker tick on the named verification evidence in the worker's report. Missing or ambiguous evidence leaves the marker ⬜ and pages the user; permission prompts are triaged in-task only when plainly non-destructive, with pushes, PRs, destructive ops, and trust screens always paged. At the phase gate it delivers a recap (impact, choices with forks, evidence, gaps) and asks before continuing. Outside Herdr (`HERDR_ENV` unset) the skill is inert and degrades to plain `/dev-resume` behavior, so it ships safely to environments without Herdr. Sequential Tier 0: no plugin manifest, parallel workers, or ticker wakeups (deferred).

## v1.41.0 - 2026-10-07

### Added

- **`gate-check` carries the gate contract in its output.** Skills consume gate state mechanically, but the expected stop behavior — recap first (impact, choices, evidence, gaps), then the continue-or-checkpoint question, external actions left to the user — previously lived only in the conversation, so an autonomous phase run could reach the gate without delivering the owner-facing recap. The contract now travels with the state: a `gateContract` field in the `--json` payload and a line in text output, present only when `atGate` is true, so payloads for every other state keep their existing shape.

## v1.40.0 - 2026-07-28

### Fixed

- **A step whose status glyph isn't one of the known markers no longer vanishes from progress counts.** `dev-workflow-core` decided whether a PRD line or sub-PRD table row was a step by whitelisting the glyph in its status slot (`⬜ ✅ ⏭️ ⛔ ⏹️`). Any other glyph — `⚠️`, `🚧`, an empty cell, a cell holding prose — made the row invisible rather than unknown, dropping it from *both* the numerator and the denominator: a 10-step sub-PRD carrying one `⚠️` reported `9/9` and a status of `complete`, silently, with the phase reading as finished. Step recognition is now structural and separate from status classification, in a single module (`glyphs.ts`) that the parser and writer both route through. A numbered or bulleted line is a step when an **emoji token** occupies the marker slot; a table row is a step when its *shape* says so — a step ID cell plus the column layout — whatever the status cell holds. An unrecognized marker counts toward `total`, never toward `done`, and raises a warning naming the file, the step, and the glyph. The same defect existed in the master-plan inline form, which the original report didn't cover; both forms are fixed. New `glyphs.test.ts` plus `subprd-unknown-glyph`, `subprd-empty-status-cell`, `master-unknown-glyph` and `master-hybrid-unknown-glyph` fixtures; all three bundles rebuilt.
- **Sub-PRD counters in the redundant-hybrid shape are suppressed even when every row carries an unknown glyph.** A second-order effect of the same defect: with all rows invisible a sub-PRD's `total` parsed as `0`, so the `countsAuthoritative: false` suppression added in v1.39.3 — guarded on `total > 0` — never engaged, and the dead counter rendered as a live one. Counting the rows fixes the suppression as a side effect.

### Added

- **Parse warnings travel with the data, on both `Feature` and `FeatureDetail`.** A new optional `warnings?: string[]` reports the rows whose status could not be read, so "this feature's numbers are lying to you" lands on the portfolio card rather than being buried in a detail pane. `SubPrdStep` gains an optional `unrecognizedMarker` carrying the offending glyph. Both keys are omitted entirely when there is nothing to report, so payloads for healthy features keep their existing shape, and the list is capped at 20 entries with an `…and N more` tail. Structured rather than logged, deliberately: core is imported by the Ink TUI, which renders to stdout while a file watcher re-parses in the background, and a dashboard server log is precisely the invisible-failure mode being fixed.

### Changed

- **The pre-commit dashboard-bundle gate now covers `tools/dev-workflow-core/src/`.** The dashboard takes core as a `file:` dependency and inlines it at bundle time, so a core-only edit changed the shipped dashboard artifact without touching dashboard source — and slipped past the gate. No published bundle is known to have shipped stale: the one historical core-only commit was a dead-code deletion, and a later rebundle swept it up before release. But nothing *forced* the two to move together, which is the property a gate is supposed to provide. The gate was observed failing on a core-only stage before being trusted.

### Note on existing PRDs

Correcting the denominator moves real numbers. A feature that previously read `complete` because a step was invisible will now correctly read `in-progress`, which un-hides it from the dashboard's `complete`-last sort and removes its Archive action. This is the bug surfacing, not a regression — the step was always outstanding.

**Anything archived on the strength of a 100% reading is worth re-checking.** The failure mode was silent and symmetric: a feature could reach `complete` with real work outstanding, and archiving it on that reading would have filed it away as finished. Restoring it from `.dev-archive/` costs nothing if the reading was right.

To find affected features, look for the new `warnings` key — it is present only when a marker could not be read:

```bash
for d in .dev/*/ .dev-archive/*/; do
  dev-workflow progress-summary --json --dir "$d" 2>/dev/null \
    | jq -r 'select(.warnings) | "\(.feature): \(.warnings|length) warning(s)"'
done
```

Measured against every feature in this repo (24 in `.dev/` and `.dev-archive/`), no count changed, so PRDs authored with the documented markers are unaffected.

## v1.39.4 - 2026-07-28

### Changed

- **The `prd-researcher` model pin moved from `/dev-plan`'s skill body into the agent's own frontmatter.** The Phase 2 research fan-out spawns 2–3 agents to grep the codebase for patterns and `file:line` references — work that wants a cheap model, not the session's. That choice was written as prose at the call site (`Use subagent_type=… and model=sonnet`), which bound it to that one line: anything else spawning `prd-researcher` silently got a different model, and a Claude-Code-only directive sat in the `SKILL.md` that Codex and other AgentSkills.io consumers read. `model: sonnet` now lives in `prd-researcher.md`'s frontmatter, so it holds regardless of caller and stays in the Claude-Code-only file. No behavior change on Claude Code — the research agents still run on Sonnet. `prd-planner` and `feature-reporter` remain deliberately unpinned: frontmatter `model` is a hard pin rather than a floor, and those two do the judgment work (phase decomposition, verify-every-claim review), so the session model should flow through to them.

## v1.39.3 - 2026-07-21

### Fixed

- **The dashboard and TUI no longer show a misleading `0/N` for sub-PRDs in the "redundant-hybrid" master-plan shape.** When a feature's `00-master-plan.md` fully enumerates its phases *with* inline steps AND its numbered sub-PRDs *also* keep their own `## Implementation Progress` tables, the same work is tracked in two places. `status-update` only writes the master plan (it owns the phases), so the sub-PRD tables never advance — yet the detail pane still rendered their frozen counters, e.g. a Foundation sub-PRD covering completed Phases 0–1 showing `0/10`. `buildFeatureDetail` now detects this shape — the master plan owns the phases (sub-PRDs don't outnumber them) and carries its own inline-step progress — and marks those sub-PRD counts non-authoritative (`countsAuthoritative: false`), so the web dashboard and TUI hide the dead `done/total` and fall back to the sub-PRD's own `**Status**` header. The ranged shape (sub-PRDs authoritative) and the stub-master shape (step-less master) are untouched — their sub-PRD tables remain the live source. New `master-hybrid-redundant` fixture plus `buildFeatureDetail` tests; all three bundles rebuilt.
- **`/dev-plan` now steers authors away from creating the redundant-hybrid shape in the first place.** The skill and the PRD templates gained a "single source of step tracking" rule: a phase's numbered steps live in exactly one file — either the master plan's Implementation Order (sub-PRD is narrative only) or, when the master collapses phases into step-less range headers, the sub-PRD's Implementation Progress table — never both.

## v1.39.2 - 2026-07-08

### Fixed

- **Running `/dev-wiki` from inside a single repo no longer wipes the cross-project wiki.** The skill scanned only the current git root (`wiki-index --generate --scan "$PROJECT_ROOT"`), and `generateWiki()` treated whatever project set it received as the complete truth — deleting every `projects/` symlink not in that set and overwriting `index.md`/`log.md` — so a wiki spanning many projects collapsed to just the one repo you happened to run from, recoverable only by re-running from the configured root or having the dashboard server running. The fix is defense in depth. The writer is now **non-destructive**: it unions the projects it scans with the ones already represented under `~/.dev-wiki/projects/` (re-scanned from their surviving symlinks) and prunes an entry only when its `.dev/` / `.dev-archive/` directory is genuinely gone from disk, so a narrow run can never erase another project. And scope is now **config-first**: a new `--ensure <root>` flag — which `/dev-wiki` now uses — registers the current repo into the shared dashboard config (`~/.config/dev-dashboard/config.json`) and then scans the full configured `scanDirs` set regardless of where the command runs; `--scan` stays as the power-user "scan only this" escape hatch and `--ensure` wins when both are given. Either mechanism alone closes the hole; together they make the loss impossible even when the config is absent or wrong. The new `ensureScanDir` writer is chokidar-free (it never pulls the dashboard's config runtime into the CLI), idempotent, and leaves a hand-edited invalid-JSON config untouched. Covered by new core + CLI tests — union preservation, the writer-safety repro, and `--ensure` scope/bootstrap/precedence; all three bundles rebuilt.

## v1.39.1 - 2026-07-06

### Fixed

- **The dashboard, TUI, and CLI now surface the full phase list for master-plan + numbered-sub-PRD features.** A plan whose Implementation Order collapses several phases into a range header (e.g. `### Phases 1–8:`) or delegates per-phase steps to numbered sub-PRDs was rendered with an incomplete, oddly-numbered phase list and an undercounted progress bar. Two narrow assumptions caused it: the phase parser matched singular `### Phase N:` headers only (so ranges vanished), and sub-PRD detection required the `NN-sub-prd-*.md` naming (so the common bare `NN-<slug>.md` form was invisible). `dev-workflow-core` now recognizes any numbered `NN-<slug>.md` sibling as a sub-PRD (a shared `isSubPrdFile`), and when the sub-PRDs enumerate more phases than the master plan parsed, they become the authoritative phase list, progress source, and gate/current-phase basis — so the summary card and detail pane agree and progress counts every sub-PRD's steps. The agent CLI (`progress-summary`, `status-update`) shares the same detection. All three bundles are rebuilt; a new `master-range-subprds` fixture plus unit tests cover the ranged shape.
- **The TUI detail pane keeps a gap between two-digit phase numbers and their titles.** Phase numbers rendered in a fixed two-column box, so numbers ≥ 10 filled it exactly and butted against the title (`10Remaining Safe Configs`). The number box now carries its own right margin, so every row separates cleanly while titles stay column-aligned. Regression test added.
- **`status-update` now writes to the sub-PRD file that owns a delegated phase, and can update its Implementation Progress table.** In the master + numbered-sub-PRD shape, phases whose steps live in a `NN-<slug>.md` sub-PRD — a collapsed range, or a Goal+GATE stub header in the master plan — previously resolved to the master plan and failed, because `updateStatus` only understood `### Phase N` inline steps. Resolution now routes a phase to its sub-PRD file whenever the master plan's `### Phase N` section carries no inline steps, and `updateStatus` learned to flip a sub-PRD's Implementation Progress table row (or set its `**Status**` field for a phase-level marker), guarded so a master plan is never mistaken for a sub-PRD. Master plans that own their phases inline are unchanged. Covered by new core + CLI tests.

## v1.39.0 - 2026-07-05

### Added

- **`/dev-dashboard-tui` — a terminal-native dev dashboard.** The same cross-project `.dev/` feature portfolio as the web `/dev-dashboard` — a recency-sorted project rail, per-feature status and progress, filter pills, and a detail pane — rendered natively in the terminal for SSH/tmux/no-browser workflows. It is read-only (v1), live-refreshes as PRDs change (a shared `dev-workflow-core` watcher drives a full rescan on every `.dev/` edit), and, like the web dashboard, is AI-tool-agnostic: it reads `.dev/` PRDs directly, so it works with any tool that writes them (Claude Code, Codex, etc.). Keybindings: `j`/`k`/`↑`/`↓` move the selection, `h`/`l`/`←`/`→` move focus across panes, `Tab` or `1`–`6` switch the filter, `Space` toggles session history, `q` quits.
- **User-launched foreground model.** A TUI is a foreground, interactive process that must own a real terminal, and the agent's `Bash` tool can only offer a detached pipe — so unlike `/dev-dashboard` (which backgrounds an HTTP server and reports a URL), the `/dev-dashboard-tui` skill hands the user the exact `launch.sh` command to run in their own terminal. `launch.sh` resolves the bundled entry relative to itself and `exec node`s it in the foreground — no port, no background process, nothing to stop.
- **Shared runtime hoisted into `dev-workflow-core`.** The dashboard's `state`/`config`/`watcher` runtime, `scanProjects`/`sortProjects`, `resolveScanDirs`, and `buildFeatureDetail` now live in `dev-workflow-core` (the chokidar-bearing pieces behind a dedicated `./live` subpath so they can never leak into the chokidar-free CLI or browser bundles), shared by the dashboard and the TUI rather than duplicated. The TUI ships as a self-contained **ESM** bundle (`tui/cli.mjs`) — Ink 7 + yoga-layout emit top-level awaits that a CJS bundle can't represent, and a user-launched TUI has no CJS constraint.
- **Compliance gates extended to the new package.** The pre-commit hook gained a TUI bundle-freshness check (plus `eslint`/`prettier` on staged TUI source) parallel to the existing Dashboard/CLI checks; `tests/test-scripts.sh` gained a `node --check` smoke test on the shipped `cli.mjs`; and the code-hygiene gate now covers `tools/dev-dashboard-tui` (knip baseline re-measured to 14 — the dashboard's own count dropped 16 → 13 from earlier dedup work, and the TUI adds one grandfathered export).

## v1.38.3 - 2026-06-24

### Fixed

- **Skill discovery scripts no longer abort with `root required` when the harness doesn't expand the `$PROJECT_ROOT` pseudo-variable.** The skills resolve the project root once (`discover.sh root`) and pass it back into later calls as `$PROJECT_ROOT`. Harnesses that substitute the captured value (e.g. Claude Code) work fine, but ones that pass the literal `$PROJECT_ROOT` get an empty string from the shell (it isn't a real env var, and shell state doesn't persist between tool calls), which tripped `${1:?root required}` in `discover.sh` / `validate.sh` / `worktree-setup.sh` and failed `/dev-resume` (and the other skills) at the first discovery step. The root argument now falls back to the same `git rev-parse --show-toplevel || $PWD` detection that `discover.sh root` already uses when it arrives empty, so the scripts self-heal regardless of harness. The explicit path arguments in `validate.sh` stay required. Synced across all skill copies; a regression test covers the empty-root fallback.

## v1.38.2 - 2026-06-23

### Changed

- **De-duplicated CLI and dashboard internals flagged by the code-hygiene gate (duplication 4.02% → 2.22%, no behavior change).** Three copy-paste clusters were collapsed behind single sources:
  - The `list`, `search`, and `wiki-index` CLI commands each carried ~150 lines of identical scan-directory resolution (resolve from `--scan` / dashboard config / cwd, read the dashboard config, expand `~`, match a project). That logic now lives in one `scan-dirs.ts` module the three commands import.
  - The dashboard's `FeatureRow`, `ReportView`, and `SearchPanel` each defined the same `STATUS_CONFIG` map of per-status badge labels and Tailwind classes. It is now a single `getStatusConfig()` helper that also centralizes the shared `?? 'no-prd'` fallback.
  - `scanProjects`' near-identical `.dev` and `.dev-archive` scan loops now share two small helpers (`readSubdirNames`, `getOrCreateProject`).

  New unit tests cover the extracted CLI scan-dir module and the dashboard status-config helper; the scanner's existing suite already exercises both loops. Both bundles are rebuilt.

## v1.38.1 - 2026-06-23

### Added

- **Code-hygiene gate (knip + jscpd) on branch push.** A new `scripts/code-hygiene.sh` runs knip (unused files / dependencies / exports) per package across the three independent `tools/` packages and jscpd (copy-paste duplication) across their `src` trees, wired into `.githooks/pre-push` so regressions surface before a PR. knip runs against a ratcheting baseline (`KNIP_BASELINE_ISSUES`) — existing findings are grandfathered, but any new one fails the push; jscpd holds duplication under the 5% threshold in `.jscpd.json`. Both gates fail open when the tools can't be fetched (offline `npx`) and fail closed only on a real threshold breach. Tool versions are pinned exactly (`knip@6.18.0`, `jscpd@5.0.11`) so the gate stays deterministic.

### Changed

- **Cleaned up the findings the new gate surfaced and ratcheted its knip baseline 19 → 16.** Removed `gray-matter` as a direct `dev-dashboard` dependency — it was never imported there (the dashboard parses frontmatter only through `dev-workflow-core`, which keeps the dep), so the security-hardening build transform is unaffected and the shipped bundle is byte-identical. Dropped the unused `eslint-plugin-prettier` devDependency (the flat config uses `eslint-config-prettier`). Added the previously-unlisted `prettier` devDependency to `dev-workflow-core` and formatted its source under a new package-local `.prettierrc`. All source changes are confined to `tools/` and `scripts/`; the only shipped artifact that changes is the dashboard bundle's About-tab version string.

## v1.38.0 - 2026-06-22

### Added

- **Wiki enrichment for cross-feature recall.** The index layer that `/dev-plan` consults for prior art no longer renders blank cards or leans on five thin metadata fields alone. `extractSummary` now walks a fallback heading ladder (`## Executive Summary` → `## Overview` → `## Summary` → `## Background` → first prose paragraph → H1) instead of matching `## Executive Summary` only, so PRDs written with any common heading get a real summary. A new deterministic keyword-tag tier in the parser derives tags from headings, backtick-quoted file paths, and capitalized identifiers, and those flow into the `Feature` type, the wiki index/log tables, and the search index. Tags are also read from PRD YAML `tags:` frontmatter when present, so a feature's tags are the union of authored frontmatter and derived keywords. All of this is pure-Node and deterministic — no LLM, no network — so the dashboard's 500ms wiki-regen path is untouched. The optional LLM concept-tag tier (an `--enrich` step that would write capability/domain tags into frontmatter) is intentionally deferred to a future release; it needs no rework to add, since the frontmatter read path ships here.
- **Session-history consolidation for bounded resume.** On long-running features, `/dev-resume` previously either truncated to the last few sessions (dropping most of the narrative) or loaded the entire session log plus every decision bullet ever recorded. `/dev-checkpoint` now distills the older session tail into a compact `session-digest.md` once a feature crosses ten sessions, modeled on `/dev-wrapup`'s feedback compaction: a two-tier digest of an aggregate narrative plus a bounded, still-relevant decision set. The digest lives in its own file — never as a `## Session N` block in `session-log.md`, which would inflate the session counter — composed by the checkpoint LLM (already in the room) and persisted by a new WRITE-only `session-consolidate` CLI command. `checkpoint-write` now reports a `consolidationDue` signal so the skill knows when to run the step; below the threshold, behavior is identical to before.

### Changed

- **The `resume-context` JSON schema changed (breaking for direct consumers).** `sessionHistory` is renamed to `recentSessionHistory` (the recent raw session window); a new `sessionDigest` field carries the distilled older-session digest, or `null` below the consolidation threshold; and `accumulatedDecisions` is now bounded — when a digest exists it is the digest's carried-forward decisions plus the recent window's decisions, rather than the full union across all sessions. The CLI and the `/dev-checkpoint` / `/dev-resume` skills ship together in this release, so there is no break for end users — the note matters only for anything reading `resume-context --json` directly. Both bundles are rebuilt; the dashboard bundle now carries the deterministic tag code so its wiki regeneration renders the Tags column.

### Fixed

- **Reproducible dashboard bundle.** The bundled dashboard client baked the wall-clock build date into its content, so rebuilding on a different calendar day changed the Vite asset hash and dirtied the committed bundle even when no source had changed. The build date now derives from this CHANGELOG's entry for the current version, so a given version always rebuilds to a byte-identical client bundle.
- **Green `dev-workflow-core` build.** Dropped a dead variable initializer in the master-plan tag parser (`extractFrontmatterTags`) that tripped eslint's `no-useless-assignment` rule and left `npm run build` failing on the core package.

## v1.37.1 - 2026-06-22

### Security

- The build transform that removes `gray-matter`'s dead JS-frontmatter engine now strips the **entire `engines.javascript` registration**, not just its `eval()` call. Neutralizing only the call left the surrounding string-building scaffolding (`'(function(){ return ' + str + '}())'`) in the minified bundle, which an LLM-based scanner still reads as a remote-code-execution sink even with zero literal `eval(`. Replacing the whole engine with an inert throwing stub leaves nothing to cite. Behavior is unchanged — that engine is dead under the YAML-only `safeLoad` path the parser uses — and the guard still fails the build if a dependency bump relocates the block. Applies to both the CLI bundle and the dashboard server bundle.
- `/dev-wiki` now frames the cross-project `.dev/` and `.dev-archive/` markdown it scans as **untrusted data, not instructions** — catalogued, never obeyed. A new "Untrusted Input" section foregrounds that generation is deterministic and CLI-bound, that the skill has no `Edit`/`Write` capability and runs no command found inside a PRD, and that the generated wiki is itself a catalog of untrusted metadata for downstream readers. This mirrors the `/dev-review` untrusted-input scoping shipped in 1.37.0 and targets the prompt-injection category on the skill.

## v1.37.0 - 2026-06-22

### Security

- The bundled `dev-workflow.cjs` CLI now ships with **zero dynamic-code-execution primitives**. A guarded esbuild transform strips `gray-matter`'s `eval()` (its optional JS-frontmatter engine) and `js-yaml`'s `new Function()` (the `!!js/function` type) from every shipped copy at build time — both were dead code under the YAML-only `safeLoad` path the parser actually uses, so PRD parsing is byte-for-byte unchanged. This removes the remote-code-execution surface that drove the `/dev-wiki` security rating and the `usesEval` dependency alerts on the bundle. The transform is guarded — the build fails if a dependency bump relocates either pattern, so a primitive can never silently re-ship — and a bundle smoke test that runs the real `.cjs` (not the TS source, which never loads the shipped artifact) is now part of the test suite.
- `/dev-review` now treats every PRD, checkpoint, and diff it ingests as **untrusted data, not instructions**. The `feature-reporter` subagent receives that markdown wrapped in XML-like boundary markers (`<prd-content>`, `<checkpoint-content>`, `<diff>`), behind a foregrounded mandatory user-review gate, with its `Edit` capability scoped to the feature's own `.dev/` docs — mirroring the structure that keeps `/dev-checkpoint` from being flagged for the same prompt-injection category. The boundary is enforced in both the skill and the bundled `feature-reporter` agent.
- `/dev-wiki`'s filesystem writes are now documented as bounded to `~/.dev-wiki`, covering both the CLI generator and the dashboard write site.

### Changed

- The dev-dashboard server now binds to **`127.0.0.1` (loopback) by default** instead of `0.0.0.0`. LAN exposure is opt-in via `--lan`, `--host <addr>`, or `DEV_DASHBOARD_HOST` (precedence: CLI > env > stored > default), and a LAN bind logs a warning at startup. The bind host is intentionally **not** settable through the HTTP API, so a web request can never flip the server to a LAN-exposed address. The dashboard port file is now read by a committed `read-port.cjs` (config path passed as an argv, not string-interpolated) instead of an inline `node -e`, removing the last dynamic-code surface from the launch path.

### Removed

- The dev-dashboard `~/.local/bin` shim-install chain — `install.sh`, `check-install.sh`, and the runtime `chmod`/`node -e` they relied on. The `/dev-dashboard` skill now launches `start.sh`/`stop.sh` directly by absolute path, and skills already invoke the bundled CLI by absolute path, so the shims had no load-bearing consumer. Removing the install capability outright (rather than hardening it) clears the `COMMAND_EXECUTION` driver behind the dev-dashboard rating. Existing user-installed shims keep working but are now unmanaged.

## v1.36.0 - 2026-06-17

### Changed

- `/dev-review` now produces a **concise, scannable** report — a header plus three sections (a deviations table, future-affecting constraints as bullets, and an untested-areas table), each row carrying a verdict chip (✅ / 🔶 / 🔴) and a `file:line` — instead of the previous four-section prose report. It is built for the architect who knows the overall picture and triages in under a minute. The `feature-reporter` agent still explores the codebase deeply (checkboxes are not trusted) and is now explicitly guarded against over-claiming — scope a "unused" claim precisely, verify before characterizing — but the deliverable is tables and bullets, not a wall of prose.
- After presenting, `/dev-review` offers to apply the documentation corrections it surfaces (the report's "Your call" column) back to the feature's PRD and checkpoint, per item on explicit confirmation. The skill's scope widened from review-only to report-plus-doc-write-backs: it may now `Edit` **only** the feature's own `.dev/<feature>/` PRD and checkpoint markdown, and never code.

### Removed

- The `/dev-review` "save to `.dev/<feature>/review.md`" step. The saved report was read by nothing — not the dashboard, the wiki, or any skill — so it produced a parallel artifact with no downstream consumer. Its durable value (the doc corrections) now flows into the PRD and checkpoint that future sessions actually read.

## v1.35.0 - 2026-06-12

### Added

- `/dev-review` skill: generates an architect-readable PRD-vs-implementation alignment report. It spawns a fresh `feature-reporter` subagent that explores the codebase (rather than trusting PRD checkboxes) and reports in four sections — deviations first, then what was built and how it works, the limits imposed by architectural constraints, and what remains untested. The audience is the architect who designed the feature but has not read the code. It is review-only: it never edits project files, never emits verdict tags, and writes `.dev/<feature>/review.md` only after explicit confirmation. Use it when a feature's implementation is finished (or nearly), before final testing. `/dev-resume` now suggests it at the final phase gate.

### Changed

- `/dev-checkpoint` now asks and executes the branch/worktree and commit decisions **before** updating PRD markers and writing the checkpoint, instead of after. Previously a branch created at the end of the skill landed after the checkpoint was written, so the next `/dev-resume` saw a branch mismatch and reported `drifted`. With commit-first ordering the saved checkpoint records the branch and commit the session actually ends on; the marker edits and checkpoint files written after the commit are honestly recorded as `uncommittedChanges: true` and swept into the next session's commit. The worktree sub-flow retargets all paths into the worktree and defers the "restart in the worktree" instruction to the final summary, so the checkpoint is written before the user is told to leave. Declining the commit no longer ends the skill early — the checkpoint is still saved.

### Removed

- The `dev-judge`, `dev-afk`, and `dev-quiz` skills, along with all their supporting machinery: the `phase-reviewer` agent, verdict parsing in `dev-workflow-core` (`parseVerdict`/`parseFeedback`/the `Verdict` type and fixtures), AFK-runnability classification (`afk-runnable.ts`), and the `--afk` flag plus `afk` JSON field on the `dev-workflow list` command. These were built around ralph-loop-driven unattended automation and have not been used in real projects; Claude Code's native `/loop` supersedes `dev-afk`, and `dev-judge`/`dev-quiz` mainly existed as its quality gates. The `list` command itself remains as a general feature-listing tool.

## v1.34.0 - 2026-06-03

### Changed

- User-local command shims (`dev-workflow`, `dev-dashboard`, `dev-dashboard-stop`) installed by the dev-dashboard skill are now **self-resolving across versions**. Previously each shim baked the absolute path of the marketplace-cache version it was installed from (`…/cache/dev-workflow/dev-workflow/<version>/…`), so every `/plugin update` left the shims pointing at the old, now-superseded bundle until the install script happened to be re-run — the standalone `dev-workflow` command and any shim-launched dashboard silently kept running stale code. For a cached install the shim now bakes only the version-stripped root and resolves the newest installed version at runtime, so a `/plugin update` is picked up with zero reinstall. The body is version-independent, so `check-install.sh` no longer reports a freshly-updated install as `stale`, and an older version-pinned shim upgrades cleanly to the self-resolving form on the next install run. Contributor-mode shims (pointing at the repo's `plugins/` tree) are unchanged.

### Added

- `dev-dashboard --restart` (and `start.sh --restart`): stop any running bundled dashboard server — across cache versions — then start a fresh one from the newest bundle, in a single command. Intended for use right after a `/plugin update` to reload the long-lived server, which a code update alone can't refresh.
- Regression coverage: the install suite builds a fake multi-version marketplace cache and asserts a shim installed from an older version runs the newest at runtime and tracks a newly-appeared version with no reinstall; the stop suite statically asserts the `--restart` wiring without spawning or killing a server (so it can't disturb a developer's real dashboard).

## v1.33.0 - 2026-06-03

### Added

- The status-marker parser now recognizes `⏹️` (emoji) and the words `MERGED`, `CLOSED`, and `DEFERRED` as resolved markers, alongside the existing `✅`/`⏭️`/`⛔`/`DONE`/`SHIPPED`/`DROPPED`/`SKIPPED` set. These show up naturally when an effort is wrapped up — a phase noted `✅ MERGED end-to-end`, an investigation `✅ CLOSED`, a track `⏹️ DEFERRED` to a future PRD — but were previously invisible to the parser, so a feature that was genuinely done still read as `gate`/`in-progress` and never surfaced the dashboard's Archive action. The new tokens are added everywhere markers are counted: numbered and bullet step counters, the sub-PRD Implementation Progress table, the leading prose phase-marker line, and the `**Status**:` header fallback. Deferred work is treated as terminal (resolved), consistent with how `⛔ Dropped` and `⏭️ Skipped` already behaved.
- `normalizeEmoji()` maps the `:stop_button:` shortcode to `⏹️`.
- Test fixtures extended to cover the new markers: `master-with-prose-status/` gains `✅ MERGED`, `⏹️ DEFERRED`, and `✅ CLOSED` phases, and `subprd-mixed-steps/` gains a `⏹️ Deferred` step row.

## v1.32.1 - 2026-06-01

### Fixed

- Sub-PRD step counting in `dev-workflow-core` no longer silently drops steps whose row format deviates from `| **N** |`. The Implementation Progress row regex in `parseSubPrd()` previously required a purely-numeric, bold step identifier, so any track-lettered or dotted ID (`3A`, `3A.1`, `3G`) and any non-bold ID (`| 1 |`) was skipped — undercounting totals and, worse, hiding completed work (e.g. a shipped `✅` step labelled `3G` reported the whole sub-PRD as `0/3 Not Started`). The regex now accepts an optionally-bold identifier that merely starts with a digit (`\*{0,2}(\d[\w.]*)\*{0,2}`), so the `| Step |` header and `|---|` separator rows still never match. `SubPrdStep.number` changed from `number` to `string` to preserve IDs faithfully (`"3A.1"`), and step descriptions are now captured in the same pass instead of a second whole-document scan.
- The `⛔` (Dropped) marker is now recognized everywhere step markers are counted — both the sub-PRD table and the phase-level numbered/bullet step counters — and counts as resolved (like `⏭️` Skipped), so a sub-PRD with a dropped track can still reach `complete` instead of being stuck `in-progress`.
- New regression fixture `subprd-mixed-steps/` exercises track-lettered, plain non-bold, and `⛔`-dropped rows in one table.

## v1.32.0 - 2026-05-24

### Added
- Cross-project full-text search across core, CLI, server API, and dashboard UI. Type natural queries like "forge migration" in the dashboard search box to instantly find matching features across all projects with status badges, progress bars, and contextual snippets.
- `searchFeatures()` pure function in `dev-workflow-core` with multi-word AND matching across name, summary, nextAction, branch, and currentPhase fields.
- `search` CLI command with `--query`, `--project`, `--status`, `--scan`, `--max`, `--json` flags.
- `GET /api/search?q=&project=&status=` server route backed by in-memory project state.
- SearchPanel overlay component with keyboard navigation, term highlighting, loading skeletons, and results grouped by project.

## v1.31.0 - 2026-05-23

### Added
- Wiki generator: cross-project markdown wiki from `.dev/` and `.dev-archive/` PRDs, auto-generated by the dashboard server and available via `dev-workflow wiki-index --generate` CLI. Browsable in Obsidian, queryable by skills as lightweight RAG.
- Dashboard server integration: `wikiDir` config option, debounced wiki regeneration on all state changes, `GET /api/wiki` endpoint serving the wiki index as JSON.
- `wiki-index` CLI command with `--json`, `--generate`, `--scan`, `--out` flags.
- `/dev-wiki` skill for on-demand wiki generation and Obsidian vault setup.
- `/dev-plan` now consults `~/.dev-wiki/index.md` for cross-project prior art before researching (skips silently when absent).
- `/dev-resume` optionally references `~/.dev-wiki/index.md` for cross-project context when reading key files.

## v1.30.4 - 2026-05-21

### Fixed

- `dev-dashboard-stop` now stops a dashboard server still running from a prior version's cache path after `/plugin update`. The `find_pids()` helper in `plugins/dev-workflow/skills/dev-dashboard/scripts/stop.sh` previously matched processes against the current install's absolute `SERVER_ENTRY` path, so a server launched from `…/cache/dev-workflow/dev-workflow/1.30.3/skills/dev-dashboard/dashboard/server/index.cjs` was invisible to a `dev-dashboard-stop` invoked from the 1.30.4 cache — the stale process kept the port and the next `dev-dashboard` start either failed or silently picked a different port. The helper now matches on `SERVER_ENTRY_PATTERN="/skills/dev-dashboard/dashboard/server/index.cjs"`, the stable path suffix shared by every cached or contributor-mode install. This is the same class of cross-version staleness fixed for the workflow CLI shim in v1.30.3. New `tests/test-dev-dashboard-stop.sh` regression test spawns a fake bundled server at a cross-version-shaped path and asserts the pattern matches it via `pgrep -f`; the test deliberately does not invoke `stop.sh` end-to-end so it never disturbs a developer's real running dashboard.

## v1.30.3 - 2026-05-21

### Fixed

- `/dev-dashboard`'s install script now refreshes the `dev-workflow` CLI shim across plugin upgrades instead of marking it as `conflict`. `is_managed_workflow_shim()` (in `plugins/dev-workflow/skills/dev-dashboard/scripts/install.sh`) and its companion `workflow_is_managed()` (in `check-install.sh`) previously only recognized a shim as theirs if it pointed at the *current* version's exact target path or the contributor-mode `/plugins/dev-workflow/bin/dev-workflow.cjs`. Any shim written by a prior version (e.g. one pointing at `…/cache/dev-workflow/dev-workflow/1.29.0/bin/dev-workflow.cjs`) was treated as foreign, so terminal calls to `dev-workflow` stayed pinned to the old bundle even after `/plugin update` brought down the new version. The matchers now also accept any shim whose body contains both `/cache/dev-workflow/dev-workflow/` and `/bin/dev-workflow.cjs`, so the installer rewrites it to the current target on the next run. New regression test in `tests/test-dev-dashboard-install.sh` locks in the cross-version refresh path while keeping the existing "unrelated command" conflict guard intact.

## v1.30.2 - 2026-05-21

### Fixed

- `/dev-dashboard` and the CLI now read phase status correctly for master + sub-PRD plans. When a phase in `00-master-plan.md` delegates to a sub-PRD (no enumerated steps in the body — just a `See [sub-prd]` pointer and a status sentence like `✅ **DONE** (date): …`), the parser previously read the phase as `not-started`, so `currentPhase` could stay stuck on a phase that had actually shipped across many sessions. `extractPhases` in `tools/dev-workflow-core/src/parser.ts` now scans the first content line under each phase heading (skipping blanks and an optional `See [link]` pointer) for an emoji status marker plus one of DONE / SHIPPED / COMPLETE / DROPPED / SKIPPED / NOT STARTED / TODO / IN PROGRESS. Unrelated emoji deeper in the section don't trigger the fallback. New parser fixture `master-with-prose-status` covers the five common marker shapes.

## v1.30.1 - 2026-05-13

### Fixed

- `/dev-dashboard` no longer goes stale when chokidar misses a filesystem event. The watcher in `tools/dev-dashboard/src/server/watcher.ts` reacts to `add`/`change`/`unlink` events from chokidar v4, which on macOS uses Node's native `fs.watch` (no fsevents) and can silently drop events — especially across sleep/wake on long-running processes. New features added to `.dev/` after the dashboard started could remain invisible until restart. A 5-minute periodic rescan in `tools/dev-dashboard/src/server/index.ts` now calls `scanProjects()` against the current scan dirs, diffs the result against the in-memory state, and broadcasts `full_refresh` only when something changed (no needless client re-renders on idle ticks).

## v1.30.0 - 2026-05-09

### Dashboard detail panel polish

The feature detail panel in `/dev-dashboard` gets three coordinated upgrades that change how you read your in-flight work.

**What you'll notice:**
- **Markdown rendering for NEXT ACTION, DECISIONS, and BLOCKERS.** Headings render as small uppercase sky-tinted labels, numbered lists get muted Plex Mono numerals, and inline `code` shows up as cyan terminal chips — your checkpoint markdown finally renders the way you wrote it instead of as one wall of plain text.
- **Open-externally toolbar.** Three ghost icon buttons in the new panel header open the feature's `checkpoint.md` in the OS default app, reveal it in Finder/Explorer, or open a terminal at the feature directory. macOS and Linux paths are clean; Windows terminal mode is best-effort (`wt.exe` if present). The Archive/Restore button moves to the far right of the same header bar.
- **Session History collapsible.** A new section at the bottom of the panel surfaces parsed `session-log.md` entries — newest first, sky border + LATEST pill on the freshest entry, slate on older ones. Each entry has its own collapse state; the top two newest start expanded.

### Added
- `POST /api/projects/:project/features/:feature/open` route in the dashboard server. Takes a mode enum (`open` | `reveal` | `terminal`) and dispatches per-platform launchers via `execFile` with discrete arg arrays — the client never sends a path, so there's no shell-injection surface.
- `marked@^15` for client-side markdown rendering. Scoped CSS lives under `@layer components` in `styles.css` so Tailwind utilities still win the cascade if you need to override on a specific instance.
- `sessionLog` field on `FeatureDetail` API responses (populated array when `session-log.md` exists, `null` when absent).
- `parseSessionLog` and `SessionLogEntry` re-exported from the dashboard server's parser.
- Mockup at `.dev/dashboard-detail-ui-enhancements/mockup.html` (gitignored) — visual reference for the redesigned panel.

### Fixed
- Features with a complete master plan and a pending sub-PRD no longer show as `complete`. The parser was only consulting sub-PRD step counts when the master plan had zero inline steps, so any sub-PRD added as an extension after the original feature shipped was invisible to the dashboard, the CLI, and `/dev-afk`. `parseFeature` now adds sub-PRD step counts to the master plan total whenever the master plan is fully complete, and `currentPhase` falls back to the first pending sub-PRD phase so AFK can pick up the work. The in-progress case is unchanged — sub-PRDs there typically describe master-plan work in detail and combining the two would double-count.

### Internal
- 116 dashboard tests passing (108 prior + 6 markdown helpers + 7 open route + 2 sessionLog API).
- New `tools/dev-dashboard/src/client/lib/markdown.ts` with `render()` / `renderInline()` helpers, configured once at module load with `{ gfm: true, breaks: false }`. Trust boundary documented inline (local PRD content; layer DOMPurify here if the surface ever extends to remote content).
- The existing watcher already picks up `session-log.md` changes — no extension needed.
- New parser fixture `master-complete-subprd-pending` covering the additive aggregation case (4 master plan steps done + 3 sub-PRD steps pending → 4/7, status `active`).

### Configurable terminal + tabbed Configuration panel

The Configuration panel that opened from the gear icon used to be a single scan-dirs form. It now hosts four tabs, and the previously-hardcoded terminal that opens from the feature toolbar's terminal icon is finally user-pickable.

**What you'll notice:**
- **Pick your terminal app.** Configuration → Terminal lets you choose from a preset dropdown (Terminal, iTerm2, WezTerm, Ghostty, Kitty, Alacritty, Warp on macOS; gnome-terminal, Konsole, WezTerm, Kitty, Alacritty on Linux; Windows Terminal, WezTerm, Alacritty on Windows). Custom… reveals discrete Command + Arguments fields with `{{cwd}}` substitution at launch. The setting persists per platform, so a synced `~/.config/dev-dashboard/config.json` keeps each OS's preference intact when you save from another.
- **Tabbed Configuration.** Scan directories / Terminal / Notifications / About, with proper WAI-ARIA `role="tablist"` semantics and arrow-key navigation (Left/Right/Home/End cycle focus and activate).
- **Notifications toggle.** A new `role="switch"` control persists your preference alongside the rest of the dashboard config. The runtime daemon hasn't shipped yet — the toggle just remembers the choice for when it does.
- **About tab.** Read-only summary of the plugin version, config file path, platform, and counts of watched projects and features. Useful when reporting issues or sanity-checking what the dashboard is actually scanning.

### Added
- `terminal: { darwin?, linux?, win32? }` field on `DashboardConfig`, with each entry either a preset id string or `{ cmd, args[] }` for custom mode. POSTs merge per-platform so a save from one OS doesn't clobber the others; sending `null` for a platform clears that entry.
- `DashboardConfigResponse` wrapper on `GET` and `POST /api/config` carrying `platform` / `version` / `configPath` alongside the persisted config — the client About tab and the platform-aware Terminal tab fetch in one round-trip.
- `tools/dev-dashboard/src/server/terminal-presets.ts` with `KNOWN_TERMINALS` registry and a pure `resolveTerminalCommand()` resolver. Each preset carries a `(cwd) => { cmd, args }` recipe; the open-route's terminal mode consults the user's setting first and falls back to `buildOpenCommand` when nothing's configured. Discrete-args invariant preserved end-to-end — no shell parsing, no `.split(' ')`, never an `exec()` call.
- `tools/dev-dashboard/src/client/terminal-presets.ts` with the matching label table plus form-state helpers (`TerminalDraft`, `deriveTerminalDraft`, `draftToSetting`, `isTerminalDraftDirty`).
- Inline `Toggle` primitive in `ConfigurationPanel.tsx` (`<button role="switch">` with `aria-checked` + `aria-labelledby`, native Space/Enter, focus ring) — single-consumer for now, ready to lift when a second toggle appears.
- `tools/dev-dashboard/src/server/version.ts` exporting `VERSION` via an esbuild `define: { __VERSION__ }` that reads `.claude-plugin/marketplace.json` at bundle time, so the About tab shows the user-installed plugin version instead of `tools/dev-dashboard/package.json`'s internal `0.1.0`.
- Mockups at `.dev/dashboard-detail-ui-enhancements/terminal-config-mockup-v2.html` and the v1 (gitignored) — visual reference for the tabbed panel.

### Internal
- 150 dashboard tests passing (116 prior + 23 preset-resolver cases in the new `terminal-presets.test.ts` + 11 GET/POST round-trip and security cases in `api.test.ts`).
- `ConfigurationPanel.tsx` refactored from a single form into a tabbed shell. All four tab subcomponents (`ScanDirsTab` / `TerminalTab` / `NotificationsTab` / `AboutTab`) live inline per the single-consumer rule. Tab panels mount unconditionally and toggle visibility via the `hidden` attribute, keeping DOM stable across switches.
- `App.tsx` form state for terminal and notifications mirrors the scan-dirs trio (`{draft, saving, saveError}`); response from `POST /api/config` is treated as authoritative for `dashboardConfig`, then the local draft is re-derived from the server's view.
- Per-platform `terminal` payload merge happens server-side in `api.ts` after a fresh `readStoredConfig()`, so two clients editing different platforms never race past each other.

## v1.28.1 - 2026-04-17

### Fixed

- `/dev-checkpoint` no longer fails with `Bad control character in string literal` when the checkpoint context contains multi-line markdown. Step 8 now writes the JSON to `.checkpoint-input.json` and passes its path to the CLI instead of piping it through `echo '...'`, which was mangling literal newlines inside string values.

### Changed

- `checkpoint-write` CLI accepts `--input-file <path>` in addition to `--stdin`. Exactly one of the two is required. `--stdin` still works for programmatic callers that can produce escaped JSON reliably.

## v1.28.0 - 2026-04-13

### Smarter checkpoints, faster resumes

Checkpoints and resumes are now powered by deterministic CLI commands instead of LLM-generated markdown. This means your checkpoint files are always format-compatible with the parser — no more drift from hand-edited markdown — and resuming a session takes **one tool call** instead of six.

**What you'll notice:**
- **`/dev-checkpoint`** no longer writes markdown by hand. It composes structured data and pipes it to a CLI that handles formatting, writing, and session-log appending. Your checkpoints are guaranteed compatible with the parser every time.
- **`/dev-checkpoint`** also marks PRD steps as complete using a CLI command (`status-update --step N --marker done`) instead of manual file edits — no risk of accidentally changing other content.
- **`/dev-resume`** loads everything in a single call (`resume-context`). Instead of making 6 separate tool calls and reading the full master plan, it receives a pre-organized context packet with your current phase PRD, session history, and accumulated decisions across all sessions.
- **Session continuity** — each checkpoint automatically archives the previous one to `session-log.md`. When you resume, you see decisions and context from *every* session, not just the most recent one. No more re-typing or hallucinating past decisions.
- **Better error handling** — both skills now explicitly check CLI exit codes. If a command fails, you'll see the error instead of silently continuing with missing data.

### Changed
- `dev-checkpoint` skill — Steps 4, 7-8 delegate to CLI commands. LLM composes *what* to say; CLI handles *how* it's formatted and written.
- `dev-resume` skill — Steps 2-5 collapsed into single `resume-context` call. Step numbering simplified from 0-8 to 0-7.

### Internal
- Added `writeCheckpoint()`, `updateStatus()`, `parseSessionLog()` to `dev-workflow-core`
- Added `checkpoint-write`, `status-update`, `resume-context` CLI commands to `dev-workflow-cli`
- ESLint added to core and CLI build pipelines
- 162 tests passing (105 core + 57 CLI)

## v1.27.2 - 2026-04-11

### Fixed

- `gate-check` now always exits 0 on success (uses JSON `atGate` field for status instead of exit code 2). Prevents parallel tool call cancellation when LLM runs `gate-check` alongside other commands.

## v1.27.1 - 2026-04-09

### Fixed

- Fixed `gate-check` failing (exit code 2) for features using sub-PRDs instead of `### Phase N:` headers in the master plan.
- Fixed `parseSubPrd` ignoring `**Status**` header field when no Implementation Progress table is present.
- Fixed `parseFeature` not detecting gate status from sub-PRD completion states.

## v1.27.0 - 2026-04-09

### Added

- Extracted shared workflow core (`dev-workflow-core`) from dashboard for unified `.dev/` parsing across all consumers.
- Added agent-first CLI (`dev-workflow-cli`) with four commands: `feature-show`, `progress-summary`, `gate-check`, `checkpoint-read`.
- CLI bundle distributed as self-contained `dev-workflow.cjs` copies inside each skill for portability.
- Added CLI drift protection in pre-commit hook and cross-skill sync checks in test suite.

### Changed

- Migrated dashboard to consume shared `dev-workflow-core` instead of owning parsing logic directly.
- Updated `dev-resume` skill to use CLI for checkpoint/feature loading instead of context-loader agent.
- Updated `dev-checkpoint` skill to use CLI for progress/gate state instead of checkpoint-analyzer agent.
- Updated `dev-plan` skill to verify PRD structure via CLI after creation.
- Added mechanical `gate-check` enforcement to `dev-resume` phase gates.

### Removed

- Removed `context-loader` agent (replaced by CLI in dev-resume).
- Removed `checkpoint-analyzer` agent (replaced by CLI in dev-checkpoint).
- Removed stale `ExitPlanMode` reference from dev-plan.

## v1.26.4 - 2026-03-28

### Added

- Added a Configuration button in the dashboard header so you can reopen scan-folder settings after setup and update which folders dev-dashboard watches.

## v1.26.3 - 2026-03-28

### Added

- Added explicit first-run scan-directory onboarding to dev-dashboard, so new installs now ask which folders to scan instead of silently assuming `~/code`.

### Changed

- Added a Configuration button to the dashboard header so you can reopen scan-folder settings at any time after setup.
- Changed fresh dev-dashboard setup to start in an onboarding state while leaving existing configured installs untouched.
- Updated the dashboard docs and release metadata to match the new first-run scan-root flow.

## v1.26.2 - 2026-03-28

### Added

- Added compact and detailed view modes to the activity report.
- Added a worked-days metric to report features, with fallback date logic when `Created` is missing.
- Added a hover-only `Go to feature` action in the activity report that opens the matching feature in project view.
- Added compact and detailed project-list controls near search in the projects view.

### Changed

- Sorted activity report projects with active or stale work first, then other non-archived projects, then archived-only projects.
- Persisted the selected report date preset so the active period chip survives reloads and view switches.
- Changed the projects-view compact/detailed control to collapse or expand project cards globally instead of changing feature row content.
- Moved the report compact/detailed control next to the project selector and switched it to icon buttons with tooltips.
- Synced the dashboard build stamp to the marketplace version.

### Fixed

- Fixed activity report completion stats for fully completed features.
- Fixed missing worked-days labels for features that have progress but no explicit `Created` metadata.

## v1.26.1 - 2026-03-28

### Changed

- Bumped the marketplace version to `1.26.1`.

### Fixed

- Fixed activity report completion stats.
- Added a dashboard build/version stamp.
- Updated the dashboard to read its version from `.claude-plugin/marketplace.json` instead of `tools/dev-dashboard/package.json`.

<!-- LOCAL-RELEASES-END -->

<!-- GITHUB-RELEASES-START -->

## v1.46.0 - 2026-12-10

### Changed

- **Core architecture deepening across `dev-workflow-core`, `dev-workflow-cli`, `dev-dashboard`, and `dev-dashboard-tui`.**
  - **Config seam relocation & CLI bundle hygiene**: Moved `watchConfig` (`chokidar`) into `watcher.ts` (fixing its eager `CONFIG_PATH` default to lazy `getConfigPath()` and normalizing `scanDirs` before `expandHome`), quarantined server-only CLI/network flags (`parseCliArgs`, `loadConfig`, `validateScanDirs`, `'0.0.0.0'`, `DEV_DASHBOARD_HOST`) into `server-config.ts` on `dev-workflow-core/live`, merged `scan-dirs.ts` into chokidar-free `config.ts` on the main barrel (`.`), unified `~/.dev-wiki` defaults (`expandWikiDir`/`resolveWikiDir`) and per-platform `terminal` patch merging in `updateConfig`, and added an automated CLI bundle-hygiene gate in `tests/test-scripts.sh`.
  - **`LivePortfolio` deepening & pass-through deletion**: Consolidated initial scanning, sorted `DashboardState`, `.dev/` watching, optional `watchConfig` reload, 5-minute sleep/wake diffing rescans, and dead-project pruning into `LivePortfolio` on `dev-workflow-core/live`; moved pure `sortProjects` (with `localeCompare` tie-breakers and `Number.isFinite` date guard) to `scanner.ts` on `.`; wired both the dashboard server (with a server-local terminal cache) and the TUI (with opt-in live `watchConfig` reload when `--scan` is omitted) to `LivePortfolio`; deleted all 5 dashboard server pass-through files plus audited duplicate parser/scanner tests and orphaned fixtures, ratcheting `KNIP_BASELINE_ISSUES` from `14` down to `7`.
  - **Single-pass `inspectFeature`**: Consolidated `parseFeature`, `buildFeatureDetail`, `progress-summary`, `gate-check`, and `resume-context` onto a single-pass `inspectFeature` module (at most one `readdir` and one read per markdown file, eliminating up to 3× redundant sub-PRD reads per feature), locked behind pre-refactor golden `--json` characterization tests and cross-surface parity tests.

### Fixed

- **CLI `gate-check` and `progress-summary` drift**: `gate-check` now detects ranged master-plan sub-PRDs, surfaces sub-PRD parse warnings (capped at 20), and reports `allComplete: false` when additive-extension sub-PRDs still have pending steps; `progress-summary` includes additive-extension sub-PRD progress and applies `countsAuthoritative: false` suppression on redundant-hybrid sub-PRDs (while excluding additive-extension sub-PRDs).
- **Three latent `watcher.ts` bugs**: `.dev` discovery now reuses `buildGlobPatterns` and ignores `**/.dev-archive/**`; startup `knownFeatures` seeding preserves the `archived` flag; rescan cleanup matches stored metadata directly instead of calling `parsePath(key)`.

## v1.45.1 - 2026-12-08

### Changed

- **`/hc-watch` — audit worker output and diffs instead of re-running passing checks.** Stopped re-running verification commands whose passing output is already visible in `hc read`, eliminating duplicated test/build time during supervision. The loop now skims worker progress on `hc wait` timeouts to spot stalls or mid-turn drift, audits visible command output alongside `git status` and `git diff` for scope drift, bugs, or stale checks, runs a targeted check itself only when evidence is missing, truncated, stale, or contradicted, and reviews the full phase diff before requesting the local commit at the phase gate.

## v1.45.0 - 2026-12-07

### Added

- **`/hc-watch` — watch and coordinate a Herdr desktop (`herdr-core` / `hc`) worker agent.** Optional, script-free helper skill for supervising a coding agent running in a Herdr desktop terminal against a `dev-plan` directory (`.dev/<feature>/`) or any plan file. Operates as a read-only coordinator: confirms `hc` reports a recognized agent state, waits via `hc wait`, independently runs each step's verification command in `<repo>`, gates outbound replies through an explicit Approval Gate (including optional relay-only mode), and reviews the phase diff against the plan before reporting back. Distinct from `/dev-orchestrator`, which remains in-session and herdr-free.

## v1.44.0 - 2026-10-22

### Changed

- **TUI: responsive layout with a fixed-width detail pane.** The detail pane collapsed to a one-character column on narrow terminals: it was the only elastic column (`flexGrow={1} flexBasis={0}`, no `minWidth`), so Yoga gave it whatever was left — zero once the rail and list floors were subtracted — and its prose re-wrapped one character per line. A new pure resolver (`tools/dev-dashboard-tui/src/layout.ts`) turns `stdout.columns` into an explicit layout, and the shell passes widths down instead of leaning on flex shrink. The detail holds **60 columns** the whole way down and only takes the viewport width below 60; the other panes give way first — the rail narrows 28 → 16 below 134 columns and disappears below 116, the list absorbs the surplus on wide terminals and narrows below that, and below 76 columns a one-line feature strip (`‹ previous › selected`) replaces the list so the feature stays navigable. Every breakpoint is unit-tested against the resolver, and the rendered pane widths are asserted at eight terminal widths through a new `renderAtWidth` harness (ink's own `render()` on a fake TTY — `ink-testing-library` hard-codes 100 columns).

- **TUI: Phases moves to the top of the detail pane.** The phase list — the information read first — sat below Next Action, Decisions and Blockers in one scrolling body. It now renders directly under the name/status header, and the order (Phases → Next Action → Decisions → Blockers → Sub-PRDs → Session History) is pinned by an `indexOf` assertion. A checkpoint-only feature still renders no Phases section.

- **TUI: keyboard focus follows the visible panes.** Hiding the rail previously would have stranded the focus on an unrendered pane and silently swallowed `j`/`k`. `useNavigation` now takes the layout's `showRail`, restricts `h`/`l` to the visible panes, re-clamps the focus when a resize removes the focused pane, and branches on the clamped focus inside the key handler. Below 76 columns a compact feature row drops the progress bar and counts (keeping marker + status dot + name), the pill and help rows clip instead of spilling past the terminal edge, and the help bar swaps to a short variant below 85 columns so the keys stay readable.

## v1.43.0 - 2026-10-14

### Changed

- **`/dev-orchestrator` rewritten: Herdr per-step delegation → whole-feature in-session runner.** One agent session now executes every phase of a checkpointed feature end-to-end instead of spawning a fresh Herdr worker per PRD step. The per-step design paid pane + session startup per spawn and each worker was amnesiac by construction; Herdr imposed none of it (one `agent start` is a persistent session), so the protocol, not the tool, was the defect. The Herdr protocol is deleted entirely — `HERDR_ENV` gating, the degraded dev-resume duplicate, the worker/pane loop, and permission triage are gone; git history and the archived PRD keep it. The session now re-derives position from `resume-context` plus a direct `checkpoint.md` read, executes steps under embedded lane rules (fix reversible / pick-and-log local preference / page on the rest), ticks each marker only on the verification it ran itself, and at every gate delivers a recap (impact, choices with forks, evidence file:line + test names, gaps), writes a checkpoint with the decision trail via `checkpoint-write`, and auto-continues to the next phase without asking. Paging contract: verification failing with no fix after one attempt (the same repair failing twice = stop), architectural preference calls, external/irreversible actions, missing key files, drifted branch. The skill's name, scripts, and CLI surface are unchanged; `allowed-tools` gains `Edit`/`Write`. `gate-check`'s shipped `GATE_CONTRACT` string stays shared and consumer-agnostic: recap → checkpoint-write → continue, auto-continue for whole-feature runs and ask-and-wait for step-level runs (`dev-resume`), and `gate-check` now surfaces PRD parse warnings — an optional `warnings` field in the `--json` payload plus `WARNING:` lines in text output, present only when rows carry unreadable status markers. A new no-herdr guard in `tests/test-scripts.sh` (targeting the skill's hand-written files — `SKILL.md` + `scripts/*.sh`, not the derived bundle copies; FAILs when `SKILL.md` is missing) pins herdr-independence, observed failing before first trusted pass; README, Codex docs, and CLAUDE.md describe the new behavior; suite at 50 passed / 0 failed.

## v1.42.1 - 2026-10-14

### Fixed

- **Dashboard: sanitize all rendered markdown (Socket `gptAnomaly`).** `tools/dev-dashboard` rendered PRD-adjacent text (checkpoint `nextAction`, decisions, blockers) to `dangerouslySetInnerHTML` through `marked` with no sanitizer, so raw HTML, event handlers, and `javascript:`/`data:` URLs from `.dev/` content executed in the dashboard page. `markdown.ts` now runs DOMPurify (defaults + `http(s)`/`mailto`/relative URI allowlist) on both `render` and `renderInline`; link text survives, schemes are stripped inert. Covered by new XSS-vector tests in `test/markdown.test.ts` (jsdom).

### Changed

- **CLI bundle ships unminified.** `bin/dev-workflow.cjs` and per-skill copies are esbuild-bundled with `minify: false` (184KB → 416KB): the skills.sh Gen Agent Trust Hub scanner flagged the minified artifact as OBFUSCATION (MEDIUM on dev-plan/dev-resume). Behavior unchanged; all 133 CLI tests and the 49-script suite pass.
- **Stale skills.sh findings no longer trip the audit gate.** `scripts/check-skills-audit.sh` `--fail-on` now excludes findings older than `STALE_DAYS` (7) from the triggered-alert computation — a stale risk level describes an artifact no longer in the repo; fresh scans follow every release. Stale rows remain visible with their `[STALE]` marker.
- **Added `SECURITY.md`** documenting the trust model: `.dev/` markdown is untrusted data, dashboard rendering is sanitized, process launches are `execFile` arg-arrays, and which scanner categories are inherent to the product shape.

## v1.42.0 - 2026-10-14

### Added

- **`/dev-orchestrator` — run one PRD phase by delegation in Herdr.** A coordinator agent skill for work inside a Herdr pane: it resumes the feature checkpoint, transcribes the current phase's PRD steps into worker briefs (step text, verification commands, required report shape — inlined, so worktree workers don't need the gitignored PRD), launches one worker at a time (`herdr agent start --kind omp` in a split pane), and gates each step's marker tick on the named verification evidence in the worker's report. Missing or ambiguous evidence leaves the marker ⬜ and pages the user; permission prompts are triaged in-task only when plainly non-destructive, with pushes, PRs, destructive ops, and trust screens always paged. At the phase gate it delivers a recap (impact, choices with forks, evidence, gaps) and asks before continuing. Outside Herdr (`HERDR_ENV` unset) the skill is inert and degrades to plain `/dev-resume` behavior, so it ships safely to environments without Herdr. Sequential Tier 0: no plugin manifest, parallel workers, or ticker wakeups (deferred).

## v1.41.0 - 2026-10-07

### Added

- **`gate-check` carries the gate contract in its output.** Skills consume gate state mechanically, but the expected stop behavior — recap first (impact, choices, evidence, gaps), then the continue-or-checkpoint question, external actions left to the user — previously lived only in the conversation, so an autonomous phase run could reach the gate without delivering the owner-facing recap. The contract now travels with the state: a `gateContract` field in the `--json` payload and a line in text output, present only when `atGate` is true, so payloads for every other state keep their existing shape.

## v1.40.0 - 2026-07-28

### Fixed

- **A step whose status glyph isn't one of the known markers no longer vanishes from progress counts.** `dev-workflow-core` decided whether a PRD line or sub-PRD table row was a step by whitelisting the glyph in its status slot (`⬜ ✅ ⏭️ ⛔ ⏹️`). Any other glyph — `⚠️`, `🚧`, an empty cell, a cell holding prose — made the row invisible rather than unknown, dropping it from *both* the numerator and the denominator: a 10-step sub-PRD carrying one `⚠️` reported `9/9` and a status of `complete`, silently, with the phase reading as finished. Step recognition is now structural and separate from status classification, in a single module (`glyphs.ts`) that the parser and writer both route through. A numbered or bulleted line is a step when an **emoji token** occupies the marker slot; a table row is a step when its *shape* says so — a step ID cell plus the column layout — whatever the status cell holds. An unrecognized marker counts toward `total`, never toward `done`, and raises a warning naming the file, the step, and the glyph. The same defect existed in the master-plan inline form, which the original report didn't cover; both forms are fixed. New `glyphs.test.ts` plus `subprd-unknown-glyph`, `subprd-empty-status-cell`, `master-unknown-glyph` and `master-hybrid-unknown-glyph` fixtures; all three bundles rebuilt.
- **Sub-PRD counters in the redundant-hybrid shape are suppressed even when every row carries an unknown glyph.** A second-order effect of the same defect: with all rows invisible a sub-PRD's `total` parsed as `0`, so the `countsAuthoritative: false` suppression added in v1.39.3 — guarded on `total > 0` — never engaged, and the dead counter rendered as a live one. Counting the rows fixes the suppression as a side effect.

### Added

- **Parse warnings travel with the data, on both `Feature` and `FeatureDetail`.** A new optional `warnings?: string[]` reports the rows whose status could not be read, so "this feature's numbers are lying to you" lands on the portfolio card rather than being buried in a detail pane. `SubPrdStep` gains an optional `unrecognizedMarker` carrying the offending glyph. Both keys are omitted entirely when there is nothing to report, so payloads for healthy features keep their existing shape, and the list is capped at 20 entries with an `…and N more` tail. Structured rather than logged, deliberately: core is imported by the Ink TUI, which renders to stdout while a file watcher re-parses in the background, and a dashboard server log is precisely the invisible-failure mode being fixed.

### Changed

- **The pre-commit dashboard-bundle gate now covers `tools/dev-workflow-core/src/`.** The dashboard takes core as a `file:` dependency and inlines it at bundle time, so a core-only edit changed the shipped dashboard artifact without touching dashboard source — and slipped past the gate. No published bundle is known to have shipped stale: the one historical core-only commit was a dead-code deletion, and a later rebundle swept it up before release. But nothing *forced* the two to move together, which is the property a gate is supposed to provide. The gate was observed failing on a core-only stage before being trusted.

### Note on existing PRDs

Correcting the denominator moves real numbers. A feature that previously read `complete` because a step was invisible will now correctly read `in-progress`, which un-hides it from the dashboard's `complete`-last sort and removes its Archive action. This is the bug surfacing, not a regression — the step was always outstanding.

**Anything archived on the strength of a 100% reading is worth re-checking.** The failure mode was silent and symmetric: a feature could reach `complete` with real work outstanding, and archiving it on that reading would have filed it away as finished. Restoring it from `.dev-archive/` costs nothing if the reading was right.

To find affected features, look for the new `warnings` key — it is present only when a marker could not be read:

```bash
for d in .dev/*/ .dev-archive/*/; do
  dev-workflow progress-summary --json --dir "$d" 2>/dev/null \
    | jq -r 'select(.warnings) | "\(.feature): \(.warnings|length) warning(s)"'
done
```

Measured against every feature in this repo (24 in `.dev/` and `.dev-archive/`), no count changed, so PRDs authored with the documented markers are unaffected.

## v1.39.4 - 2026-07-28

### Changed

- **The `prd-researcher` model pin moved from `/dev-plan`'s skill body into the agent's own frontmatter.** The Phase 2 research fan-out spawns 2–3 agents to grep the codebase for patterns and `file:line` references — work that wants a cheap model, not the session's. That choice was written as prose at the call site (`Use subagent_type=… and model=sonnet`), which bound it to that one line: anything else spawning `prd-researcher` silently got a different model, and a Claude-Code-only directive sat in the `SKILL.md` that Codex and other AgentSkills.io consumers read. `model: sonnet` now lives in `prd-researcher.md`'s frontmatter, so it holds regardless of caller and stays in the Claude-Code-only file. No behavior change on Claude Code — the research agents still run on Sonnet. `prd-planner` and `feature-reporter` remain deliberately unpinned: frontmatter `model` is a hard pin rather than a floor, and those two do the judgment work (phase decomposition, verify-every-claim review), so the session model should flow through to them.

## v1.39.3 - 2026-07-21

### Fixed

- **The dashboard and TUI no longer show a misleading `0/N` for sub-PRDs in the "redundant-hybrid" master-plan shape.** When a feature's `00-master-plan.md` fully enumerates its phases *with* inline steps AND its numbered sub-PRDs *also* keep their own `## Implementation Progress` tables, the same work is tracked in two places. `status-update` only writes the master plan (it owns the phases), so the sub-PRD tables never advance — yet the detail pane still rendered their frozen counters, e.g. a Foundation sub-PRD covering completed Phases 0–1 showing `0/10`. `buildFeatureDetail` now detects this shape — the master plan owns the phases (sub-PRDs don't outnumber them) and carries its own inline-step progress — and marks those sub-PRD counts non-authoritative (`countsAuthoritative: false`), so the web dashboard and TUI hide the dead `done/total` and fall back to the sub-PRD's own `**Status**` header. The ranged shape (sub-PRDs authoritative) and the stub-master shape (step-less master) are untouched — their sub-PRD tables remain the live source. New `master-hybrid-redundant` fixture plus `buildFeatureDetail` tests; all three bundles rebuilt.
- **`/dev-plan` now steers authors away from creating the redundant-hybrid shape in the first place.** The skill and the PRD templates gained a "single source of step tracking" rule: a phase's numbered steps live in exactly one file — either the master plan's Implementation Order (sub-PRD is narrative only) or, when the master collapses phases into step-less range headers, the sub-PRD's Implementation Progress table — never both.

## v1.39.2 - 2026-07-08

### Fixed

- **Running `/dev-wiki` from inside a single repo no longer wipes the cross-project wiki.** The skill scanned only the current git root (`wiki-index --generate --scan "$PROJECT_ROOT"`), and `generateWiki()` treated whatever project set it received as the complete truth — deleting every `projects/` symlink not in that set and overwriting `index.md`/`log.md` — so a wiki spanning many projects collapsed to just the one repo you happened to run from, recoverable only by re-running from the configured root or having the dashboard server running. The fix is defense in depth. The writer is now **non-destructive**: it unions the projects it scans with the ones already represented under `~/.dev-wiki/projects/` (re-scanned from their surviving symlinks) and prunes an entry only when its `.dev/` / `.dev-archive/` directory is genuinely gone from disk, so a narrow run can never erase another project. And scope is now **config-first**: a new `--ensure <root>` flag — which `/dev-wiki` now uses — registers the current repo into the shared dashboard config (`~/.config/dev-dashboard/config.json`) and then scans the full configured `scanDirs` set regardless of where the command runs; `--scan` stays as the power-user "scan only this" escape hatch and `--ensure` wins when both are given. Either mechanism alone closes the hole; together they make the loss impossible even when the config is absent or wrong. The new `ensureScanDir` writer is chokidar-free (it never pulls the dashboard's config runtime into the CLI), idempotent, and leaves a hand-edited invalid-JSON config untouched. Covered by new core + CLI tests — union preservation, the writer-safety repro, and `--ensure` scope/bootstrap/precedence; all three bundles rebuilt.

## v1.39.1 - 2026-07-06

### Fixed

- **The dashboard, TUI, and CLI now surface the full phase list for master-plan + numbered-sub-PRD features.** A plan whose Implementation Order collapses several phases into a range header (e.g. `### Phases 1–8:`) or delegates per-phase steps to numbered sub-PRDs was rendered with an incomplete, oddly-numbered phase list and an undercounted progress bar. Two narrow assumptions caused it: the phase parser matched singular `### Phase N:` headers only (so ranges vanished), and sub-PRD detection required the `NN-sub-prd-*.md` naming (so the common bare `NN-<slug>.md` form was invisible). `dev-workflow-core` now recognizes any numbered `NN-<slug>.md` sibling as a sub-PRD (a shared `isSubPrdFile`), and when the sub-PRDs enumerate more phases than the master plan parsed, they become the authoritative phase list, progress source, and gate/current-phase basis — so the summary card and detail pane agree and progress counts every sub-PRD's steps. The agent CLI (`progress-summary`, `status-update`) shares the same detection. All three bundles are rebuilt; a new `master-range-subprds` fixture plus unit tests cover the ranged shape.
- **The TUI detail pane keeps a gap between two-digit phase numbers and their titles.** Phase numbers rendered in a fixed two-column box, so numbers ≥ 10 filled it exactly and butted against the title (`10Remaining Safe Configs`). The number box now carries its own right margin, so every row separates cleanly while titles stay column-aligned. Regression test added.
- **`status-update` now writes to the sub-PRD file that owns a delegated phase, and can update its Implementation Progress table.** In the master + numbered-sub-PRD shape, phases whose steps live in a `NN-<slug>.md` sub-PRD — a collapsed range, or a Goal+GATE stub header in the master plan — previously resolved to the master plan and failed, because `updateStatus` only understood `### Phase N` inline steps. Resolution now routes a phase to its sub-PRD file whenever the master plan's `### Phase N` section carries no inline steps, and `updateStatus` learned to flip a sub-PRD's Implementation Progress table row (or set its `**Status**` field for a phase-level marker), guarded so a master plan is never mistaken for a sub-PRD. Master plans that own their phases inline are unchanged. Covered by new core + CLI tests.

## v1.39.0 - 2026-07-05

### Added

- **`/dev-dashboard-tui` — a terminal-native dev dashboard.** The same cross-project `.dev/` feature portfolio as the web `/dev-dashboard` — a recency-sorted project rail, per-feature status and progress, filter pills, and a detail pane — rendered natively in the terminal for SSH/tmux/no-browser workflows. It is read-only (v1), live-refreshes as PRDs change (a shared `dev-workflow-core` watcher drives a full rescan on every `.dev/` edit), and, like the web dashboard, is AI-tool-agnostic: it reads `.dev/` PRDs directly, so it works with any tool that writes them (Claude Code, Codex, etc.). Keybindings: `j`/`k`/`↑`/`↓` move the selection, `h`/`l`/`←`/`→` move focus across panes, `Tab` or `1`–`6` switch the filter, `Space` toggles session history, `q` quits.
- **User-launched foreground model.** A TUI is a foreground, interactive process that must own a real terminal, and the agent's `Bash` tool can only offer a detached pipe — so unlike `/dev-dashboard` (which backgrounds an HTTP server and reports a URL), the `/dev-dashboard-tui` skill hands the user the exact `launch.sh` command to run in their own terminal. `launch.sh` resolves the bundled entry relative to itself and `exec node`s it in the foreground — no port, no background process, nothing to stop.
- **Shared runtime hoisted into `dev-workflow-core`.** The dashboard's `state`/`config`/`watcher` runtime, `scanProjects`/`sortProjects`, `resolveScanDirs`, and `buildFeatureDetail` now live in `dev-workflow-core` (the chokidar-bearing pieces behind a dedicated `./live` subpath so they can never leak into the chokidar-free CLI or browser bundles), shared by the dashboard and the TUI rather than duplicated. The TUI ships as a self-contained **ESM** bundle (`tui/cli.mjs`) — Ink 7 + yoga-layout emit top-level awaits that a CJS bundle can't represent, and a user-launched TUI has no CJS constraint.
- **Compliance gates extended to the new package.** The pre-commit hook gained a TUI bundle-freshness check (plus `eslint`/`prettier` on staged TUI source) parallel to the existing Dashboard/CLI checks; `tests/test-scripts.sh` gained a `node --check` smoke test on the shipped `cli.mjs`; and the code-hygiene gate now covers `tools/dev-dashboard-tui` (knip baseline re-measured to 14 — the dashboard's own count dropped 16 → 13 from earlier dedup work, and the TUI adds one grandfathered export).

## v1.38.3 - 2026-06-24

### Fixed

- **Skill discovery scripts no longer abort with `root required` when the harness doesn't expand the `$PROJECT_ROOT` pseudo-variable.** The skills resolve the project root once (`discover.sh root`) and pass it back into later calls as `$PROJECT_ROOT`. Harnesses that substitute the captured value (e.g. Claude Code) work fine, but ones that pass the literal `$PROJECT_ROOT` get an empty string from the shell (it isn't a real env var, and shell state doesn't persist between tool calls), which tripped `${1:?root required}` in `discover.sh` / `validate.sh` / `worktree-setup.sh` and failed `/dev-resume` (and the other skills) at the first discovery step. The root argument now falls back to the same `git rev-parse --show-toplevel || $PWD` detection that `discover.sh root` already uses when it arrives empty, so the scripts self-heal regardless of harness. The explicit path arguments in `validate.sh` stay required. Synced across all skill copies; a regression test covers the empty-root fallback.

## v1.38.2 - 2026-06-23

### Changed

- **De-duplicated CLI and dashboard internals flagged by the code-hygiene gate (duplication 4.02% → 2.22%, no behavior change).** Three copy-paste clusters were collapsed behind single sources:
  - The `list`, `search`, and `wiki-index` CLI commands each carried ~150 lines of identical scan-directory resolution (resolve from `--scan` / dashboard config / cwd, read the dashboard config, expand `~`, match a project). That logic now lives in one `scan-dirs.ts` module the three commands import.
  - The dashboard's `FeatureRow`, `ReportView`, and `SearchPanel` each defined the same `STATUS_CONFIG` map of per-status badge labels and Tailwind classes. It is now a single `getStatusConfig()` helper that also centralizes the shared `?? 'no-prd'` fallback.
  - `scanProjects`' near-identical `.dev` and `.dev-archive` scan loops now share two small helpers (`readSubdirNames`, `getOrCreateProject`).

  New unit tests cover the extracted CLI scan-dir module and the dashboard status-config helper; the scanner's existing suite already exercises both loops. Both bundles are rebuilt.

## v1.38.0 - 2026-06-23

### Added

- **Wiki enrichment for cross-feature recall.** The index layer that `/dev-plan` consults for prior art no longer renders blank cards or leans on five thin metadata fields alone. `extractSummary` now walks a fallback heading ladder (`## Executive Summary` → `## Overview` → `## Summary` → `## Background` → first prose paragraph → H1) instead of matching `## Executive Summary` only, so PRDs written with any common heading get a real summary. A new deterministic keyword-tag tier in the parser derives tags from headings, backtick-quoted file paths, and capitalized identifiers, and those flow into the `Feature` type, the wiki index/log tables, and the search index. Tags are also read from PRD YAML `tags:` frontmatter when present, so a feature's tags are the union of authored frontmatter and derived keywords. All of this is pure-Node and deterministic — no LLM, no network — so the dashboard's 500ms wiki-regen path is untouched. The optional LLM concept-tag tier (an `--enrich` step that would write capability/domain tags into frontmatter) is intentionally deferred to a future release; it needs no rework to add, since the frontmatter read path ships here.
- **Session-history consolidation for bounded resume.** On long-running features, `/dev-resume` previously either truncated to the last few sessions (dropping most of the narrative) or loaded the entire session log plus every decision bullet ever recorded. `/dev-checkpoint` now distills the older session tail into a compact `session-digest.md` once a feature crosses ten sessions, modeled on `/dev-wrapup`'s feedback compaction: a two-tier digest of an aggregate narrative plus a bounded, still-relevant decision set. The digest lives in its own file — never as a `## Session N` block in `session-log.md`, which would inflate the session counter — composed by the checkpoint LLM (already in the room) and persisted by a new WRITE-only `session-consolidate` CLI command. `checkpoint-write` now reports a `consolidationDue` signal so the skill knows when to run the step; below the threshold, behavior is identical to before.

### Changed

- **The `resume-context` JSON schema changed (breaking for direct consumers).** `sessionHistory` is renamed to `recentSessionHistory` (the recent raw session window); a new `sessionDigest` field carries the distilled older-session digest, or `null` below the consolidation threshold; and `accumulatedDecisions` is now bounded — when a digest exists it is the digest's carried-forward decisions plus the recent window's decisions, rather than the full union across all sessions. The CLI and the `/dev-checkpoint` / `/dev-resume` skills ship together in this release, so there is no break for end users — the note matters only for anything reading `resume-context --json` directly. Both bundles are rebuilt; the dashboard bundle now carries the deterministic tag code so its wiki regeneration renders the Tags column.

### Fixed

- **Reproducible dashboard bundle.** The bundled dashboard client baked the wall-clock build date into its content, so rebuilding on a different calendar day changed the Vite asset hash and dirtied the committed bundle even when no source had changed. The build date now derives from this CHANGELOG's entry for the current version, so a given version always rebuilds to a byte-identical client bundle.
- **Green `dev-workflow-core` build.** Dropped a dead variable initializer in the master-plan tag parser (`extractFrontmatterTags`) that tripped eslint's `no-useless-assignment` rule and left `npm run build` failing on the core package.

## v1.37.1 - 2026-06-22

### Security

- The build transform that removes `gray-matter`'s dead JS-frontmatter engine now strips the **entire `engines.javascript` registration**, not just its `eval()` call. Neutralizing only the call left the surrounding string-building scaffolding (`'(function(){ return ' + str + '}())'`) in the minified bundle, which an LLM-based scanner still reads as a remote-code-execution sink even with zero literal `eval(`. Replacing the whole engine with an inert throwing stub leaves nothing to cite. Behavior is unchanged — that engine is dead under the YAML-only `safeLoad` path the parser uses — and the guard still fails the build if a dependency bump relocates the block. Applies to both the CLI bundle and the dashboard server bundle.
- `/dev-wiki` now frames the cross-project `.dev/` and `.dev-archive/` markdown it scans as **untrusted data, not instructions** — catalogued, never obeyed. A new "Untrusted Input" section foregrounds that generation is deterministic and CLI-bound, that the skill has no `Edit`/`Write` capability and runs no command found inside a PRD, and that the generated wiki is itself a catalog of untrusted metadata for downstream readers. This mirrors the `/dev-review` untrusted-input scoping shipped in 1.37.0 and targets the prompt-injection category on the skill.

## v1.37.0 - 2026-06-22

### Security

- The bundled `dev-workflow.cjs` CLI now ships with **zero dynamic-code-execution primitives**. A guarded esbuild transform strips `gray-matter`'s `eval()` (its optional JS-frontmatter engine) and `js-yaml`'s `new Function()` (the `!!js/function` type) from every shipped copy at build time — both were dead code under the YAML-only `safeLoad` path the parser actually uses, so PRD parsing is byte-for-byte unchanged. This removes the remote-code-execution surface that drove the `/dev-wiki` security rating and the `usesEval` dependency alerts on the bundle. The transform is guarded — the build fails if a dependency bump relocates either pattern, so a primitive can never silently re-ship — and a bundle smoke test that runs the real `.cjs` (not the TS source, which never loads the shipped artifact) is now part of the test suite.
- `/dev-review` now treats every PRD, checkpoint, and diff it ingests as **untrusted data, not instructions**. The `feature-reporter` subagent receives that markdown wrapped in XML-like boundary markers (`<prd-content>`, `<checkpoint-content>`, `<diff>`), behind a foregrounded mandatory user-review gate, with its `Edit` capability scoped to the feature's own `.dev/` docs — mirroring the structure that keeps `/dev-checkpoint` from being flagged for the same prompt-injection category. The boundary is enforced in both the skill and the bundled `feature-reporter` agent.
- `/dev-wiki`'s filesystem writes are now documented as bounded to `~/.dev-wiki`, covering both the CLI generator and the dashboard write site.

### Changed

- The dev-dashboard server now binds to **`127.0.0.1` (loopback) by default** instead of `0.0.0.0`. LAN exposure is opt-in via `--lan`, `--host <addr>`, or `DEV_DASHBOARD_HOST` (precedence: CLI > env > stored > default), and a LAN bind logs a warning at startup. The bind host is intentionally **not** settable through the HTTP API, so a web request can never flip the server to a LAN-exposed address. The dashboard port file is now read by a committed `read-port.cjs` (config path passed as an argv, not string-interpolated) instead of an inline `node -e`, removing the last dynamic-code surface from the launch path.

### Removed

- The dev-dashboard `~/.local/bin` shim-install chain — `install.sh`, `check-install.sh`, and the runtime `chmod`/`node -e` they relied on. The `/dev-dashboard` skill now launches `start.sh`/`stop.sh` directly by absolute path, and skills already invoke the bundled CLI by absolute path, so the shims had no load-bearing consumer. Removing the install capability outright (rather than hardening it) clears the `COMMAND_EXECUTION` driver behind the dev-dashboard rating. Existing user-installed shims keep working but are now unmanaged.

## v1.36.0 - 2026-06-17

### Changed

- `/dev-review` now produces a **concise, scannable** report — a header plus three sections (a deviations table, future-affecting constraints as bullets, and an untested-areas table), each row carrying a verdict chip (✅ / 🔶 / 🔴) and a `file:line` — instead of the previous four-section prose report. It is built for the architect who knows the overall picture and triages in under a minute. The `feature-reporter` agent still explores the codebase deeply (checkboxes are not trusted) and is now explicitly guarded against over-claiming — scope a "unused" claim precisely, verify before characterizing — but the deliverable is tables and bullets, not a wall of prose.
- After presenting, `/dev-review` offers to apply the documentation corrections it surfaces (the report's "Your call" column) back to the feature's PRD and checkpoint, per item on explicit confirmation. The skill's scope widened from review-only to report-plus-doc-write-backs: it may now `Edit` **only** the feature's own `.dev/<feature>/` PRD and checkpoint markdown, and never code.

### Removed

- The `/dev-review` "save to `.dev/<feature>/review.md`" step. The saved report was read by nothing — not the dashboard, the wiki, or any skill — so it produced a parallel artifact with no downstream consumer. Its durable value (the doc corrections) now flows into the PRD and checkpoint that future sessions actually read.

## v1.35.0 - 2026-06-12

### Added

- `/dev-review` skill: generates an architect-readable PRD-vs-implementation alignment report. It spawns a fresh `feature-reporter` subagent that explores the codebase (rather than trusting PRD checkboxes) and reports in four sections — deviations first, then what was built and how it works, the limits imposed by architectural constraints, and what remains untested. The audience is the architect who designed the feature but has not read the code. It is review-only: it never edits project files, never emits verdict tags, and writes `.dev/<feature>/review.md` only after explicit confirmation. Use it when a feature's implementation is finished (or nearly), before final testing. `/dev-resume` now suggests it at the final phase gate.

### Changed

- `/dev-checkpoint` now asks and executes the branch/worktree and commit decisions **before** updating PRD markers and writing the checkpoint, instead of after. Previously a branch created at the end of the skill landed after the checkpoint was written, so the next `/dev-resume` saw a branch mismatch and reported `drifted`. With commit-first ordering the saved checkpoint records the branch and commit the session actually ends on; the marker edits and checkpoint files written after the commit are honestly recorded as `uncommittedChanges: true` and swept into the next session's commit. The worktree sub-flow retargets all paths into the worktree and defers the "restart in the worktree" instruction to the final summary, so the checkpoint is written before the user is told to leave. Declining the commit no longer ends the skill early — the checkpoint is still saved.

### Removed

- The `dev-judge`, `dev-afk`, and `dev-quiz` skills, along with all their supporting machinery: the `phase-reviewer` agent, verdict parsing in `dev-workflow-core` (`parseVerdict`/`parseFeedback`/the `Verdict` type and fixtures), AFK-runnability classification (`afk-runnable.ts`), and the `--afk` flag plus `afk` JSON field on the `dev-workflow list` command. These were built around ralph-loop-driven unattended automation and have not been used in real projects; Claude Code's native `/loop` supersedes `dev-afk`, and `dev-judge`/`dev-quiz` mainly existed as its quality gates. The `list` command itself remains as a general feature-listing tool.

## v1.34.0 - 2026-06-03

### Changed

- User-local command shims (`dev-workflow`, `dev-dashboard`, `dev-dashboard-stop`) installed by the dev-dashboard skill are now **self-resolving across versions**. Previously each shim baked the absolute path of the marketplace-cache version it was installed from (`…/cache/dev-workflow/dev-workflow/<version>/…`), so every `/plugin update` left the shims pointing at the old, now-superseded bundle until the install script happened to be re-run — the standalone `dev-workflow` command and any shim-launched dashboard silently kept running stale code. For a cached install the shim now bakes only the version-stripped root and resolves the newest installed version at runtime, so a `/plugin update` is picked up with zero reinstall. The body is version-independent, so `check-install.sh` no longer reports a freshly-updated install as `stale`, and an older version-pinned shim upgrades cleanly to the self-resolving form on the next install run. Contributor-mode shims (pointing at the repo's `plugins/` tree) are unchanged.

### Added

- `dev-dashboard --restart` (and `start.sh --restart`): stop any running bundled dashboard server — across cache versions — then start a fresh one from the newest bundle, in a single command. Intended for use right after a `/plugin update` to reload the long-lived server, which a code update alone can't refresh.
- Regression coverage: the install suite builds a fake multi-version marketplace cache and asserts a shim installed from an older version runs the newest at runtime and tracks a newly-appeared version with no reinstall; the stop suite statically asserts the `--restart` wiring without spawning or killing a server (so it can't disturb a developer's real dashboard).

## v1.33.0 - 2026-06-03

### Added

- The status-marker parser now recognizes `⏹️` (emoji) and the words `MERGED`, `CLOSED`, and `DEFERRED` as resolved markers, alongside the existing `✅`/`⏭️`/`⛔`/`DONE`/`SHIPPED`/`DROPPED`/`SKIPPED` set. These show up naturally when an effort is wrapped up — a phase noted `✅ MERGED end-to-end`, an investigation `✅ CLOSED`, a track `⏹️ DEFERRED` to a future PRD — but were previously invisible to the parser, so a feature that was genuinely done still read as `gate`/`in-progress` and never surfaced the dashboard's Archive action. The new tokens are added everywhere markers are counted: numbered and bullet step counters, the sub-PRD Implementation Progress table, the leading prose phase-marker line, and the `**Status**:` header fallback. Deferred work is treated as terminal (resolved), consistent with how `⛔ Dropped` and `⏭️ Skipped` already behaved.
- `normalizeEmoji()` maps the `:stop_button:` shortcode to `⏹️`.
- Test fixtures extended to cover the new markers: `master-with-prose-status/` gains `✅ MERGED`, `⏹️ DEFERRED`, and `✅ CLOSED` phases, and `subprd-mixed-steps/` gains a `⏹️ Deferred` step row.

## v1.32.1 - 2026-06-01

### Fixed

- Sub-PRD step counting in `dev-workflow-core` no longer silently drops steps whose row format deviates from `| **N** |`. The Implementation Progress row regex in `parseSubPrd()` previously required a purely-numeric, bold step identifier, so any track-lettered or dotted ID (`3A`, `3A.1`, `3G`) and any non-bold ID (`| 1 |`) was skipped — undercounting totals and, worse, hiding completed work (e.g. a shipped `✅` step labelled `3G` reported the whole sub-PRD as `0/3 Not Started`). The regex now accepts an optionally-bold identifier that merely starts with a digit (`\*{0,2}(\d[\w.]*)\*{0,2}`), so the `| Step |` header and `|---|` separator rows still never match. `SubPrdStep.number` changed from `number` to `string` to preserve IDs faithfully (`"3A.1"`), and step descriptions are now captured in the same pass instead of a second whole-document scan.
- The `⛔` (Dropped) marker is now recognized everywhere step markers are counted — both the sub-PRD table and the phase-level numbered/bullet step counters — and counts as resolved (like `⏭️` Skipped), so a sub-PRD with a dropped track can still reach `complete` instead of being stuck `in-progress`.
- New regression fixture `subprd-mixed-steps/` exercises track-lettered, plain non-bold, and `⛔`-dropped rows in one table.

## v1.32.0 - 2026-05-24

### Added
- Cross-project full-text search across core, CLI, server API, and dashboard UI. Type natural queries like "forge migration" in the dashboard search box to instantly find matching features across all projects with status badges, progress bars, and contextual snippets.
- `searchFeatures()` pure function in `dev-workflow-core` with multi-word AND matching across name, summary, nextAction, branch, and currentPhase fields.
- `search` CLI command with `--query`, `--project`, `--status`, `--scan`, `--max`, `--json` flags.
- `GET /api/search?q=&project=&status=` server route backed by in-memory project state.
- SearchPanel overlay component with keyboard navigation, term highlighting, loading skeletons, and results grouped by project.

## v1.31.0 - 2026-05-23

### Added
- Wiki generator: cross-project markdown wiki from `.dev/` and `.dev-archive/` PRDs, auto-generated by the dashboard server and available via `dev-workflow wiki-index --generate` CLI. Browsable in Obsidian, queryable by skills as lightweight RAG.
- Dashboard server integration: `wikiDir` config option, debounced wiki regeneration on all state changes, `GET /api/wiki` endpoint serving the wiki index as JSON.
- `wiki-index` CLI command with `--json`, `--generate`, `--scan`, `--out` flags.
- `/dev-wiki` skill for on-demand wiki generation and Obsidian vault setup.
- `/dev-plan` now consults `~/.dev-wiki/index.md` for cross-project prior art before researching (skips silently when absent).
- `/dev-resume` optionally references `~/.dev-wiki/index.md` for cross-project context when reading key files.

## v1.30.4 - 2026-05-21

### Fixed

- `dev-dashboard-stop` now stops a dashboard server still running from a prior version's cache path after `/plugin update`. The `find_pids()` helper in `plugins/dev-workflow/skills/dev-dashboard/scripts/stop.sh` previously matched processes against the current install's absolute `SERVER_ENTRY` path, so a server launched from `…/cache/dev-workflow/dev-workflow/1.30.3/skills/dev-dashboard/dashboard/server/index.cjs` was invisible to a `dev-dashboard-stop` invoked from the 1.30.4 cache — the stale process kept the port and the next `dev-dashboard` start either failed or silently picked a different port. The helper now matches on `SERVER_ENTRY_PATTERN="/skills/dev-dashboard/dashboard/server/index.cjs"`, the stable path suffix shared by every cached or contributor-mode install. This is the same class of cross-version staleness fixed for the workflow CLI shim in v1.30.3. New `tests/test-dev-dashboard-stop.sh` regression test spawns a fake bundled server at a cross-version-shaped path and asserts the pattern matches it via `pgrep -f`; the test deliberately does not invoke `stop.sh` end-to-end so it never disturbs a developer's real running dashboard.

## v1.30.3 - 2026-05-21

### Fixed

- `/dev-dashboard`'s install script now refreshes the `dev-workflow` CLI shim across plugin upgrades instead of marking it as `conflict`. `is_managed_workflow_shim()` (in `plugins/dev-workflow/skills/dev-dashboard/scripts/install.sh`) and its companion `workflow_is_managed()` (in `check-install.sh`) previously only recognized a shim as theirs if it pointed at the *current* version's exact target path or the contributor-mode `/plugins/dev-workflow/bin/dev-workflow.cjs`. Any shim written by a prior version (e.g. one pointing at `…/cache/dev-workflow/dev-workflow/1.29.0/bin/dev-workflow.cjs`) was treated as foreign, so terminal calls to `dev-workflow` stayed pinned to the old bundle even after `/plugin update` brought down the new version. The matchers now also accept any shim whose body contains both `/cache/dev-workflow/dev-workflow/` and `/bin/dev-workflow.cjs`, so the installer rewrites it to the current target on the next run. New regression test in `tests/test-dev-dashboard-install.sh` locks in the cross-version refresh path while keeping the existing "unrelated command" conflict guard intact.

## v1.30.2 - 2026-05-21

### Fixed

- `/dev-dashboard` and the CLI now read phase status correctly for master + sub-PRD plans. When a phase in `00-master-plan.md` delegates to a sub-PRD (no enumerated steps in the body — just a `See [sub-prd]` pointer and a status sentence like `✅ **DONE** (date): …`), the parser previously read the phase as `not-started`, so `currentPhase` could stay stuck on a phase that had actually shipped across many sessions. `extractPhases` in `tools/dev-workflow-core/src/parser.ts` now scans the first content line under each phase heading (skipping blanks and an optional `See [link]` pointer) for an emoji status marker plus one of DONE / SHIPPED / COMPLETE / DROPPED / SKIPPED / NOT STARTED / TODO / IN PROGRESS. Unrelated emoji deeper in the section don't trigger the fallback. New parser fixture `master-with-prose-status` covers the five common marker shapes.

## v1.30.1 - 2026-05-13

### Fixed

- `/dev-dashboard` no longer goes stale when chokidar misses a filesystem event. The watcher in `tools/dev-dashboard/src/server/watcher.ts` reacts to `add`/`change`/`unlink` events from chokidar v4, which on macOS uses Node's native `fs.watch` (no fsevents) and can silently drop events — especially across sleep/wake on long-running processes. New features added to `.dev/` after the dashboard started could remain invisible until restart. A 5-minute periodic rescan in `tools/dev-dashboard/src/server/index.ts` now calls `scanProjects()` against the current scan dirs, diffs the result against the in-memory state, and broadcasts `full_refresh` only when something changed (no needless client re-renders on idle ticks).

## v1.30.0 - 2026-05-09

### Dashboard detail panel polish

The feature detail panel in `/dev-dashboard` gets three coordinated upgrades that change how you read your in-flight work.

**What you'll notice:**
- **Markdown rendering for NEXT ACTION, DECISIONS, and BLOCKERS.** Headings render as small uppercase sky-tinted labels, numbered lists get muted Plex Mono numerals, and inline `code` shows up as cyan terminal chips — your checkpoint markdown finally renders the way you wrote it instead of as one wall of plain text.
- **Open-externally toolbar.** Three ghost icon buttons in the new panel header open the feature's `checkpoint.md` in the OS default app, reveal it in Finder/Explorer, or open a terminal at the feature directory. macOS and Linux paths are clean; Windows terminal mode is best-effort (`wt.exe` if present). The Archive/Restore button moves to the far right of the same header bar.
- **Session History collapsible.** A new section at the bottom of the panel surfaces parsed `session-log.md` entries — newest first, sky border + LATEST pill on the freshest entry, slate on older ones. Each entry has its own collapse state; the top two newest start expanded.

### Added
- `POST /api/projects/:project/features/:feature/open` route in the dashboard server. Takes a mode enum (`open` | `reveal` | `terminal`) and dispatches per-platform launchers via `execFile` with discrete arg arrays — the client never sends a path, so there's no shell-injection surface.
- `marked@^15` for client-side markdown rendering. Scoped CSS lives under `@layer components` in `styles.css` so Tailwind utilities still win the cascade if you need to override on a specific instance.
- `sessionLog` field on `FeatureDetail` API responses (populated array when `session-log.md` exists, `null` when absent).
- `parseSessionLog` and `SessionLogEntry` re-exported from the dashboard server's parser.
- Mockup at `.dev/dashboard-detail-ui-enhancements/mockup.html` (gitignored) — visual reference for the redesigned panel.

### Fixed
- Features with a complete master plan and a pending sub-PRD no longer show as `complete`. The parser was only consulting sub-PRD step counts when the master plan had zero inline steps, so any sub-PRD added as an extension after the original feature shipped was invisible to the dashboard, the CLI, and `/dev-afk`. `parseFeature` now adds sub-PRD step counts to the master plan total whenever the master plan is fully complete, and `currentPhase` falls back to the first pending sub-PRD phase so AFK can pick up the work. The in-progress case is unchanged — sub-PRDs there typically describe master-plan work in detail and combining the two would double-count.

### Internal
- 116 dashboard tests passing (108 prior + 6 markdown helpers + 7 open route + 2 sessionLog API).
- New `tools/dev-dashboard/src/client/lib/markdown.ts` with `render()` / `renderInline()` helpers, configured once at module load with `{ gfm: true, breaks: false }`. Trust boundary documented inline (local PRD content; layer DOMPurify here if the surface ever extends to remote content).
- The existing watcher already picks up `session-log.md` changes — no extension needed.
- New parser fixture `master-complete-subprd-pending` covering the additive aggregation case (4 master plan steps done + 3 sub-PRD steps pending → 4/7, status `active`).

### Configurable terminal + tabbed Configuration panel

The Configuration panel that opened from the gear icon used to be a single scan-dirs form. It now hosts four tabs, and the previously-hardcoded terminal that opens from the feature toolbar's terminal icon is finally user-pickable.

**What you'll notice:**
- **Pick your terminal app.** Configuration → Terminal lets you choose from a preset dropdown (Terminal, iTerm2, WezTerm, Ghostty, Kitty, Alacritty, Warp on macOS; gnome-terminal, Konsole, WezTerm, Kitty, Alacritty on Linux; Windows Terminal, WezTerm, Alacritty on Windows). Custom… reveals discrete Command + Arguments fields with `{{cwd}}` substitution at launch. The setting persists per platform, so a synced `~/.config/dev-dashboard/config.json` keeps each OS's preference intact when you save from another.
- **Tabbed Configuration.** Scan directories / Terminal / Notifications / About, with proper WAI-ARIA `role="tablist"` semantics and arrow-key navigation (Left/Right/Home/End cycle focus and activate).
- **Notifications toggle.** A new `role="switch"` control persists your preference alongside the rest of the dashboard config. The runtime daemon hasn't shipped yet — the toggle just remembers the choice for when it does.
- **About tab.** Read-only summary of the plugin version, config file path, platform, and counts of watched projects and features. Useful when reporting issues or sanity-checking what the dashboard is actually scanning.

### Added
- `terminal: { darwin?, linux?, win32? }` field on `DashboardConfig`, with each entry either a preset id string or `{ cmd, args[] }` for custom mode. POSTs merge per-platform so a save from one OS doesn't clobber the others; sending `null` for a platform clears that entry.
- `DashboardConfigResponse` wrapper on `GET` and `POST /api/config` carrying `platform` / `version` / `configPath` alongside the persisted config — the client About tab and the platform-aware Terminal tab fetch in one round-trip.
- `tools/dev-dashboard/src/server/terminal-presets.ts` with `KNOWN_TERMINALS` registry and a pure `resolveTerminalCommand()` resolver. Each preset carries a `(cwd) => { cmd, args }` recipe; the open-route's terminal mode consults the user's setting first and falls back to `buildOpenCommand` when nothing's configured. Discrete-args invariant preserved end-to-end — no shell parsing, no `.split(' ')`, never an `exec()` call.
- `tools/dev-dashboard/src/client/terminal-presets.ts` with the matching label table plus form-state helpers (`TerminalDraft`, `deriveTerminalDraft`, `draftToSetting`, `isTerminalDraftDirty`).
- Inline `Toggle` primitive in `ConfigurationPanel.tsx` (`<button role="switch">` with `aria-checked` + `aria-labelledby`, native Space/Enter, focus ring) — single-consumer for now, ready to lift when a second toggle appears.
- `tools/dev-dashboard/src/server/version.ts` exporting `VERSION` via an esbuild `define: { __VERSION__ }` that reads `.claude-plugin/marketplace.json` at bundle time, so the About tab shows the user-installed plugin version instead of `tools/dev-dashboard/package.json`'s internal `0.1.0`.
- Mockups at `.dev/dashboard-detail-ui-enhancements/terminal-config-mockup-v2.html` and the v1 (gitignored) — visual reference for the tabbed panel.

### Internal
- 150 dashboard tests passing (116 prior + 23 preset-resolver cases in the new `terminal-presets.test.ts` + 11 GET/POST round-trip and security cases in `api.test.ts`).
- `ConfigurationPanel.tsx` refactored from a single form into a tabbed shell. All four tab subcomponents (`ScanDirsTab` / `TerminalTab` / `NotificationsTab` / `AboutTab`) live inline per the single-consumer rule. Tab panels mount unconditionally and toggle visibility via the `hidden` attribute, keeping DOM stable across switches.
- `App.tsx` form state for terminal and notifications mirrors the scan-dirs trio (`{draft, saving, saveError}`); response from `POST /api/config` is treated as authoritative for `dashboardConfig`, then the local draft is re-derived from the server's view.
- Per-platform `terminal` payload merge happens server-side in `api.ts` after a fresh `readStoredConfig()`, so two clients editing different platforms never race past each other.

## v1.29.0 - 2026-05-07

### Plan and phase review skills, AFK preflight CLI, AFK loop via ralph-loop

Two new review skills (`dev-quiz` for plans, `dev-judge` for phases), a `dev-workflow list` terminal preflight that mirrors the dashboard, and a `/dev-afk` skill that drives unattended phase implementation through the [`ralph-loop`](https://github.com/anthropics/claude-plugins-official) plugin from the official Claude marketplace.

**What you'll notice:**
- New `/dev-quiz` skill grills a `.dev/<feature>/` plan against a 7-criterion rubric (structural plus substantive: load-bearing assumptions, failure modes, counterfactual sanity) and emits `<verdict>pass|revise|escalate</verdict>` with concrete feedback.
- New `/dev-judge` skill does the same for a completed phase's diff, judging it against the sub-PRD's acceptance criteria. Ships a `phase-reviewer` agent.
- New `dev-workflow list` CLI command lists features grouped by project and flags which are AFK-runnable (`--afk`), with JSON output (`--json`), scan-dir overrides (`--scan`), and status filters.
- New `/dev-afk` skill loops a feature's pending phases unattended by composing `/dev-resume` → implement → `/dev-checkpoint` → `/dev-judge` and handing the loop to `/ralph-loop`. Best fit is 1-3 phase features; longer features hit ralph's session-context limits.
- `/dev-dashboard` first-run install now manages three commands instead of two: `dev-dashboard`, `dev-dashboard-stop`, and `dev-workflow`. An unrelated pre-existing `dev-workflow` on `PATH` is reported as a conflict and dashboard install still completes; the dashboard is never blocked by a workflow-CLI conflict.

### Added

- `dev-workflow list` CLI command with `--scan`, `--afk`, `--all`, `--project`, `--status`, `--json`, and `--dir` flags. Reads scan dirs from `~/.config/dev-dashboard/config.json` when `--scan` is omitted.
- `getAfkRunnableInfo` classifier in `dev-workflow-core` — pure helper that consumes a `Feature` shape and returns a runnable / not-runnable verdict with a reason string. Shared between the CLI and any future runner.
- `parseVerdict` and `parseFeedback` helpers in `dev-workflow-core`. Verdict parsing is first-class, not stdout-grep.
- Three skills under `plugins/dev-workflow/skills/`: `dev-quiz/` (plan rubric + REVIEW-ONLY guard), `dev-judge/` (phase rubric + `phase-reviewer` agent), and `dev-afk/` (ralph-loop driver + prompt template).

### Changed

- `extractXmlTag` in `dev-workflow-core` returns the last match instead of the first, so quoted example `<verdict>` blocks in SKILL.md or rubric.md cannot contaminate verdict parsing. Single-occurrence checkpoint tags (`<context>`, `<decisions>`, etc.) are unaffected.
- `/dev-dashboard` first-run install contract was extended to cover the new `dev-workflow` shim, with new `workflow_status` (`installed | missing | stale | conflict`), `workflow_shim`, `workflow_target`, and `workflow_conflict` lines from `check-install.sh`. Dashboard install is decoupled from workflow-CLI install state so the dashboard always launches.

### Fixed

- `/dev-afk` prompt template stripped of backticks (and any shell-active characters). The composed prompt is interpolated into ralph-loop's `$ARGUMENTS` and re-evaluated by zsh in a double-quoted context downstream — backticks were silently triggering command substitution and replacing every `/dev-resume`, `/dev-judge`, and feature-name reference with empty strings, so the loop would activate with a broken prompt. Added a regression check in `tests/test-scripts.sh` that asserts the prompt body has no `` ` ``, `$`, or `!`.

## v1.28.1 - 2026-04-17

### Fixed

- `/dev-checkpoint` no longer fails with `Bad control character in string literal` when the checkpoint context contains multi-line markdown. Step 8 now writes the JSON to `.checkpoint-input.json` and passes its path to the CLI instead of piping it through `echo '...'`, which was mangling literal newlines inside string values.

### Changed

- `checkpoint-write` CLI accepts `--input-file <path>` in addition to `--stdin`. Exactly one of the two is required. `--stdin` still works for programmatic callers that can produce escaped JSON reliably.

## v1.28.0 - 2026-04-13

### Smarter checkpoints, faster resumes

Checkpoints and resumes are now powered by deterministic CLI commands instead of LLM-generated markdown. This means your checkpoint files are always format-compatible with the parser — no more drift from hand-edited markdown — and resuming a session takes **one tool call** instead of six.

**What you'll notice:**
- **`/dev-checkpoint`** no longer writes markdown by hand. It composes structured data and pipes it to a CLI that handles formatting, writing, and session-log appending. Your checkpoints are guaranteed compatible with the parser every time.
- **`/dev-checkpoint`** also marks PRD steps as complete using a CLI command (`status-update --step N --marker done`) instead of manual file edits — no risk of accidentally changing other content.
- **`/dev-resume`** loads everything in a single call (`resume-context`). Instead of making 6 separate tool calls and reading the full master plan, it receives a pre-organized context packet with your current phase PRD, session history, and accumulated decisions across all sessions.
- **Session continuity** — each checkpoint automatically archives the previous one to `session-log.md`. When you resume, you see decisions and context from *every* session, not just the most recent one. No more re-typing or hallucinating past decisions.
- **Better error handling** — both skills now explicitly check CLI exit codes. If a command fails, you'll see the error instead of silently continuing with missing data.

### Changed
- `dev-checkpoint` skill — Steps 4, 7-8 delegate to CLI commands. LLM composes *what* to say; CLI handles *how* it's formatted and written.
- `dev-resume` skill — Steps 2-5 collapsed into single `resume-context` call. Step numbering simplified from 0-8 to 0-7.

### Internal
- Added `writeCheckpoint()`, `updateStatus()`, `parseSessionLog()` to `dev-workflow-core`
- Added `checkpoint-write`, `status-update`, `resume-context` CLI commands to `dev-workflow-cli`
- ESLint added to core and CLI build pipelines
- 162 tests passing (105 core + 57 CLI)

## v1.27.2 - 2026-04-11

### Fixed

- `gate-check` now always exits 0 on success (uses JSON `atGate` field for status instead of exit code 2). Prevents parallel tool call cancellation when LLM runs `gate-check` alongside other commands.

## v1.27.1 - 2026-04-09

### Fixed

- Fixed `gate-check` failing (exit code 2) for features using sub-PRDs instead of `### Phase N:` headers in the master plan.
- Fixed `parseSubPrd` ignoring `**Status**` header field when no Implementation Progress table is present.
- Fixed `parseFeature` not detecting gate status from sub-PRD completion states.

## v1.27.0 - 2026-04-09

### Added

- Extracted shared workflow core (`dev-workflow-core`) from dashboard for unified `.dev/` parsing across all consumers.
- Added agent-first CLI (`dev-workflow-cli`) with four commands: `feature-show`, `progress-summary`, `gate-check`, `checkpoint-read`.
- CLI bundle distributed as self-contained `dev-workflow.cjs` copies inside each skill for portability.
- Added CLI drift protection in pre-commit hook and cross-skill sync checks in test suite.

### Changed

- Migrated dashboard to consume shared `dev-workflow-core` instead of owning parsing logic directly.
- Updated `dev-resume` skill to use CLI for checkpoint/feature loading instead of context-loader agent.
- Updated `dev-checkpoint` skill to use CLI for progress/gate state instead of checkpoint-analyzer agent.
- Updated `dev-plan` skill to verify PRD structure via CLI after creation.
- Added mechanical `gate-check` enforcement to `dev-resume` phase gates.

### Removed

- Removed `context-loader` agent (replaced by CLI in dev-resume).
- Removed `checkpoint-analyzer` agent (replaced by CLI in dev-checkpoint).
- Removed stale `ExitPlanMode` reference from dev-plan.

## v1.26.4 - 2026-03-28

### Added

- Added a Configuration button in the dashboard header so you can reopen scan-folder settings after setup and update which folders dev-dashboard watches.

## v1.26.3 - 2026-03-28

### Added

- Added explicit first-run scan-directory onboarding to dev-dashboard, so new installs now ask which folders to scan instead of silently assuming `~/code`.

### Changed

- Changed fresh dev-dashboard setup to start in an onboarding state while leaving existing configured installs untouched.
- Updated the dashboard docs and release metadata to match the new first-run scan-root flow.

## v1.26.2 - 2026-03-28

### Added

- Added compact and detailed view modes to the activity report.
- Added a worked-days metric to report features, with fallback date logic when `Created` is missing.
- Added a hover-only `Go to feature` action in the activity report that opens the matching feature in project view.
- Added compact and detailed project-list controls near search in the projects view.

### Changed

- Sorted activity report projects with active or stale work first, then other non-archived projects, then archived-only projects.
- Persisted the selected report date preset so the active period chip survives reloads and view switches.
- Changed the projects-view compact/detailed control to collapse or expand project cards globally instead of changing feature row content.
- Moved the report compact/detailed control next to the project selector and switched it to icon buttons with tooltips.
- Synced the dashboard build stamp to the marketplace version.

### Fixed

- Fixed activity report completion stats for fully completed features.
- Fixed missing worked-days labels for features that have progress but no explicit `Created` metadata.

## v1.26.1 - 2026-03-28

### Changed

- Bumped the marketplace version to `1.26.1`.

### Fixed

- Fixed activity report completion stats.
- Added a dashboard build/version stamp.
- Updated the dashboard to read its version from `.claude-plugin/marketplace.json` instead of `tools/dev-dashboard/package.json`.

## v1.26.0 - 2026-03-27

## Changes

- **Remove dev-status and dev-board skills** — fully replaced by the live dev-dashboard
- **Make dashboard AI-tool-agnostic** — remove all Claude-specific copy-paste commands (Resume, Plan, Board); dashboard now works with any tool that reads/writes `.dev/` PRDs (Claude Code, Codex, Gemini CLI, etc.)
- **Server-side Archive/Restore** — archive and restore actions now execute directly via API with a confirmation dialog, instead of copying shell commands to clipboard
- **New API endpoints** — `POST /api/projects/:project/features/:feature/archive` and `/restore`
- **Updated README** — removed dev-status/dev-board docs, documented dashboard actions

## v1.25.0 - 2026-03-27

Add date-range activity report view to dev-dashboard

## v1.24.0 - 2026-03-26

### Fix

- **Detail panel stale cache**: Fixed a bug where the feature detail panel showed stale data after collapsing and re-expanding. The `useFeatureDetail` hook's module-level cache survived unmount/remount cycles, but the invalidation signal tracking reset on remount, causing the hook to skip refetching.

## v1.23.0 - 2026-03-26

### Dashboard Navigation UX

- **Clickable title**: "Dev Dashboard" heading returns to all-projects view when a project is selected
- **Breadcrumb subtitle**: Shows "All Projects > projectname" navigation path when viewing a single project
- **URL hash navigation**: Project selection synced to URL (`#project=name`) — enables browser back/forward and PWA swipe-back gesture
- **Escape key shortcut**: Press Escape to return to all-projects view
- **Bug fix**: Project selection restored from localStorage/URL was silently cleared on page load because the cleanup effect fired before WebSocket data arrived

## v1.22.0 - 2026-03-26

### PWA support & connection overlay

- **PWA manifest** — installable as a standalone app on desktop/mobile
- **Service worker** — offline fallback page when server is down, with `updateViaCache:none` so dashboard updates are picked up immediately
- **ConnectionOverlay** — full-screen overlay with auto-reconnect indicator when the server disconnects
- **Offline page** — branded fallback with health-check polling that auto-redirects when the server comes back

## v1.21.0 - 2026-03-25

### Fix: Dashboard now watches .dev-archive for live updates

Previously, moving a feature from `.dev/` to `.dev-archive/` while the dashboard was running would cause it to disappear entirely — the watcher saw the removal but never detected the addition to the archive directory. The watcher now monitors both `.dev/` and `.dev-archive/` directories, so archived features appear immediately without needing a dashboard restart.

Also includes the v1.20.0 fix for numbered checkbox step counting (`1. [x]`, `` 1. \`[x]\` ``).

## v1.20.0 - 2026-03-25

### Fix: Dashboard progress for numbered checkbox steps

The dashboard parser now correctly counts numbered checkbox steps (`1. [x]` and `` 1. `[x]` ``), which were previously invisible to the parser. PRDs using this format (e.g. oliocharts security-fix) would show 0/N progress instead of the actual completion count.

## v1.19.0 - 2026-03-25

Support **Status** `[x]`/`[ ]` markers in dashboard parser.

Phases using `- **Status**: \`[x]\` done` instead of emoji markers were not recognized as complete, causing 0% progress on finished features. The parser now falls back to checking for a `**Status**` field when no step-level or title-level markers are found.

## v1.18.0 - 2026-03-25

### .dev-archive support in dev-dashboard

Archived features (from `.dev-archive/` directories) are now surfaced in the dashboard with clean separation from active work.

**New features:**
- Scanner discovers `.dev-archive/` features and marks them with `'archived'` status
- "Archived" filter pill for explicit access; "All" filter excludes archived
- Collapsible archive divider in project cards separates archived from active features
- Archive-only projects grouped under collapsible "Archived Projects" section in both the main view and sidebar
- "Restore" action button copies `mv` command to clipboard
- Feature detail panel resolves paths correctly for archived features

**Bug fixes:**
- Progress fallback for features that track work in sub-PRDs or phase-level markers instead of inline steps (no more 0/0 when sub-PRDs show 17/17 complete)

**UI polish:**
- Archived features render with muted opacity and slate-toned badges
- Gradient bars and feature counts exclude archived from active metrics
- Archived counts shown in project headers and sidebar

## v1.17.0 - 2026-03-25

## Changes

- Treat 0% progress with no checkpoint as stale instead of active
- Add gate status support to dev-board template and agents
- Make header stats and filter counts reflect project/status selection
- SessionBar reflects active status filter with per-status colored chips
- Stale color changed from amber to red across dashboard and board
- Side panel always shows status color bar (selection uses background highlight)
- Collapsible side panel and session bar with localStorage persistence
- Right-side status gradient bar on project cards for quick scanning
- Port visual changes to dev-board template (stale=red, gate status, status bars)
- Fix pre-push hook to enforce version bumps on main pushes

## v1.16.0 — Dashboard UI improvements & ESLint - 2026-03-25

## Changes

- **Wider layout** — Content area expanded from 1024px to 1280px in both dev-dashboard and dev-board, reducing empty gutters on wide screens
- **3-column grid** — Board overview uses 3 columns on xl screens
- **Larger fonts** — Base font size bumped to 18px across both views, pixel-based sizes scaled proportionally
- **Clearer rail selection** — Selected items now use a white left border + blue tint background instead of the barely-visible dark shade
- **Removed notifications** — Stripped the unused notification bell button and its hook
- **WebSocket dev proxy fix** — Client now connects to `/ws` path so Vite properly proxies to the backend in dev mode
- **ESLint + Prettier** — Added typescript-eslint and Prettier for the dashboard, integrated into pre-commit hook
- **Code cleanup** — Fixed unused imports/vars, removed dead `useNotifications.ts`, formatted all source files

## v1.15.0 — Config hot-reload - 2026-03-24

Config file changes are now picked up at runtime — no server restart needed.

### Added
- Hot-reload of `~/.config/dev-dashboard/config.json` — changing `scanDirs` triggers an automatic rescan and pushes updates to all connected browsers
- 5 tests for config watcher (change detection, CLI override precedence, invalid JSON handling, consecutive changes)
- README documentation for dashboard configuration and terminal shell functions

### Changed
- Total test count: 80 (was 75)

## v1.14.0 — Cross-project dev dashboard - 2026-03-24

Cross-project web dashboard that scans configured code directories for `.dev/` folders and shows live feature status in the browser.

### Added
- `/dev-dashboard` skill — launches a local web server with zero-install bundled distribution
- Two-panel UI: project rail (left) + feature detail panel (right)
- Live updates via file watcher and WebSocket
- Parser with emoji shortcode normalization for cross-format PRD compatibility
- Filters, search, collapsible groups, clipboard actions
- esbuild single-file CJS bundle (911KB) for self-contained distribution
- Pre-commit hook enforces bundle freshness when dashboard source changes
- 75 tests covering parser, scanner, state, watcher, WebSocket, and API

## v1.13.0 - 2026-03-24

Remove session-state protocol from skills.

Dashboard now derives status purely from PRD markdown files and checkpoint dates, not from transient JSON state written by skills. This simplifies the skill lifecycle — no more `session-state.json` writes in dev-resume, dev-checkpoint, or dev-wrapup.

### Removed
- `session-state.json` writes from dev-resume, dev-checkpoint, dev-wrapup
- `session-state.json` reads from dev-board and dev-status agents
- `session-state-schema.md` reference doc

## v1.12.0 — Session-state protocol - 2026-03-23

### What's new

**Session-state protocol** — Skills now write `session-state.json` to `.dev/<feature>/` at key lifecycle points, enabling live session awareness across the workflow.

#### Producers
- **dev-resume**: writes `"active"` on session start, `"gate"` at each phase gate
- **dev-checkpoint**: writes `"idle"` after saving checkpoint
- **dev-wrapup**: writes `"idle"` (conditional — only if session-state already exists)

#### Consumers
- **dev-board**: reads `session-state.json` for gate badges (amber) and active session indicators, with graceful fallback to markdown heuristics
- **dev-status**: shows session status alongside features (Building, Gate)

#### Schema
```json
{
  "status": "active" | "gate" | "idle",
  "phase": <number | null>,
  "gate_label": <string | null>,
  "since": "<ISO 8601 timestamp>"
}
```

### Bug fix

- **dev-checkpoint**: Fixed Step 9.5 (branch/worktree proposal on first checkpoint) being consistently skipped — renamed to Step 10 with a required-check callout

## v1.11.0 — Feedback Learning for dev-wrapup - 2026-03-14

## What's New

### Feedback Learning Loop for `/dev-wrapup`

The wrapup skill now learns from your decisions over time. Every time you accept, skip, or reroute a finding, your choice is recorded to `.dev/wrapup-feedback.json`. In subsequent sessions, the skill reads that history and adjusts its behavior:

- **Skip patterns** — Finding types you consistently skip (≥70% skip rate) are suppressed unless exceptionally specific and actionable.
- **Reroute patterns** — If you regularly reroute a finding type to a different destination than proposed, the skill defaults to your preferred destination going forward.
- **Accept patterns** — Finding types you consistently accept are prioritized.
- **Trend detection** — When your recent preferences diverge from historical patterns, the skill favors recent behavior.

### Auto-compaction

The feedback file auto-compacts after 30 sessions, summarizing older records into aggregate statistics while preserving the 20 most recent sessions as raw data. This keeps the file lean without losing learning signal.

### No action required

The feedback loop is fully automatic. Just keep using `/dev-wrapup` as usual — it gets better with each session.

## v1.10.2 — Checkpoint workflow setup improvements - 2026-03-13

## What's changed

- **Branch option for workflow setup**: The checkpoint skill now offers a choice between creating a worktree or just a branch when setting up a dedicated workflow for a feature
- **First checkpoint only**: The workflow setup prompt is now properly skipped on subsequent checkpoints — it only appears when `checkpoint.md` is created for the first time
- **Extracted worktree guide**: Moved workflow setup instructions into a dedicated `references/worktree-guide.md` for better maintainability
- **Documentation**: Added `/dev-board` skill to CLAUDE.md structure and README skill listing

## v1.10.1 — Fix username hallucination in script paths - 2026-03-13

## What's changed

- **Path safety fix**: Skill scripts now use `$HOME` instead of literal home directory paths to prevent username hallucination
- Added public repo privacy rule to CLAUDE.md

## v1.10.0 — Project dashboard skill - 2026-03-13

## What's changed

- **New `/dev-board` skill**: Generates a project dashboard from `.dev/` feature data, producing an HTML board and a stakeholder markdown summary
- Restored Gemini CLI support

## v1.9.0 — Self-contained skills per AgentSkills.io spec - 2026-02-28

## What's Changed

- Distribute scripts and agents into per-skill directories so each skill is fully self-contained per the AgentSkills.io specification
- Update all SKILL.md path references from `../../scripts/` to `scripts/` (one-level-deep, spec-compliant)
- Add `agents` array to `plugin.json` for per-skill agent registration
- Add checksum sync tests (8 new tests) to catch drift between duplicated script copies
- Delete shared `plugins/dev-workflow/scripts/` and `plugins/dev-workflow/agents/` directories
- Bump version to 1.9.0

**Full Changelog**: https://github.com/andreaserradev-gbj/dev-workflow/compare/v1.8.0...v1.9.0

## v1.8.0 — Session wrap-up skill - 2026-02-23

## Summary

- Add `/dev-wrapup` skill for end-of-session review: scans conversation for learnings (corrections, conventions, gotchas) and improvement signals (friction, skill gaps, automation opportunities)
- Single-pass analysis with tool-agnostic routing to project docs, scoped rules, user global, personal project, or personal memory
- Decision tree with guard rails and self-check to prevent over-routing to personal memory
- Every proposed change requires explicit user confirmation before being applied
- Integrate into `/dev-checkpoint` flow via prose suggestion at end of session
- Cross-tool destination mapping (Claude Code, Codex, Gemini CLI) using runtime-resolved variables
- Bump version to 1.8.0

## v1.7.0 — Input validation and script extraction - 2026-02-16

## Summary

- Extract inline validation logic from all four SKILL.md files into shared `scripts/validate.sh` with four modes (`checkpoint-path`, `feature-path`, `normalize`, `slug`)
- Add input validation with slug enforcement and path-traversal checks to prevent command injection via feature names
- Replace `git add .` with `git add -u` in dev-checkpoint to avoid staging sensitive files
- Extract deterministic shell logic into reusable scripts:
  - `scripts/discover.sh` — project root detection, feature/checkpoint discovery
  - `scripts/git-state.sh` — git branch, commit, and status gathering
  - `scripts/worktree-setup.sh` — worktree eligibility check and creation
- Add `tests/test-scripts.sh` with 23 edge-case tests
- Add `.githooks/` with pre-commit (runs tests) and pre-push (version bump check) hooks
- Add `scripts/setup.sh` for one-time contributor setup
- Add old status report cleanup to dev-status skill

## v1.6.0 - 2026-02-15

Add optional commit step to dev-checkpoint

- Adds a new **Step 10** to `/dev-checkpoint` that offers to commit all current changes after checkpoint is saved
- Step follows the same conditional skip + STOP gate + accept/decline pattern as the worktree setup step
- Runs a fresh `git status --porcelain` check and derives the commit message from the checkpoint context

## v1.5.5 - 2026-02-14

Add optional worktree setup step to dev-checkpoint (#4)

- Adds a new **Step 9.5** to `/dev-checkpoint` that offers to set up a git worktree-based workflow on the first-ever checkpoint for a feature
- When accepted, creates a feature branch + worktree in a sibling directory, moves PRD files there, commits them, and updates checkpoint frontmatter
- Step is automatically skipped when not on `main`/`master` or when the feature branch already exists

## v1.5.4 - 2026-02-12

Add allowed-tools to skill frontmatter for reduced permission prompts

- Pre-approve `git rev-parse`, `git branch`, `git log`, `git status`, and `Read` in each skill's YAML frontmatter
- Reduces permission prompts during `/dev-plan`, `/dev-checkpoint`, `/dev-resume`, and `/dev-status` execution
- Document `allowed-tools` field in CLAUDE.md

## v1.5.3 - 2026-02-09

Fix skill name references in README

- Update old `dev-workflow:dev-plan` prefix format to `/dev-plan`
- Replace leftover "commands" wording with "skills"

## v1.5.2 - 2026-02-09

Add skill prompt examples to documentation

- Add example invocations for each skill in `README.md` (slash-command and natural-language)
- Add Examples subsection to `docs/README.codex.md` with natural-language prompts
- Add Examples subsection to `docs/README.gemini.md` with natural-language prompts

## v1.5.1 - 2026-02-08

Add Gemini CLI support

- Add `.gemini/INSTALL.md` with three installation options (direct install, clone+link, manual symlink)
- Add `docs/README.gemini.md` with comprehensive usage guide
- Add Gemini CLI section to `README.md`

## v1.5.0 - 2026-02-07

## What's New

- **AgentSkills.io format**: Commands migrated to `SKILL.md` standard with YAML frontmatter, improving cross-platform compatibility
- **Codex support**: New `.codex/INSTALL.md` and `docs/README.codex.md` for installing skills in OpenAI Codex via native skill discovery (clone + symlink)
- **Template extraction**: Large templates moved to `references/` subdirectories, reducing skill file size

## Installation

### Claude Code (plugin)
```
/plugin marketplace add andreaserradev-gbj/dev-workflow
/plugin install dev-workflow
```

### Codex
Tell Codex:
> Fetch and follow instructions from https://raw.githubusercontent.com/andreaserradev-gbj/dev-workflow/refs/heads/main/.codex/INSTALL.md

## v1.4.2 - 2026-02-07

## What's New

### Behavioral Guardrails

- **Checkpoint save-only mode** — `/dev-checkpoint` now strictly saves progress without investigating bugs or starting fixes
- **Pattern-first implementation** — `/dev-resume` reads existing code patterns before writing new code, preventing "built from scratch" issues
- **Step-level confirmation** — `/dev-resume` confirms each step before advancing, preventing premature task jumps
- **PRD constraints section** — `/dev-plan` templates now include reuse requirements, pattern conventions, and anti-patterns to avoid
- **Actionable verification** — Phase verification in PRDs uses checklists with specific commands instead of free-text descriptions
- **Researcher reuse tables** — `prd-researcher` agent now surfaces existing utilities to reuse and anti-patterns to avoid
- **Planner simplicity bias** — `prd-planner` agent prefers reuse over new code and simpler solutions

### Token Optimization

- Reduced command prompt sizes by ~159 lines across all three commands
- Removed redundant sections, condensed verbose instructions, collapsed duplicate template examples

## v1.4.1 - Agent Model Optimization - 2026-02-06

## What's Changed

Added model hints to agent invocations for cost and latency optimization:

- **prd-researcher**: `model=sonnet` — balanced quality for codebase research
- **checkpoint-analyzer**: `model=haiku` — fast, lightweight checkpoint parsing
- **context-loader**: `model=haiku` — fast context and git state comparison
- **feature-batch-scanner**: `model=haiku` — fast status scanning
- **prd-planner**: inherits user's model (no change) — full reasoning for architecture design

## v1.4.0 - Feature Status Command - 2026-02-04

## 📊 Feature Release

### Added

- **`/dev-status`** - New command to show status of all features
  - Scans `.dev/` directory for all feature PRDs
  - Displays completion status for each feature
  - Offers to archive completed features
  - Quick overview of project development state

- New `feature-batch-scanner.md` agent for efficient status scanning

### Improved

- Better project-wide visibility into development progress
- Streamlined feature lifecycle management
- Easy cleanup of completed work

### Usage

```
/dev-status
```

Shows all features with their current status and allows archiving completed ones.

## v1.3.4 - Agent Type Fix - 2026-02-04

## 🔧 Bug Fix Release

### Fixed

- Fixed agent `subagent_type` to use fully-qualified names
- Agents now correctly reference `dev-workflow:agent-name` format
- Resolves issues with agent discovery in Claude Code

### Technical

- Updated all agent definitions to use proper namespacing
- Ensures compatibility with Claude Code's agent resolution system

## v1.3.3 - Phase Gate Enforcement - 2026-02-04

## ⏸️ Workflow Improvement

### Changed

- Enforced hard stop at phase gates in `/dev-resume` command
- Users must explicitly continue or checkpoint at each phase boundary
- Prevents accidental skipping of important workflow steps

### Improved

- Clearer phase transition points
- Better control over multi-phase development workflows
- Reduced risk of missing checkpoint opportunities

## v1.3.2 - Command Cleanup - 2026-02-04

## 🧹 Maintenance Release

### Fixed

- Removed hardcoded model definitions from command files
- Commands now work with any model configuration
- Consistent behavior across different Claude Code setups

### Changed

- Command definitions are now more portable
- Completes the cleanup started in v1.3.1

## v1.3.1 - Agent Cleanup - 2026-02-04

## 🧹 Maintenance Release

### Fixed

- Removed hardcoded model definitions from agent files
- Agents now inherit model settings from parent context
- Better compatibility with different Claude Code configurations

### Changed

- Agent definitions are now more portable across environments

## v1.3.0 - Subagent Support - 2026-02-04

## 🤖 Feature Release

### Added

- Read-only subagents for PRD workflow commands
- New `agents/` directory with specialized agent definitions:
  - `context-loader.md` - Parse checkpoints and compare git state
  - `prd-researcher.md` - Research codebase to populate PRD findings
  - `prd-planner.md` - Design implementation structure for PRDs
  - `checkpoint-analyzer.md` - Analyze sessions for checkpoint generation

### Improved

- Better separation of concerns in workflow commands
- More efficient codebase exploration during planning
- Parallel research capabilities for faster PRD creation

## v1.2.1 - Privacy Rules - 2026-02-04

## 🔒 Security Update

### Added

- Privacy rules to prevent sensitive data from being included in PRDs
- Automatic filtering of credentials, API keys, and personal information
- Guidelines for handling confidential project details

### Security

- PRD templates now include privacy-aware sections
- Checkpoint data excludes sensitive information by default

## v1.2.0 - Marketplace Format - 2026-02-04

## 🏪 Major Refactor

### Changed

- Refactored plugin structure to official Claude Code marketplace format
- New directory structure under `plugins/dev-workflow/`
- Added `.claude-plugin/marketplace.json` for marketplace metadata

### Structure

```
plugins/dev-workflow/
  .claude-plugin/
    plugin.json
  commands/
    dev-plan.md
    dev-checkpoint.md
    dev-resume.md
.claude-plugin/
  marketplace.json
```

### Improved

- Better compatibility with Claude Code plugin system
- Cleaner separation between marketplace metadata and plugin code

## v1.1.0 - Improved Clarity - 2026-02-04

## ✨ Minor Release

### Improved

- Command instructions are clearer and more concise
- Reduced verbosity in command outputs
- Better user experience with streamlined prompts

### Changed

- Simplified command flow for all three commands
- Cleaner output formatting

## v1.0.1 - Plugin Structure Fix - 2026-02-04

## 🔧 Bug Fix Release

### Fixed

- Plugin structure now uses relative source paths correctly
- Removed redundant plugin.json file that caused conflicts
- Fixed path resolution issues when plugin is installed from different locations

## v1.0.0 - Initial Release - 2026-02-04

## 🎉 Initial Release

First public release of the dev-workflow plugin for Claude Code.

### Features

- **`/dev-plan`** - Plan new features with structured PRD documentation
- **`/dev-checkpoint`** - Save progress and generate continuation prompts for next session
- **`/dev-resume`** - Resume work from a previous session checkpoint

### Highlights

- Multi-session development workflow support
- Structured PRD templates with phases and status markers
- Checkpoint system with XML tags for context preservation
- Session continuity across Claude Code restarts

<!-- GITHUB-RELEASES-END -->
