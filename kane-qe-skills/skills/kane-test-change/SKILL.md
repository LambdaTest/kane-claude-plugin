---
name: kane-test-change
description: Use only when the user asks to test, check or verify a change in a real browser with kane-cli (KaneAI), for example "test my last change with kane", "check what you just changed in the browser" or "is there a kane test for this". Reads the diff, finds saved kane-cli tests that cover the changed files, or drafts one test objective from the change, then shows exactly what a run sends and runs it only after the user says yes. Never runs by itself after an edit.
license: MIT
metadata:
  author: TestMu AI (formerly LambdaTest)
  version: "0.1.0"
---

# kane-test-change: test what changed, with the user's yes

A kane-cli run sends data to TestMu AI and uses KaneAI credits, so this skill proposes first and runs only on an explicit yes.

## Step 1: what changed

Read `git diff` for the files the user means. Without a name, use the files changed in this conversation, or `git diff --stat` against the base branch. Skip files that `git check-ignore -q <path>` reports as ignored, and do not read `.env` files or credentials.

If nothing user-facing changed (docs, tests, config only), say so and stop.

## Step 2: a saved test, or a new objective

1. **Saved tests.** Look in `.testmuai/tests/*_test.md` (at most 40). A test covers the change when its text names a changed route, page, component, form or the feature the diff touches. For each match, read its last result from `output-<name>/Result.md` if there is one.
2. **No saved test fits.** Draft one objective from the diff: the start page, what a user does, and what must be true at the end, ending on a `verify` of the end state. Use literal values from the change. Keep it under about 15 steps.
3. **Start page.** Use the `url` a saved test already uses, or the app's documented local URL. If there is none, ask for it. `kane-cli config show` may hold a `default_url`, but it is a kane-cli command, so it comes after the yes in Step 3.

## Step 3: show, then ask

Show the proposal and this list together:

> Running this with kane-cli sends to TestMu AI:
> - the text of the test or objective
> - the pages the browser visits, and screenshots of them
> - the run's steps and results, saved to your TestMu AI account
> - browser console and network logs, which can include tokens your app puts in requests
> - kane-cli's usage telemetry (command start and end, error codes)
>
> It uses KaneAI credits from your TestMu AI account.

Then ask: "Run it?" Wait for a yes. If no one answers, stop. Never change the user's settings or permissions to get past this question.

If kane-cli is not installed (`command -v kane-cli` finds nothing), do not install it: point the user to the [kane-cli install guide](https://github.com/LambdaTest/kane-cli#install). If kane-cli says the user is not signed in, tell them to run `kane-cli login --oauth` themselves. Never ask for, accept or type a username, password or access key.

## Step 4: run

- A saved test: `kane-cli testmd run .testmuai/tests/<name>_test.md --agent --headless`, adding `--url <start page>` when needed.
- A new objective: `kane-cli run "<objective>" --url <start page> --agent --headless --timeout 300`

Run only what the user agreed to. Add no flag that shares, publishes or exports results.

## Step 5: report

Read the exit code first: `0` passed, `1` failed, `2` did not start (setup or sign-in, nothing ran), `3` timed out or was cancelled. Then report the run the way the `kane-run-status` skill does: the result, the failing step and kane-cli's verdict, and where the evidence pack is.

A failed run is a result. Do not edit the objective or the test until it passes, and do not rerun until green and report only the green run. If you reran, report every attempt.
