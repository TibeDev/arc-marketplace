import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { buildRegistry, renderRegistry } from "./build-registry.mjs";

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
  assert.match(renderRegistry(registry), /"schemaVersion": 1/);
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
    path: "themes/coffee",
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
