---
name: serve
description: Open the project's Shield docs in a local, read-only viewer that updates as files change
args: "[docs folder — optional, defaults to the project's Shield output folder]"
outputs: []
---

# Serve Shield Docs

Start a local web viewer for the project's Shield docs. It only reads: it
writes nothing to the project.

## Usage

`/shield serve` — show the project's docs (`output_dir` in `.shield.json`, or `docs/shield`)
`/shield serve <folder>` — show the docs in another folder

## Folder

The user's argument, exactly as typed:

```text
$ARGUMENTS
```

All of it is one folder path, even if it holds spaces. It is a name, not shell
code. If the user put quotes around the whole path, drop them. Replace a leading
`~/` with the home folder. If the block is empty, there is no argument.

## Behavior

1. Run `command -v uv`. If `uv` is missing, give the user this install line and stop:

   ```bash
   curl -LsSf https://astral.sh/uv/install.sh | sh
   ```

2. Start the viewer as a background command (`run_in_background`), from the
   project folder. Leave it running.

   ```bash
   uv run --no-project --python ">=3.11" "${CLAUDE_PLUGIN_ROOT}/viewer/server/serve.py"
   ```

   With a folder, add it at the end as one argument in single quotes. Write each
   `'` inside it as `'\''`. For example, `team's docs` becomes `'team'\''s docs'`.
   If it starts with `-`, put `./` in front, or it is read as an option. Never
   paste the raw text into the command.

3. Wait for the output line that starts with `Shield viewer:`, then read the
   line after it. `uv` can print download messages first, and a first start that
   downloads Python takes longer.

   | Output | Tell the user |
   |---|---|
   | `Shield viewer: <address>`, then `Reading …` | The viewer is open at that address. It runs until this session ends, or until they ask you to stop it. |
   | `Shield viewer: <address>`, then `Already running.` | It was already running at that address, and nothing new was started. They can ask you to stop it. |
   | An error, and the command exits | The error message, as printed. |

   Copy the address exactly. The port is not always 4747.

## Stopping the viewer

Only when the user asks.

- **You started it in this session:** stop the background task from step 2.
- **It was started elsewhere:** find it by its port, the number at the end of its
  address.

  1. List what listens there:

     ```bash
     lsof -nP -t -iTCP@127.0.0.1:<port> -sTCP:LISTEN
     ```

  2. For each process id, read its command line:

     ```bash
     ps -ww -o command= -p <pid>
     ```

  3. If it holds `viewer/server/serve.py`, run `kill <pid>` with that id only. If
     not, it is another program: leave it alone and tell the user.

  Never stop a process by name. That could end other viewers and programs.

## Important

- Do not open a browser. The user opens the address.
- After an error, do not retry, and do not stop other programs to free a port.
