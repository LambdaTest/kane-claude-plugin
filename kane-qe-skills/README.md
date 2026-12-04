# Kane QE skills

Three skills that let you ask Claude about your [kane-cli](https://github.com/LambdaTest/kane-cli) (KaneAI) testing from TestMu AI (formerly LambdaTest): what a run is doing, why a test failed, how much of your requirements is proven, and a browser test of what Claude just changed.

This is the skills-only edition of the kane-qe plugin. It is Markdown read by Claude: no hooks, no MCP server, no scripts, and it changes no settings or permissions. The band, pane and nudges of the full kane-qe mod are not in it; that mod installs from this repository's marketplace (see the repository README).

| Skill | Ask Claude | What it does |
| --- | --- | --- |
| `kane-run-status` | "Did the login test pass?", "Why did the kane run fail?", "Show my recent kane runs" | Reads kane-cli's own files on your machine and reports the run's state, its steps, kane-cli's verdict on a failure, and where the evidence pack is |
| `kane-test-change` | "Test my last change with kane" | Reads the diff, finds a saved kane-cli test that covers it or drafts one objective, shows what a run sends, and runs it only after you say yes |
| `kane-assurance` | "How much of the PRD is covered?" | Reads kane-cli's requirement coverage and reports designed and proven coverage per use case and what each still owes |

Each skill acts only when you ask about kane-cli or testing a change. None of them runs after an edit by itself.

## Install

In Claude Code:

```
/plugin install kane-qe-skills --marketplace LambdaTest/kane-claude-plugin
```

In Codex, or the ChatGPT desktop app, install **Kane QE Skills** from the plugin directory once it is listed, or add this repository as a marketplace:

```
codex plugin marketplace add LambdaTest/kane-claude-plugin
codex plugin add kane-qe-skills@kane-claude-plugin
```

The skills drive kane-cli on your machine, so in ChatGPT they work only in the desktop app (the listing shows **Desktop only**).

## What it reads on your machine

- `~/.testmuai/kaneai/sessions/active/<pid>.json`: the pointer kane-cli keeps while a run is live
- `~/.testmuai/kaneai/sessions/<id>/`: each run's `events.ndjson`, `session.json` and evidence packs
- The project's `.testmuai/` folder: saved tests (`tests/*_test.md`), their `output-<name>/Result.md`, and evidence packs
- The project's `.context` folder, only to see whether kane-cli assurance is set up
- `git diff` for the files you ask it to test

It does not read `.env` files or credentials, and it never pastes the console or network logs inside an evidence pack into the chat.

## What it runs

Claude runs these through its own Bash tool, so Claude Code asks for your permission as it does for any command.

| Command | When | Why | Leaves your machine |
| --- | --- | --- | --- |
| `kill -0 <pid>` | You ask about a run | Tells whether a kane-cli run is still going | Nothing |
| `tail -c <bytes> <events file>`, `ls`, `unzip -l <pack>` | You ask about a run | Reads the end of a large event file, lists runs and the contents of an evidence pack | Nothing |
| `git diff`, `git check-ignore -q <path>` | You ask to test a change | Reads what changed and skips ignored files | Nothing |
| `command -v kane-cli` | Before any kane-cli command | Checks that kane-cli is installed, without running it | Nothing |
| `kane-cli cover gaps --json` | You ask about coverage, after one line of notice | Reads requirement coverage; uses no credits | kane-cli's usage telemetry |
| `kane-cli evidence serve <pack>` | You ask to open the evidence, after one line of notice | kane-cli's evidence viewer, served on this machine only | kane-cli's usage telemetry |
| `kane-cli testmd run <test> --agent --headless` or `kane-cli run "<objective>" --agent --headless` | You say yes to a proposed test | Runs the test in a real browser | A test run, below |
| kane-cli assurance commands (ingest, design, maintain, with `--mode agent`) | You say yes to setting up or closing coverage gaps | Designs tests from your requirement | Your requirement and designed tests, below |

The plugin never installs kane-cli and never signs in for you. You sign in yourself with `kane-cli login --oauth`, in your browser.

## What it sends, and where

The plugin itself makes no network requests and has no telemetry. Data leaves your machine only through kane-cli, and only when one of the kane-cli commands above runs:

| When | What is sent | Where |
| --- | --- | --- |
| Any kane-cli command | kane-cli's usage telemetry: command start and end events, error codes, and a machine id before you sign in. kane-cli does not let you turn it off. | TestMu AI's servers (lambdatest.com) |
| A test run (`testmd run`, `run`) | The text of the test or objective, the pages the browser visits and screenshots of them, the run's steps and results, and the browser's console and network logs, which can include tokens your app puts in requests | TestMu AI's servers (lambdatest.com): KaneAI, and your TestMu AI account's Test Manager |
| Assurance commands | The requirement you give (a file's text, or the Jira, Confluence, Linear or web page you link) and the use cases and tests designed from it | TestMu AI's servers (lambdatest.com), in your TestMu AI account |
| `kane-cli login --oauth`, which you run | Your sign-in, in your own browser | TestMu AI's sign-in pages (lambdatest.com) |

What TestMu AI does with this data is covered by its [privacy policy](https://www.testmuai.com/legal/privacy/).

## Requirements

- kane-cli, installed and signed in by you: see the [kane-cli install guide](https://github.com/LambdaTest/kane-cli#install).
- A real terminal with network access and Google Chrome for test runs. Reading run status works offline.
- Test runs and test design use KaneAI credits from your TestMu AI account.

## Support

Issues: https://github.com/LambdaTest/kane-claude-plugin/issues

## License

MIT. See `LICENSE`.
