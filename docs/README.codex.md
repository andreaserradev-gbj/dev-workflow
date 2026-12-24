# dev-workflow for Codex

Use dev-workflow skills with OpenAI Codex via native skill discovery.

## Install

Codex scans `~/.agents/skills/` at startup. Install with the AgentSkills.io standard CLI:

```bash
npx skills add andreaserradev-gbj/dev-workflow
```

All skills install at once and are managed by `npx skills` (`list`, `update`, `remove`). Restart Codex to discover them.

> **Already using the Claude Code plugin?** The installer detects the agents on your `PATH` and may offer Claude Code as a target. **Decline it** — the marketplace plugin already provides these skills on Claude Code, so installing again gives you every skill twice (once from the plugin, once under `~/.claude/skills/`). This command is for the agents that read `~/.agents/skills/`: Codex, pi, OpenCode, and others.

<details>
<summary>No Node? Standard-tools equivalent (curl + tar)</summary>

```bash
mkdir -p ~/.agents/skills
curl -fsSL https://github.com/andreaserradev-gbj/dev-workflow/archive/refs/heads/main.tar.gz \
  | tar -xz -C ~/.agents/skills --strip-components=4 \
        dev-workflow-main/plugins/dev-workflow/skills
```

</details>

## Available Skills

| Skill | Description |
|-------|-------------|
| `dev-plan` | Plan a new feature with structured PRD documentation |
| `dev-checkpoint` | Save progress and generate a continuation prompt |
| `dev-resume` | Resume work from a previous session checkpoint |
| `dev-orchestrator` | Run a checkpointed feature end-to-end in-session: evidence-gated ticks, recaps, auto-checkpoints at every gate; hands-off until paged |
| `dev-review` | Generate an architect-readable PRD-vs-implementation alignment report |
| `dev-wrapup` | Review the conversation for learnings worth keeping |
| `dev-dashboard` | Start the bundled dashboard server and show its URL |
| `dev-dashboard-tui` | Print the command to launch the terminal-native dashboard (Ink TUI) — responsive panes: a fixed 60-column detail, the rail narrowing then hiding, and a one-line feature strip on narrow terminals |
| `dev-wiki` | Generate a cross-project markdown wiki from `.dev/` PRDs |
| `hc-watch` | Watch and coordinate a coding agent in a Herdr desktop (`herdr-core` / `hc`) terminal implementing a plan |
| `dev-explain-code` | Open cited project code in the Herdr desktop Neovim sidebar (`herdr-nvim`) without stealing focus while explaining it in chat |

Codex activates a skill when you mention it by name ("use dev-plan"), when the task matches its description, or when you invoke it explicitly.

## Agent Compatibility

Some skills reference Claude Code subagents via the `Task` tool (e.g. `subagent_type=dev-workflow:prd-researcher`, `…:feature-reporter`). Codex has no equivalent, so those delegation steps are skipped — the skills still provide their full structured workflow (phases, templates, guidance); the research just runs inline instead of via parallel agents. For `dev-plan` the research phase is done inline; for `dev-review` the report structure in the skill body drives an inline review.

The CLI-backed skills (`dev-plan`, `dev-checkpoint`, `dev-resume`, `dev-review`, `dev-wiki`) shell out to a self-contained `node` CLI bundled inside each skill, so Node must be on PATH and Codex must permit the `node` call.

`dev-orchestrator` runs each phase itself in the session it is invoked from — it pages you only for anomalies (a verification failing without a fix, an architectural preference call, an external or irreversible action, missing key files, a drifted branch). No extra agent tooling is required; it shells out to the same bundled `node` CLI as the other CLI-backed skills.

`hc-watch` is an optional, script-free helper for Herdr desktop (`herdr-core`) users. It requires the `hc` CLI on `PATH` and stops cleanly if `hc` is not installed.

`dev-explain-code` is an optional, script-free helper for Herdr desktop users with [herdr-nvim](https://github.com/ChmaraX/herdr-nvim) installed. When `herdr-nvim` is absent, it falls back cleanly to explaining code inline in chat.

## Manage

```bash
npx skills list      # see installed skills
npx skills update    # update to the latest version
npx skills remove    # remove skills
```

## Getting Help

- Report issues: https://github.com/andreaserradev-gbj/dev-workflow/issues
- Main documentation: https://github.com/andreaserradev-gbj/dev-workflow
