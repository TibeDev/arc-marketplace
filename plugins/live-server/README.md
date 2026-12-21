<p align="center">
  <img src="icon.svg" alt="Live Server icon" width="72">
</p>

<h1 align="center">Live Server</h1>

<p align="center">Preview the current workspace through a local web server.</p>

Live Server starts Arc's local server for the open workspace and opens the result in your browser or in Arc's Web Preview. It works from the toolbar and from the file tree context menu.

## What you get

- **Toolbar toggle.** Click **Live Server** to start the workspace server in your default browser, or stop it when running.
- **Folder and file context actions.** Right-click a folder to serve it as the root, or a file to use it as the entry point.
- **Web Preview option.** **Open in Web Preview** starts the server and shows it inside Arc instead of an external browser.
- **Clean shutdown.** The server stops when the plugin is disabled or deactivated.

## Install

Open **Plugins → Marketplace** in Arc, select **Live Server**, and confirm the install. Arc verifies each file's size and SHA-256 checksum before writing it.

## Usage

Open a workspace folder first. Then click **Live Server** in the toolbar, or right-click a file or folder and choose **Open with Live Server** or **Open in Web Preview**. Arc shows a notification with the local URL.

## Requirements

- An open workspace folder.
- An Arc build that exposes the plugin local server API.

## Docs

- [Arc Plugin API](https://github.com/TibeDev/arc-editor/blob/main/PLUGIN_API.md)
- [Arc Marketplace](../../README.md)
