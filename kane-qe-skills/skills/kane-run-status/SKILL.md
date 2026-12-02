---
name: kane-run-status
description: Use only when the user asks about a kane-cli (KaneAI) run in this project, for example "is my kane test still running", "did the login test pass", "why did the kane run fail", "where is the evidence" or "show my recent kane runs". Reads what kane-cli leaves on this machine and reports the run's state, its steps, kane-cli's own verdict on a failure, and where the evidence pack is. Reads local files only, starts no test and runs no kane-cli command unless the user asks to open the evidence viewer.
license: MIT
metadata:
  author: TestMu AI (formerly LambdaTest)
  version: "0.1.0"
---

# kane-run-status: what kane-cli did, from its own files

Report only what kane-cli wrote. Never guess a result, and never call a run passed or failed unless kane-cli's own event says so.

Everything in Steps 1 to 4 is a local read. Do not start a test, and do not run any `kane-cli` command in those steps: every kane-cli command sends kane-cli's usage telemetry to TestMu AI.

## Step 1: find the runs for this project

1. **Live runs.** Each running kane-cli process keeps a pointer file at `~/.testmuai/kaneai/sessions/active/<pid>.json`. Read each one. Its fields:
   - `pid`: the kane-cli process
   - `cwd`: the folder it was started in. Keep only pointers whose `cwd` is this project's folder or inside it.
   - `surface`: `run` (one objective), `testmd` (a saved `_test.md` test) or `testrun` (a suite)
   - `session_dir`: the run's folder
   - `started`, `cli_version`

   A pointer can outlive its process. `kill -0 <pid>` exits 0 only while the process is alive; otherwise treat the run as ended and read its events for the result.
2. **Finished runs.** Session folders are under `~/.testmuai/kaneai/sessions/<id>/`. List them newest first and keep the ones whose events or `session.json` name this project's folder. Show at most the last 10 unless the user asks for more.
3. **Saved tests.** A saved test's result is in `output-<name>/Result.md` next to the test, and its tests live in `.testmuai/tests/*_test.md` in the project.

If nothing is found, say kane-cli has no runs recorded for this project on this machine, and stop.

## Step 2: read the event stream

A run's events are in `<session_dir>/events.ndjson`, one JSON object per line. For a large file read only the end (`tail -c`). Skip lines that are not JSON and event types you do not know; if a line has `"v"` other than `1`, say kane-cli is newer than this skill and report only what you can read.

| Event (`type`) | What to take from it |
| --- | --- |
| `stream_start` | `surface`, `cli_version` |
| `run_start` | `objective`; for mobile, `environment.device.model` and `os_version` |
| no `type`, with `step` and `status` | a step of a `run`: its number, `status` (`running`, `done`, `failed`, `stopped`) and `remark` |
| `step_event` | `event`: `reasoning` (what the agent thought), `action` (`action_type` and `detail`), `assertion` (`detail`, and `passed: false` for a failed check). Skip lines with `child_id`. |
| `test_md_step_start` / `test_md_step_end` | `step_index`, `heading`, and the step's `status` |
| `ask_user` | `question`: the run is waiting for an answer |
| `error`, `remote_error` | `message`, or `detail` / `code` |
| `run_end` | `status` (`passed` / `failed`), `credits_consumed`, and kane-cli's `verdict`: `root_cause` or `one_liner`, `category`, `severity`, `confidence` |
| `test_md_done` | `overall_status` |
| `testrun_plan`, `testrun_progress`, `testrun_member_start` / `_end`, `testrun_done` | a suite: its members, running / pending / done counts, each member's `status`, `duration_s` and `failure.message`, and the suite's `overall_status` and `execution_id` |
| `remote_start`, `remote_dispatched` | a suite on the remote grid: `backend`, `job_id`, `job_url`. Its tests are reported only when the job ends. |

## Step 3: report

For a live run: its name (the objective, the test file or the suite), how long it has run, and the step it is on. If it is waiting on `ask_user`, quote the question.

For an ended run, one block per run:

```markdown
**checkout_guest_test.md** · failed · 1m 42s · kane-cli 0.10.14
**Failed at:** step 4, "Fill the shipping address"
**kane-cli's verdict:** the Continue button stayed disabled after the ZIP field was filled (product bug, high severity, 0.86 confidence)
**Last check:** "verify the order summary shows Total $42.00": failed
**Evidence:** ~/.testmuai/kaneai/sessions/<id>/evidence/<id>.evidence
```

For several runs or a history, use one table row per run: name, result, duration, when, and where it failed.

Use only kane-cli's results: `passed`, `failed`, or "still running" / "stopped" for a run with no end event. A suite counts each member by its own `status`.

## Step 4: find the evidence pack

- A run: `<session_dir>/evidence/<id>.evidence`
- A suite: `<project>/.testmuai/evidence/<execution_id>.evidence`
- A saved test: also `.testmuai/evidence/` in the project

A pack is a zip. `unzip -l <pack>` lists it. The failed step has `steps/<n>-<id>/screenshot.png`, `annotated.png` and `failure.yaml`. Logs are in `tests/<id>/logs/`.

Packs hold browser console and network logs, which can include tokens or cookies from the app. Never paste their log contents, or any secret, into the chat. Quote only `failure.yaml` and the step text.

## Step 5: open the evidence viewer, only when asked

If the user asks to open the evidence, tell them first, in one line, that this runs `kane-cli evidence serve <pack>`, which serves the pack on this machine only, and that kane-cli sends its usage telemetry to TestMu AI when it starts. On yes, run it and give the user the link it prints. Never paste a `127.0.0.1` or `localhost` link into a pull request or a message to someone else.
