<p align="center">
  <img src="icon.svg" alt="Media controls icon" width="72">
</p>

<h1 align="center">Media controls</h1>

<p align="center">Floating MPRIS media controls for Linux desktops.</p>

Media controls adds a compact player that follows the active MPRIS media player on your Linux session. It shows track details and artwork and sends playback commands without leaving Arc.

## What you get

- **Floating player.** Shows artwork, title, artist, album, and playback status, with previous, play/pause, and next controls.
- **Player switching.** Choose between multiple running MPRIS players; Arc remembers your selection.
- **Remembered position.** Drag the player anywhere, minimize or expand it, and close it. Position and minimized state persist.
- **Panel and command access.** The **Media controls** panel embeds the same controls, and the **Media controls: Show or hide floating player** command toggles the floating view.
- **Live updates.** Polls the D-Bus session every two seconds and caches local artwork.

## Install

Open **Plugins → Marketplace** in Arc, select **Media controls**, and confirm the install. Arc verifies each file's size and SHA-256 checksum before writing it.

## Usage

Click **Media controls** in the toolbar or run **Media controls: Show or hide floating player** to open the floating player. Start playback in any MPRIS-compatible app such as Spotify or a browser. Use the player list in the floating view to switch players.

## Requirements

- Linux with a running D-Bus session.
- `gdbus` from GLib (`glib2`) on `PATH`.
- At least one MPRIS-compatible media player.

## Docs

- [Arc Plugin API](https://github.com/TibeDev/arc-editor/blob/main/PLUGIN_API.md)
- [Arc Marketplace](../../README.md)
