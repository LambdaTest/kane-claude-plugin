---
name: kane-assurance
description: Use only when the user asks about kane-cli (KaneAI) assurance or requirement coverage in this project, for example "how much of the PRD is covered", "what does the checkout use case still owe" or "close the coverage gaps". Reads kane-cli's coverage with `kane-cli cover gaps --json` after telling the user what that command sends, then reports designed and proven coverage per use case and what each still owes. Designs or runs nothing without a separate yes.
license: MIT
metadata:
  author: TestMu AI (formerly LambdaTest)
  version: "0.1.0"
---

# kane-assurance: what is designed, what is proven, what is owed

## Step 1: is assurance set up

Assurance lives in the project's `.context` folder. If it does not exist, say assurance is not set up and offer Step 5. Do not run any kane-cli command to find out.

## Step 2: read the coverage, after one line of notice

`kane-cli cover gaps --json` only reads coverage and uses no credits, but like every kane-cli command it sends kane-cli's usage telemetry (command start and end, error codes) to TestMu AI. Say so in one line the first time in a session, and run it once the user agrees. For one use case, `kane-cli cover gaps <use case id> --json`.

## Step 3: read the JSON

Skip text before the first `{`. Fields:

| Field | Meaning |
| --- | --- |
| `design_completeness.pct` | how much of the requirement has designed tests |
| `proven.pct` | how much has a passing run; missing means nothing has run yet |
| `proven.failing`, `proven.blocked` | criteria whose last run failed or could not run |
| `proven.latest_run.started_at` | when tests last ran |
| `usecases[]` | per use case: `id`, `title`, `risk`, `design_completeness.pct`, `proven.pct`, `stale_acs` |
| `usecases[].pending[]` | what it still owes: `stage` (`design` or `cover`), `title`, `why`, `risk`, `ready_command` |

## Step 4: report

```markdown
**Assurance:** 47% proven · 72% designed · 4 use cases · last run 2h ago · 1 failing, 0 blocked

| Use case | Risk | Designed | Proven | Owes |
|---|---|---|---|---|
| UC-checkout: guest checkout | high | 100% | 60% | 2 to run |
| UC-login: sign in | medium | 80% | 0% | 1 stale, 1 to design |
```

For one use case, list each pending item with its stage, why it is owed, and its `ready_command` exactly as kane-cli gave it. Report kane-cli's numbers as they are; never round a use case up to proven.

## Step 5: set up or close gaps, only on a separate yes

These commands design tests, may call TestMu AI services and may use credits. Show the command and ask before each one.

- **Set up:** ask the user for the requirement (a PRD file, or a Jira, Confluence or Linear link, or a web page). Ingest it with kane-cli, extract the use cases and design tests, using `--mode agent`, then show the coverage again.
- **Close a use case's gaps:** start with the first `ready_command` kane-cli listed for it, use `--mode agent` on kane-cli's design and maintain commands, and say what changed afterwards.

If a step needs a sign-in, tell the user to run `kane-cli login --oauth` themselves.
