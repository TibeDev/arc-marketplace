# Arc Marketplace

The plugin and theme marketplace for [Arc](https://github.com/TibeDev/arc-editor).

This repository was called `arc-plugins`. GitHub redirects the old name, so Arc builds that still read from `TibeDev/arc-plugins` keep working.

Arc reads `registry.json` from this repository and downloads each file from the source named in its entry: either this repository or a pinned commit in an external GitHub repository. Plugins are ES module folders with `plugin.json` and `main.js`, plus optional relative `.js`, `.mjs`, and `.css` files imported from `main.js`. Themes are `themes/<id>/theme.json` with a `colors` map.

**Plugins are not sandboxed.** They run inside Arc with access to files, processes, terminals, the network, secrets, and MCP. Install only plugins you trust. Every plugin enters through a pull request reviewed by a maintainer.

## For users

Open **Plugins → Marketplace** in Arc, review the author and repository, and confirm the install. Arc verifies each file's size and SHA-256 checksum before writing it.

## Featured plugins

- **Arc Assistant** (`plugins/arc-assistant`): a floating robot that answers questions, explains and edits code, listens to speech, and controls Arc through your Agents provider. Version 0.7.0 needs an Arc build that includes the editor actions API (the release after 0.1.5-beta.1). Older Arc builds bundle the assistant themselves.

## Add or update a plugin

See [CONTRIBUTING.md](CONTRIBUTING.md). Add `plugins/<id>/plugin.json` and `main.js` for a plugin kept in this repository, or `plugins/<id>/source.json` to point at an external GitHub repository. Add `themes/<id>/theme.json` for a theme. Run `node scripts/build-registry.mjs`, and open a pull request with the regenerated `registry.json`.

## External plugins

Third-party plugins live in their authors' repositories. Arc-authored plugins and themes stay in this repository. An external plugin folder contains only `source.json`:

```json
{
  "repository": "DauphinDM/arc-nife",
  "ref": "dacbead12a9dbf0e078ac51137d44543a108b6aa",
  "path": "plugin"
}
```

`repository` is a GitHub `owner/repo` name. `ref` is a full 40-character commit SHA; branches and tags are rejected because they move. `path` is an optional safe relative subdirectory; omit it when the plugin files sit at the repository root.

The build script downloads the commit tarball from GitHub, extracts only the selected subdirectory, rejects links, unsafe paths, and oversized entries, and records each file's size and SHA-256 in `registry.json`. Arc verifies both before installing and downloads from `raw.githubusercontent.com/<owner>/<repo>/<commit>/<subdir>/<file>`. To update an external plugin, update `ref` to a reviewed commit, run the build script, and open a pull request with the regenerated `registry.json`.

## Validate

```sh
node scripts/build-registry.mjs --check
node --test scripts/build-registry.test.mjs tests/*.test.mjs
```
