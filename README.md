# Arc Plugins

Community plugin registry for [Arc](https://github.com/TibeDev/arc-editor).

Arc reads `registry.json` from this repository and downloads plugin files from `raw.githubusercontent.com`. Plugins are plain ES modules: `plugin.json` and `main.js`.

**Plugins are not sandboxed.** They run inside Arc with access to files, processes, terminals, the network, secrets, and MCP. Install only plugins you trust. Every plugin enters through a pull request reviewed by a maintainer.

## Plugins

- [API Tester](plugins/api-tester) — exercises every Arc plugin API feature and logs what worked and failed.
- [Arc IDE MCP](plugins/arc-ide-mcp) — connect local MCP clients to Arc's workspace and live editor buffers.
- [Hello World](plugins/hello-world) — sample plugin.
- [Live Server](plugins/live-server) — preview the current workspace through a local web server.
- [Media controls](plugins/media-controls) — floating MPRIS media controls with previous, play/pause, next, and player switching.
- [XAMPP](plugins/xampp) — start or stop the XAMPP stack.

## For users

Open **Plugins → Marketplace** in Arc, review the author and repository, and confirm the install. Arc verifies each file's SHA-256 checksum before writing it.

## Add or update a plugin

See [CONTRIBUTING.md](CONTRIBUTING.md). Add `plugins/<id>/plugin.json` and `main.js`, run `node scripts/build-registry.mjs`, and open a pull request with the regenerated `registry.json`.

## Validate

```sh
node scripts/build-registry.mjs --check
node --test scripts/build-registry.test.mjs
```
