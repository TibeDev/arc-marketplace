<p align="center">
  <img src="icon.svg" alt="Arc IDE MCP icon" width="72">
</p>

<h1 align="center">Arc IDE MCP</h1>

<p align="center">Connect local MCP clients to Arc's workspace and live editor buffers.</p>

Arc IDE MCP publishes a local stdio bridge to Arc's MCP listener. Clients can inspect the open workspace and active editor without giving tools direct disk access.

## What you get

- **Workspace state.** Read the open folder, active file, and open files, including unsaved status.
- **Live editor text.** Read the active document's current text, selection offsets, selected text, path, and editor context.
- **Safe file opening.** Open workspace files at a 1-based line and column; absolute paths and parent traversal are rejected.
- **Guarded edits.** Replace a selection only when the active path, range, and selected text still match what the client read.
- **Guarded saves.** Save the active file only when its path and full current text match what the client read.
- **Local credentials.** The bridge reads Arc's connection details from a mode-600 file owned by you, keeps credentials out of process arguments, and refuses redirects.

## Install

Open **Plugins → Marketplace** in Arc, select **Arc IDE MCP**, and confirm the install. Arc verifies each file's size and SHA-256 checksum before writing it.

## Setup

1. Enable the plugin while Arc is running. Arc starts its local MCP listener and writes the connection details.
2. In your local MCP client, add a stdio server that runs `python3 bridge.py` from the installed plugin folder.
3. Keep Arc open with the plugin enabled. The bridge re-reads the connection file on every request, so it follows Arc across restarts.

The plugin requires Linux, `/usr/bin/python3` (standard library only), and an Arc build that exposes the plugin process and MCP APIs.

## Tools

| Tool | Purpose |
| --- | --- |
| `get_state` | Workspace, active file, and open files |
| `get_editor` | Active editor text, selection, path, and unsaved status |
| `open_file` | Open a workspace file at a line and column |
| `replace_selection` | Replace the exact active selection without saving |
| `save_file` | Save the active file when path and text are unchanged |

`replace_selection` and `save_file` reject stale state, so a client must call `get_editor` again after the file changes.

## Docs

- [Arc Plugin API](https://github.com/TibeDev/arc-editor/blob/main/PLUGIN_API.md)
- [Arc Marketplace](../../README.md)
