import { createHash } from "node:crypto";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const ICON_PATTERN = /\.(svg|png|webp)$/i;
const MAX_FILES = 100;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 5 * 1024 * 1024;

function assertSafePath(value, label) {
  if (
    typeof value !== "string" ||
    !value ||
    value.startsWith("/") ||
    value.startsWith("\\") ||
    value.includes("\\") ||
    /^[a-z]:/i.test(value) ||
    value.split("/").some((part) => !part || part === "." || part === "..")
  ) {
    throw new Error(`${label} must be a safe relative path.`);
  }
}

function validateManifest(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be a JSON object.`);
  const id = value.id;
  if (typeof id !== "string" || !ID_PATTERN.test(id)) throw new Error(`${label} id is invalid.`);
  if (typeof value.name !== "string" || !value.name.trim()) throw new Error(`${label} name is required.`);
  if (typeof value.version !== "string" || !value.version.trim()) throw new Error(`${label} version is required.`);
  if (typeof value.description !== "string") throw new Error(`${label} description is required.`);
  if (value.main !== "main.js") throw new Error(`${label} main must be "main.js".`);
  if (value.author !== undefined && (typeof value.author !== "string" || !value.author.trim())) {
    throw new Error(`${label} author must be a non-empty string.`);
  }
  if (value.repository !== undefined && (typeof value.repository !== "string" || !value.repository.trim())) {
    throw new Error(`${label} repository must be a non-empty string.`);
  }
  if (value.icon !== undefined) assertSafePath(value.icon, `${label} icon`);
  if (value.icon !== undefined && !ICON_PATTERN.test(value.icon)) {
    throw new Error(`${label} icon must be SVG, PNG, or WebP.`);
  }
  if (value.tags !== undefined && (!Array.isArray(value.tags) || value.tags.some((tag) => typeof tag !== "string" || !tag.trim()))) {
    throw new Error(`${label} tags must be an array of non-empty strings.`);
  }
  return {
    id,
    name: value.name.trim(),
    version: value.version.trim(),
    description: value.description.trim(),
    ...(value.author === undefined ? {} : { author: value.author.trim() }),
    ...(value.repository === undefined ? {} : { repository: value.repository.trim() }),
    ...(value.icon === undefined ? {} : { icon: value.icon }),
    ...(value.tags === undefined ? {} : { tags: value.tags.map((tag) => tag.trim()) }),
  };
}

async function listFiles(directory, prefix = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.name === "README.md") continue;
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listFiles(full, relative));
    } else if (entry.isFile()) {
      files.push({ relative, full });
    } else {
      throw new Error(`${relative} must be a regular file.`);
    }
  }
  return files;
}

async function buildEntry(pluginsDirectory, directoryName) {
  const folder = path.join(pluginsDirectory, directoryName);
  const manifestPath = path.join(folder, "plugin.json");
  const label = `plugins/${directoryName}`;
  const manifest = validateManifest(JSON.parse(await readFile(manifestPath, "utf8")), `${label}/plugin.json`);
  if (manifest.id !== directoryName) throw new Error(`${label} folder name must match plugin ID "${manifest.id}".`);

  const listed = await listFiles(folder);
  const files = [];
  let total = 0;
  for (const file of listed) {
    assertSafePath(file.relative, `${label}/${file.relative}`);
    const info = await stat(file.full);
    if (info.size > MAX_FILE_BYTES) throw new Error(`${label}/${file.relative} exceeds the 2 MB file limit.`);
    const bytes = await readFile(file.full);
    total += bytes.length;
    files.push({ path: file.relative, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  if (files.length > MAX_FILES) throw new Error(`${label} exceeds the ${MAX_FILES} file limit.`);
  if (total > MAX_TOTAL_BYTES) throw new Error(`${label} exceeds the 5 MB plugin size limit.`);
  const paths = new Set(files.map((file) => file.path));
  if (!paths.has("plugin.json")) throw new Error(`${label} is missing plugin.json.`);
  if (!paths.has("main.js")) throw new Error(`${label} is missing main.js.`);
  if (manifest.icon !== undefined && !paths.has(manifest.icon)) {
    throw new Error(`${label} icon is not listed in the plugin files.`);
  }

  return {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    description: manifest.description,
    ...(manifest.author === undefined ? {} : { author: manifest.author }),
    ...(manifest.repository === undefined ? {} : { repository: manifest.repository }),
    path: `plugins/${manifest.id}`,
    files,
    ...(manifest.tags === undefined ? {} : { tags: manifest.tags }),
    ...(manifest.icon === undefined ? {} : { icon: manifest.icon }),
  };
}

async function readExistingRegistry(registryPath) {
  try {
    return JSON.parse(await readFile(registryPath, "utf8"));
  } catch {
    return null;
  }
}

export async function buildRegistry(root = ROOT) {
  const pluginsDirectory = path.join(root, "plugins");
  const directoryNames = (await readdir(pluginsDirectory, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort();
  const plugins = [];
  const ids = new Set();
  for (const directoryName of directoryNames) {
    const entry = await buildEntry(pluginsDirectory, directoryName);
    if (ids.has(entry.id)) throw new Error(`Duplicate plugin ID "${entry.id}".`);
    ids.add(entry.id);
    plugins.push(entry);
  }
  plugins.sort((a, b) => a.id.localeCompare(b.id));

  const registryPath = path.join(root, "registry.json");
  const existing = await readExistingRegistry(registryPath);
  const unchanged = existing !== null && JSON.stringify(existing.plugins) === JSON.stringify(plugins);
  const generatedAt = unchanged && typeof existing.generatedAt === "string"
    ? existing.generatedAt
    : new Date().toISOString();
  return { schemaVersion: 1, generatedAt, plugins };
}

export function renderRegistry(registry) {
  return `${JSON.stringify(registry, null, 2)}\n`;
}

export async function checkRegistry(root = ROOT) {
  const registry = await buildRegistry(root);
  const expected = renderRegistry(registry);
  let actual;
  try {
    actual = await readFile(path.join(root, "registry.json"), "utf8");
  } catch {
    throw new Error("registry.json is missing. Run node scripts/build-registry.mjs.");
  }
  if (actual !== expected) throw new Error("registry.json is out of date. Run node scripts/build-registry.mjs.");
}

async function main() {
  const root = ROOT;
  if (process.argv.includes("--check")) {
    await checkRegistry(root);
    console.log("registry.json is up to date.");
    return;
  }
  const registry = await buildRegistry(root);
  await writeFile(path.join(root, "registry.json"), renderRegistry(registry));
  console.log(`Wrote registry.json with ${registry.plugins.length} plugin(s).`);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
