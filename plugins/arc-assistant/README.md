<p align="center">
  <img src="icon.svg" alt="Arc Assistant icon" width="72">
</p>

<h1 align="center">Arc Assistant</h1>

<p align="center">A floating assistant that answers questions and acts on Arc through your Agents provider.</p>

Arc Assistant lives on top of Arc as a draggable robot. It reads the active workspace and editor context, talks through a provider you already set up in Agents, and uses permissioned tools to work inside Arc.

## What you get

- **Context-aware chat.** Ask about the active file, selection, workspace, or open panels from a chat box that opens where your pointer is.
- **Edits with review.** Proposed code changes appear as a diff before they apply.
- **Arc actions.** Open files and panels, manage terminals, change themes and settings, and create themes or plugins through MCP tools.
- **Voice input.** Hold or toggle the talk shortcut to dictate a message, with an option to review the transcript before sending.
- **Custom appearance.** Pick the robot shape, color, eye settings, or switch to the animated Capri sprite skin.
- **Saved chats.** Keep chat history in the Assistant tab for each workspace, with the provider selected per chat.

## Install

Open **Plugins → Marketplace** in Arc, select **Arc Assistant**, and confirm the install. Arc verifies each file's size and SHA-256 checksum before writing it.

## Usage

Open the assistant with **`Ctrl+Alt+A`** to show the chat box at your pointer, or use the Assistant toolbar button. Hold **`Ctrl+Alt+S`** to talk, or change the talk shortcut to toggle mode in the **Assistant** tab. Both shortcuts can be rebound there.

Drag the robot to move it, and double-click it to recenter it. The **Assistant** tab also controls robot appearance, permissions, speech, and chat history.

## Permissions

Read-only actions are always available. Editing files, running terminal commands, changing Arc, and messaging Agents ask for permission by default; each capability can be set to always allow, or you can enable auto mode. Code edits still show a diff before they apply. Speech stays off until you allow microphone use and have speech to text configured in Arc.

## Requirements

- An open, trusted workspace folder.
- An Agents provider that Arc can start and log in to.
- Arc build with the plugin MCP, editor, and Agents APIs.
- For voice input, Arc speech to text and microphone access.

## Docs

- [Arc Plugin API](https://github.com/TibeDev/arc-editor/blob/main/PLUGIN_API.md)
- [Arc Marketplace](../../README.md)
