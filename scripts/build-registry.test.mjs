import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { buildRegistry, githubArchiveUrl, renderRegistry } from "./build-registry.mjs";

async function makeRoot() {
  return mkdtemp(path.join(tmpdir(), "arc-marketplace-"));
}

async function addPlugin(root, folder, manifest, files = {}) {
  const directory = path.join(root, "plugins", folder);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "plugin.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(directory, name);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
}

async function addPointer(root, folder, pointer) {
  const directory = path.join(root, "plugins", folder);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "source.json"), `${JSON.stringify(pointer, null, 2)}\n`);
}

function tarEntry(name, content = "", type = "0") {
  const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content);
  const header = Buffer.alloc(512);
  header.write(name, 0, 100, "utf8");
  header.write("0000644\0", 100);
  header.write("0000000\0", 108);
  header.write("0000000\0", 116);
  header.write(`${bytes.length.toString(8).padStart(11, "0")}\0`, 124, 12);
  header.write("00000000000\0", 136);
  header.fill(0x20, 148, 156);
  header.write(type, 156, 1, "ascii");
  header.write("ustar\0", 257);
  header.write("00", 263);
  const blocks = [header];
  if (bytes.length > 0) {
    blocks.push(bytes);
    const padding = (512 - (bytes.length % 512)) % 512;
    if (padding > 0) blocks.push(Buffer.alloc(padding));
  }
  return Buffer.concat(blocks);
}

function tarArchive(entries) {
  return gzipSync(Buffer.concat([...entries.map((entry) => tarEntry(entry.name, entry.content, entry.type)), Buffer.alloc(1024)]));
}

function archiveFetcher(entries, calls = []) {
  return async (url) => {
    calls.push(url);
    return tarArchive(entries);
  };
}

const COMMIT = "dacbead12a9dbf0e078ac51137d44543a108b6aa";
const ARCHIVE_ROOT = `arc-nife-${COMMIT}`;

const baseManifest = (id) => ({
  id,
  name: id,
  version: "1.0.0",
  description: "Test plugin.",
  main: "main.js",
});

test("computes sorted checksums and sizes", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPlugin(root, "hello", baseManifest("hello"), { "main.js": "export function activate() {}", "icon.svg": "<svg/>" });
  await writeFile(path.join(root, "plugins", "hello", "plugin.json"), `${JSON.stringify({ ...baseManifest("hello"), icon: "icon.svg" }, null, 2)}\n`);

  const registry = await buildRegistry(root);
  assert.equal(registry.plugins.length, 1);
  assert.deepEqual(registry.plugins[0].files.map((file) => file.path), ["icon.svg", "main.js", "plugin.json"]);
  const main = registry.plugins[0].files.find((file) => file.path === "main.js");
  assert.equal(main.size, Buffer.byteLength("export function activate() {}"));
  assert.equal(main.sha256, createHash("sha256").update("export function activate() {}").digest("hex"));
  assert.deepEqual(registry.plugins[0].source, { kind: "marketplace", path: "plugins/hello" });
  assert.equal("path" in registry.plugins[0], false);
  assert.match(renderRegistry(registry), /"schemaVersion": 2/);
});

test("rejects duplicate plugin IDs", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPlugin(root, "first", baseManifest("same"), { "main.js": "" });
  await addPlugin(root, "second", baseManifest("same"), { "main.js": "" });
  await assert.rejects(() => buildRegistry(root), /folder name must match|Duplicate plugin ID/);
});

test("rejects a plugin without main.js", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPlugin(root, "hello", baseManifest("hello"));
  await assert.rejects(() => buildRegistry(root), /missing main\.js/);
});

test("rejects an unsafe icon path", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPlugin(root, "hello", { ...baseManifest("hello"), icon: "../evil.svg" }, { "main.js": "" });
  await assert.rejects(() => buildRegistry(root), /safe relative path/);
});

test("rejects an oversized file", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPlugin(root, "hello", baseManifest("hello"), { "main.js": "x".repeat(2 * 1024 * 1024 + 1) });
  await assert.rejects(() => buildRegistry(root), /2 MB file limit/);
});

test("builds theme entries with shared file checksums", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = path.join(root, "themes", "coffee");
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "theme.json"), JSON.stringify({
    id: "coffee",
    name: "Coffee",
    colors: { background: "#111111", editor: "#111111", text: "#eeeeee", border: "#222222", sidebar: "#111111", raised: "#222222", muted: "#888888", secondaryText: "#bbbbbb", selected: "#333333", hover: "#222222" },
  }));

  const registry = await buildRegistry(root);
  assert.equal(registry.plugins.length, 1);
  assert.deepEqual(registry.plugins[0], {
    id: "coffee",
    type: "theme",
    name: "Coffee",
    version: "1.0.0",
    description: "Coffee color theme.",
    source: { kind: "marketplace", path: "themes/coffee" },
    files: registry.plugins[0].files,
  });
  assert.deepEqual(registry.plugins[0].files.map((file) => file.path), ["theme.json"]);
});

test("builds glyph icons", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPlugin(root, "hello", { ...baseManifest("hello"), iconGlyph: "\ue712", iconColor: "#61afef" }, { "main.js": "" });
  const registry = await buildRegistry(root);
  assert.equal(registry.plugins[0].iconGlyph, "\ue712");
  assert.equal(registry.plugins[0].iconColor, "#61afef");
});

test("rejects an icon color without a glyph", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPlugin(root, "hello", { ...baseManifest("hello"), iconColor: "#61afef" }, { "main.js": "" });
  await assert.rejects(() => buildRegistry(root), /iconColor requires iconGlyph/);
});

test("rejects a theme without core colors", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = path.join(root, "themes", "broken");
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "theme.json"), JSON.stringify({ id: "broken", name: "Broken", colors: {} }));
  await assert.rejects(() => buildRegistry(root), /colors must include/);
});

test("reuses generatedAt when plugins are unchanged", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPlugin(root, "hello", baseManifest("hello"), { "main.js": "" });
  const first = await buildRegistry(root);
  await writeFile(path.join(root, "registry.json"), renderRegistry(first));
  const second = await buildRegistry(root);
  assert.equal(first.generatedAt, second.generatedAt);
  assert.equal(renderRegistry(first), await readFile(path.join(root, "registry.json"), "utf8"));
});

test("builds an external plugin from a pinned commit archive", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPointer(root, "arc-nife", {
    repository: "DauphinDM/arc-nife",
    ref: COMMIT,
    path: "plugin",
  });
  const manifest = {
    ...baseManifest("arc-nife"),
    version: "0.1.1",
    author: "DauphinDM",
    repository: "https://github.com/someone/else",
    icon: "icon.png",
    tags: ["language"],
  };
  const calls = [];
  const registry = await buildRegistry(root, {
    fetchArchive: archiveFetcher([
      { name: `${ARCHIVE_ROOT}/README.md`, content: "readme" },
      { name: `${ARCHIVE_ROOT}/plugin/`, type: "5" },
      { name: `${ARCHIVE_ROOT}/plugin/plugin.json`, content: JSON.stringify(manifest) },
      { name: `${ARCHIVE_ROOT}/plugin/main.js`, content: "export function activate() {}" },
      { name: `${ARCHIVE_ROOT}/plugin/icon.png`, content: "png" },
      { name: `${ARCHIVE_ROOT}/plugin/README.md`, content: "ignored" },
      { name: `${ARCHIVE_ROOT}/plugin/.hidden`, content: "ignored" },
    ], calls),
  });
  assert.deepEqual(calls, [githubArchiveUrl({ repository: "DauphinDM/arc-nife", ref: COMMIT })]);
  assert.equal(calls[0], `https://codeload.github.com/DauphinDM/arc-nife/tar.gz/${COMMIT}`);
  assert.equal(registry.schemaVersion, 2);
  assert.equal(registry.plugins.length, 1);
  const entry = registry.plugins[0];
  assert.equal(entry.id, "arc-nife");
  assert.equal(entry.version, "0.1.1");
  assert.equal(entry.author, "DauphinDM");
  assert.equal(entry.repository, "https://github.com/DauphinDM/arc-nife");
  assert.deepEqual(entry.source, {
    kind: "github",
    repository: "DauphinDM/arc-nife",
    ref: COMMIT,
    path: "plugin",
  });
  assert.deepEqual(entry.files.map((file) => file.path), ["icon.png", "main.js", "plugin.json"]);
  const main = entry.files.find((file) => file.path === "main.js");
  assert.equal(main.sha256, createHash("sha256").update("export function activate() {}").digest("hex"));
  assert.equal("path" in entry, false);
});

test("builds an external plugin from the repository root without a path", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPointer(root, "root-plugin", { repository: "owner/repo", ref: COMMIT });
  const registry = await buildRegistry(root, {
    fetchArchive: archiveFetcher([
      { name: `${ARCHIVE_ROOT}/plugin.json`, content: JSON.stringify(baseManifest("root-plugin")) },
      { name: `${ARCHIVE_ROOT}/main.js`, content: "export function activate() {}" },
    ]),
  });
  assert.deepEqual(registry.plugins[0].source, {
    kind: "github",
    repository: "owner/repo",
    ref: COMMIT,
  });
  assert.equal(registry.plugins[0].repository, "https://github.com/owner/repo");
});

test("rejects mixed plugin folders and missing pointers", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPlugin(root, "mixed", baseManifest("mixed"), { "main.js": "" });
  await writeFile(path.join(root, "plugins", "mixed", "source.json"), JSON.stringify({
    repository: "owner/repo",
    ref: COMMIT,
  }));
  await assert.rejects(() => buildRegistry(root), /only source\.json/);

  const emptyRoot = await makeRoot();
  t.after(() => rm(emptyRoot, { recursive: true, force: true }));
  await mkdir(path.join(emptyRoot, "plugins", "empty"), { recursive: true });
  await assert.rejects(() => buildRegistry(emptyRoot), /missing plugin\.json or source\.json/);

  const pointerRoot = await makeRoot();
  t.after(() => rm(pointerRoot, { recursive: true, force: true }));
  await addPointer(pointerRoot, "broken", { repository: "owner/repo" });
  await assert.rejects(() => buildRegistry(pointerRoot), /full 40-character commit SHA/);
});

test("rejects invalid pointers", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  const cases = [
    [{ repository: "https://github.com/owner/repo", ref: COMMIT }, /GitHub "owner\/repo"/],
    [{ repository: "owner/repo/extra", ref: COMMIT }, /GitHub "owner\/repo"/],
    [{ repository: "owner/repo", ref: "main" }, /full 40-character commit SHA/],
    [{ repository: "owner/repo", ref: "dacbead" }, /full 40-character commit SHA/],
    [{ repository: "owner/repo", ref: "a".repeat(39) }, /full 40-character commit SHA/],
    [{ repository: "owner/repo", ref: "g".repeat(40) }, /full 40-character commit SHA/],
    [{ repository: "owner/repo", ref: COMMIT, path: "../plugin" }, /safe relative path/],
    [{ repository: "owner/repo", ref: COMMIT, path: "/plugin" }, /safe relative path/],
  ];
  for (const [index, [pointer, pattern]] of cases.entries()) {
    await addPointer(root, `bad-${index}`, pointer);
    await assert.rejects(() => buildRegistry(root, { fetchArchive: async () => { throw new Error("unexpected fetch"); } }), pattern);
    await rm(path.join(root, "plugins", `bad-${index}`), { recursive: true, force: true });
  }
});

test("rejects unsafe archive entries", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPointer(root, "nife", { repository: "owner/repo", ref: COMMIT, path: "plugin" });
  const cases = [
    [[
      { name: `${ARCHIVE_ROOT}/plugin/plugin.json`, content: JSON.stringify(baseManifest("nife")) },
      { name: `${ARCHIVE_ROOT}/plugin/main.js`, content: "export function activate() {}" },
      { name: `${ARCHIVE_ROOT}/plugin/link.js`, content: "target", type: "2" },
    ], /link/],
    [[
      { name: `${ARCHIVE_ROOT}/plugin/plugin.json`, content: JSON.stringify(baseManifest("nife")) },
      { name: `${ARCHIVE_ROOT}/plugin/main.js`, content: "export function activate() {}" },
      { name: "/etc/passwd", content: "x" },
    ], /safe relative path/],
    [[
      { name: `${ARCHIVE_ROOT}/plugin/plugin.json`, content: JSON.stringify(baseManifest("nife")) },
      { name: `${ARCHIVE_ROOT}/plugin/main.js`, content: "export function activate() {}" },
      { name: `${ARCHIVE_ROOT}/plugin/../evil.js`, content: "x" },
    ], /safe relative path/],
    [[
      { name: `${ARCHIVE_ROOT}/plugin/plugin.json`, content: JSON.stringify(baseManifest("nife")) },
      { name: `${ARCHIVE_ROOT}/plugin/main.js`, content: "x".repeat(2 * 1024 * 1024 + 1) },
    ], /2 MB file limit/],
    [[
      { name: `${ARCHIVE_ROOT}/plugin/plugin.json`, content: JSON.stringify(baseManifest("nife")) },
      { name: `${ARCHIVE_ROOT}/plugin/main.js`, content: "export function activate() {}" },
      { name: "other-root/plugin/main.js", content: "x" },
    ], /single top-level directory/],
  ];
  for (const [entries, pattern] of cases) {
    await assert.rejects(
      () => buildRegistry(root, { fetchArchive: archiveFetcher(entries) }),
      pattern,
    );
  }
});

test("extracts only files under the chosen subdirectory", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPointer(root, "nife", { repository: "owner/repo", ref: COMMIT, path: "plugin" });
  const manifest = baseManifest("nife");
  await assert.rejects(
    () => buildRegistry(root, {
      fetchArchive: archiveFetcher([
        { name: `${ARCHIVE_ROOT}/plugin.json`, content: JSON.stringify(manifest) },
        { name: `${ARCHIVE_ROOT}/main.js`, content: "export function activate() {}" },
      ]),
    }),
    /missing plugin\.json/,
  );
  const registry = await buildRegistry(root, {
    fetchArchive: archiveFetcher([
      { name: `${ARCHIVE_ROOT}/plugin/plugin.json`, content: JSON.stringify(manifest) },
      { name: `${ARCHIVE_ROOT}/plugin/main.js`, content: "export function activate() {}" },
      { name: `${ARCHIVE_ROOT}/other/extra.js`, content: "x" },
    ]),
  });
  assert.deepEqual(registry.plugins[0].files.map((file) => file.path), ["main.js", "plugin.json"]);
});

test("rejects archive manifests with the wrong folder ID", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPointer(root, "nife", { repository: "owner/repo", ref: COMMIT, path: "plugin" });
  await assert.rejects(
    () => buildRegistry(root, {
      fetchArchive: archiveFetcher([
        { name: `${ARCHIVE_ROOT}/plugin/plugin.json`, content: JSON.stringify(baseManifest("other")) },
        { name: `${ARCHIVE_ROOT}/plugin/main.js`, content: "export function activate() {}" },
      ]),
    }),
    /folder name must match plugin ID/,
  );
});

test("rejects an invalid archive download", async (t) => {
  const root = await makeRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await addPointer(root, "nife", { repository: "owner/repo", ref: COMMIT, path: "plugin" });
  await assert.rejects(
    () => buildRegistry(root, { fetchArchive: async () => Buffer.from("not gzip") }),
    /valid gzip file/,
  );
});
