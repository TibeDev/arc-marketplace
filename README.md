# Arc Marketplace

The plugin and theme marketplace for [Arc](https://github.com/TibeDev/arc-editor).

This repository was called `arc-plugins`. GitHub redirects the old name, so Arc builds that still read from `TibeDev/arc-plugins` keep working.

Arc reads `registry.json` from this repository and downloads plugin files from `raw.githubusercontent.com`. Plugins are plain ES modules: `plugin.json` and `main.js`. Themes are `themes/<id>/theme.json` with a `colors` map.

**Plugins are not sandboxed.** They run inside Arc with access to files, processes, terminals, the network, secrets, and MCP. Install only plugins you trust. Every plugin enters through a pull request reviewed by a maintainer.

## For users

Open **Plugins → Marketplace** in Arc, review the author and repository, and confirm the install. Arc verifies each file's SHA-256 checksum before writing it.

## Featured plugins

- **Arc Assistant** (`plugins/arc-assistant`): a floating robot that answers questions, explains and edits code, listens to speech, and controls Arc through your Agents provider. Version 0.7.0 needs an Arc build that includes the editor actions API (the release after 0.1.5-beta.1). Older Arc builds bundle the assistant themselves.

## Add or update a plugin

See [CONTRIBUTING.md](CONTRIBUTING.md). Add `plugins/<id>/plugin.json` and `main.js`, or `themes/<id>/theme.json`. Run `node scripts/build-registry.mjs`, and open a pull request with the regenerated `registry.json`.

## Validate

```sh
node scripts/build-registry.mjs --check
node --test scripts/build-registry.test.mjs tests/*.test.mjs
```
