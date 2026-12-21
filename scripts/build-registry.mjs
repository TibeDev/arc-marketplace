import { createHash } from "node:crypto";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SCHEMA_VERSION = 2;
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const REPOSITORY_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const COMMIT_PATTERN = /^[a-f0-9]{40}$/i;
const ICON_PATTERN = /\.(svg|png|webp)$/i;
const MAX_FILES = 100;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 5 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 32 * 1024 * 1024;
const MAX_EXTRACTED_BYTES = 32 * 1024 * 1024;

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

function validatePointer(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be a JSON object.`);
  const repository = typeof value.repository === "string" ? value.repository.trim() : "";
  if (
    !REPOSITORY_PATTERN.test(repository) ||
    repository.split("/").some((part) => part === "." || part === "..")
  ) {
    throw new Error(`${label} repository must be a GitHub "owner/repo" name.`);
  }
  const ref = typeof value.ref === "string" ? value.ref.trim() : "";
  if (!COMMIT_PATTERN.test(ref)) throw new Error(`${label} ref must be a full 40-character commit SHA.`);
  if (value.path !== undefined) assertSafePath(value.path, `${label} path`);
  return {
    repository,
    ref: ref.toLowerCase(),
    ...(value.path === undefined ? {} : { path: value.path }),
  };
}

export function githubArchiveUrl(pointer) {
  const [owner, repo] = pointer.repository.split("/");
  return `https://codeload.github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/tar.gz/${encodeURIComponent(pointer.ref)}`;
}

async function defaultFetchArchive(url, maxBytes = MAX_ARCHIVE_BYTES) {
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) throw new Error(`Could not download archive ${url} (status ${response.status}).`);
  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new Error(`Archive exceeds the ${Math.floor(maxBytes / (1024 * 1024))} MB download limit.`);
  }
  if (!response.body) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.byteLength > maxBytes) {
      throw new Error(`Archive exceeds the ${Math.floor(maxBytes / (1024 * 1024))} MB download limit.`);
    }
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error(`Archive exceeds the ${Math.floor(maxBytes / (1024 * 1024))} MB download limit.`);
    }
    chunks.push(value);
  }
  const buffer = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return buffer;
}

function readTarString(buffer, start, length) {
  let end = start;
  const limit = start + length;
  while (end < limit && buffer[end] !== 0) end += 1;
  return buffer.toString("utf8", start, end);
}

function readNullTerminated(buffer) {
  let end = 0;
  while (end < buffer.length && buffer[end] !== 0) end += 1;
  return buffer.toString("utf8", 0, end);
}

function parsePaxPath(buffer, label) {
  let offset = 0;
  let result;
  while (offset < buffer.length) {
    const space = buffer.indexOf(0x20, offset);
    if (space < 0) throw new Error(`${label} archive has an invalid PAX header.`);
    const length = Number.parseInt(buffer.toString("ascii", offset, space), 10);
    if (!Number.isInteger(length) || length <= 0 || offset + length > buffer.length) {
      throw new Error(`${label} archive has an invalid PAX header.`);
    }
    const record = buffer.toString("utf8", space + 1, offset + length - 1);
    const equals = record.indexOf("=");
    if (equals > 0 && record.slice(0, equals) === "path") result = record.slice(equals + 1);
    offset += length;
  }
  return result;
}

function extractArchiveFiles(archive, pointer, label) {
  let tar;
  try {
    tar = gunzipSync(archive, { maxOutputLength: MAX_EXTRACTED_BYTES });
  } catch {
    throw new Error(`${label} archive is not a valid gzip file or exceeds the extraction limit.`);
  }
  const selected = new Map();
  let offset = 0;
  let rootDirectory;
  let nextPath;
  while (offset + 512 <= tar.length) {
    let allZero = true;
    for (let index = offset; index < offset + 512; index += 1) {
      if (tar[index] !== 0) {
        allZero = false;
        break;
      }
    }
    if (allZero) break;
    const name = readTarString(tar, offset, 100);
    const prefix = readTarString(tar, offset + 345, 155);
    const fullName = nextPath ?? (prefix ? `${prefix}/${name}` : name);
    nextPath = undefined;
    const sizeText = readTarString(tar, offset + 124, 12).trim();
    if (!/^[0-7]*$/.test(sizeText)) throw new Error(`${label} archive has an invalid entry size.`);
    const size = sizeText ? Number.parseInt(sizeText, 8) : 0;
    const type = String.fromCharCode(tar[offset + 156]);
    const dataStart = offset + 512;
    const dataEnd = dataStart + size;
    if (!Number.isSafeInteger(size) || dataEnd > tar.length) {
      throw new Error(`${label} archive entry is truncated.`);
    }
    const entryBytes = tar.subarray(dataStart, dataEnd);
    offset = dataStart + Math.ceil(size / 512) * 512;
    if (type === "g") continue;
    if (type === "x") {
      nextPath = parsePaxPath(entryBytes, label) ?? nextPath;
      continue;
    }
    if (type === "L") {
      nextPath = readNullTerminated(entryBytes);
      continue;
    }
    if (type === "1" || type === "2") {
      throw new Error(`${label} archive contains a link, which is not allowed.`);
    }
    if (type !== "0" && type !== "\0" && type !== "5") {
      throw new Error(`${label} archive contains an unsupported entry type.`);
    }
    const isDirectory = type === "5";
    const cleanName = isDirectory && fullName.endsWith("/") ? fullName.slice(0, -1) : fullName;
    if (!cleanName) continue;
    assertSafePath(cleanName, `${label} archive entry`);
    const segments = cleanName.split("/");
    if (rootDirectory === undefined) rootDirectory = segments[0];
    else if (segments[0] !== rootDirectory) {
      throw new Error(`${label} archive must have a single top-level directory.`);
    }
    if (isDirectory) continue;
    const targetPrefix = pointer.path ? `${rootDirectory}/${pointer.path}/` : `${rootDirectory}/`;
    if (!cleanName.startsWith(targetPrefix)) continue;
    const relative = cleanName.slice(targetPrefix.length);
    if (relative.split("/").some((part) => part.startsWith(".") || part === "README.md")) continue;
    if (selected.has(relative)) throw new Error(`${label} archive contains duplicate path "${relative}".`);
    if (entryBytes.length > MAX_FILE_BYTES) throw new Error(`${label}/${relative} exceeds the 2 MB file limit.`);
    selected.set(relative, Buffer.from(entryBytes));
  }
  if (rootDirectory === undefined) throw new Error(`${label} archive is empty.`);
  return selected;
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
  const iconGlyph = typeof value.iconGlyph === "string" ? value.iconGlyph.trim() : undefined;
  if (iconGlyph !== undefined && (!iconGlyph || [...iconGlyph].length > 8 || /\s/.test(iconGlyph))) {
    throw new Error(`${label} iconGlyph must be 1–8 non-whitespace characters.`);
  }
  const iconColor = typeof value.iconColor === "string" ? value.iconColor.trim() : undefined;
  if (iconColor !== undefined) {
    if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(iconColor)) {
      throw new Error(`${label} iconColor must be a hex color.`);
    }
    if (iconGlyph === undefined) throw new Error(`${label} iconColor requires iconGlyph.`);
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
    ...(iconGlyph === undefined ? {} : { iconGlyph }),
    ...(iconColor === undefined ? {} : { iconColor }),
    ...(value.tags === undefined ? {} : { tags: value.tags.map((tag) => tag.trim()) }),
  };
}

const THEME_CORE_COLORS = [
  "background", "editor", "text", "border", "sidebar", "raised", "muted",
  "secondaryText", "selected", "hover",
];

function validateTheme(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be a JSON object.`);
  const id = value.id;
  if (typeof id !== "string" || !ID_PATTERN.test(id)) throw new Error(`${label} id is invalid.`);
  if (typeof value.name !== "string" || !value.name.trim()) throw new Error(`${label} name is required.`);
  if (value.version !== undefined && (typeof value.version !== "string" || !value.version.trim())) {
    throw new Error(`${label} version must be a non-empty string.`);
  }
  if (value.description !== undefined && (typeof value.description !== "string" || !value.description.trim())) {
    throw new Error(`${label} description must be a non-empty string.`);
  }
  if (value.author !== undefined && (typeof value.author !== "string" || !value.author.trim())) {
    throw new Error(`${label} author must be a non-empty string.`);
  }
  if (value.tags !== undefined && (!Array.isArray(value.tags) || value.tags.some((tag) => typeof tag !== "string" || !tag.trim()))) {
    throw new Error(`${label} tags must be an array of non-empty strings.`);
  }
  if (!value.colors || typeof value.colors !== "object" || Array.isArray(value.colors)) {
    throw new Error(`${label} colors must be an object.`);
  }
  if (THEME_CORE_COLORS.some((key) => typeof value.colors[key] !== "string")) {
    throw new Error(`${label} colors must include ${THEME_CORE_COLORS.join(", ")}.`);
  }
  return {
    id,
    name: value.name.trim(),
    version: value.version?.trim() ?? "1.0.0",
    description: value.description?.trim() ?? `${value.name.trim()} color theme.`,
    ...(value.author === undefined ? {} : { author: value.author.trim() }),
    ...(value.tags === undefined ? {} : { tags: value.tags.map((tag) => tag.trim()) }),
  };
}

function finalizeFiles(files, label, required, icon) {
  files.sort((a, b) => a.path.localeCompare(b.path));
  if (files.length > MAX_FILES) throw new Error(`${label} exceeds the ${MAX_FILES} file limit.`);
  let total = 0;
  for (const file of files) {
    if (file.size > MAX_FILE_BYTES) throw new Error(`${label}/${file.path} exceeds the 2 MB file limit.`);
    total += file.size;
  }
  if (total > MAX_TOTAL_BYTES) throw new Error(`${label} exceeds the 5 MB size limit.`);
  const paths = new Set(files.map((file) => file.path));
  for (const name of required) {
    if (!paths.has(name)) throw new Error(`${label} is missing ${name}.`);
  }
  if (icon !== undefined && !paths.has(icon)) throw new Error(`${label} icon is not listed in the files.`);
  return files;
}

async function collectFiles(folder, label, required, icon) {
  const listed = await listFiles(folder);
  const files = [];
  for (const file of listed) {
    assertSafePath(file.relative, `${label}/${file.relative}`);
    const info = await stat(file.full);
    if (info.size > MAX_FILE_BYTES) throw new Error(`${label}/${file.relative} exceeds the 2 MB file limit.`);
    const bytes = await readFile(file.full);
    files.push({ path: file.relative, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
  }
  return finalizeFiles(files, label, required, icon);
}

function collectArchiveFiles(selected, label, required, icon) {
  const files = [];
  for (const [relative, bytes] of selected) {
    files.push({ path: relative, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
  }
  return finalizeFiles(files, label, required, icon);
}

async function buildThemeEntry(themesDirectory, directoryName) {
  const folder = path.join(themesDirectory, directoryName);
  const label = `themes/${directoryName}`;
  const theme = validateTheme(JSON.parse(await readFile(path.join(folder, "theme.json"), "utf8")), `${label}/theme.json`);
  if (theme.id !== directoryName) throw new Error(`${label} folder name must match theme ID "${theme.id}".`);
  const files = await collectFiles(folder, label, ["theme.json"]);
  return {
    id: theme.id,
    type: "theme",
    name: theme.name,
    version: theme.version,
    description: theme.description,
    ...(theme.author === undefined ? {} : { author: theme.author }),
    source: { kind: "marketplace", path: `themes/${theme.id}` },
    files,
    ...(theme.tags === undefined ? {} : { tags: theme.tags }),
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

function pluginEntryFromManifest(manifest, files, source, repository) {
  return {
    id: manifest.id,
    type: "plugin",
    name: manifest.name,
    version: manifest.version,
    description: manifest.description,
    ...(manifest.author === undefined ? {} : { author: manifest.author }),
    ...(repository === undefined ? {} : { repository }),
    source,
    files,
    ...(manifest.tags === undefined ? {} : { tags: manifest.tags }),
    ...(manifest.icon === undefined ? {} : { icon: manifest.icon }),
    ...(manifest.iconGlyph === undefined ? {} : { iconGlyph: manifest.iconGlyph }),
    ...(manifest.iconColor === undefined ? {} : { iconColor: manifest.iconColor }),
  };
}

async function buildExternalEntry(pointer, directoryName, label, fetchArchive) {
  const url = githubArchiveUrl(pointer);
  const fetched = await fetchArchive(url, { maxBytes: MAX_ARCHIVE_BYTES });
  const archive = fetched instanceof Uint8Array
    ? fetched
    : fetched instanceof ArrayBuffer
      ? new Uint8Array(fetched)
      : null;
  if (!archive) throw new Error(`${label} archive fetcher must return bytes.`);
  if (archive.byteLength > MAX_ARCHIVE_BYTES) {
    throw new Error(`${label} archive exceeds the ${Math.floor(MAX_ARCHIVE_BYTES / (1024 * 1024))} MB download limit.`);
  }
  const selected = extractArchiveFiles(archive, pointer, label);
  const manifestBytes = selected.get("plugin.json");
  if (!manifestBytes) throw new Error(`${label} is missing plugin.json.`);
  const manifest = validateManifest(JSON.parse(manifestBytes.toString("utf8")), `${label}/plugin.json`);
  if (manifest.id !== directoryName) throw new Error(`${label} folder name must match plugin ID "${manifest.id}".`);
  const files = collectArchiveFiles(selected, label, ["plugin.json", "main.js"], manifest.icon);
  const source = {
    kind: "github",
    repository: pointer.repository,
    ref: pointer.ref,
    ...(pointer.path === undefined ? {} : { path: pointer.path }),
  };
  return pluginEntryFromManifest(manifest, files, source, `https://github.com/${pointer.repository}`);
}

async function buildEntry(pluginsDirectory, directoryName, fetchArchive) {
  const folder = path.join(pluginsDirectory, directoryName);
  const label = `plugins/${directoryName}`;
  const entries = await readdir(folder, { withFileTypes: true });
  const names = entries.map((entry) => entry.name);
  if (names.includes("source.json")) {
    const extras = names.filter((name) => name !== "source.json");
    if (extras.length > 0) {
      throw new Error(`${label} must contain only source.json when using an external plugin.`);
    }
    const pointerEntry = entries.find((entry) => entry.name === "source.json");
    if (!pointerEntry?.isFile()) throw new Error(`${label}/source.json must be a regular file.`);
    const pointer = validatePointer(
      JSON.parse(await readFile(path.join(folder, "source.json"), "utf8")),
      `${label}/source.json`,
    );
    return buildExternalEntry(pointer, directoryName, label, fetchArchive);
  }
  if (!names.includes("plugin.json")) throw new Error(`${label} is missing plugin.json or source.json.`);
  const manifest = validateManifest(JSON.parse(await readFile(path.join(folder, "plugin.json"), "utf8")), `${label}/plugin.json`);
  if (manifest.id !== directoryName) throw new Error(`${label} folder name must match plugin ID "${manifest.id}".`);
  const files = await collectFiles(folder, label, ["plugin.json", "main.js"], manifest.icon);
  return pluginEntryFromManifest(
    manifest,
    files,
    { kind: "marketplace", path: `plugins/${manifest.id}` },
    manifest.repository,
  );
}

async function readExistingRegistry(registryPath) {
  try {
    return JSON.parse(await readFile(registryPath, "utf8"));
  } catch {
    return null;
  }
}

export async function buildRegistry(root = ROOT, options = {}) {
  const fetchArchive = options.fetchArchive ?? defaultFetchArchive;
  const listDirectories = async (parent) => {
    try {
      return (await readdir(parent, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
        .map((entry) => entry.name)
        .sort();
    } catch (error) {
      if (error?.code === "ENOENT") return [];
      throw error;
    }
  };
  const pluginsDirectory = path.join(root, "plugins");
  const themesDirectory = path.join(root, "themes");
  const plugins = [];
  const ids = new Set();
  for (const directoryName of await listDirectories(pluginsDirectory)) {
    const entry = await buildEntry(pluginsDirectory, directoryName, fetchArchive);
    if (ids.has(entry.id)) throw new Error(`Duplicate entry ID "${entry.id}".`);
    ids.add(entry.id);
    plugins.push(entry);
  }
  for (const directoryName of await listDirectories(themesDirectory)) {
    const entry = await buildThemeEntry(themesDirectory, directoryName);
    if (ids.has(entry.id)) throw new Error(`Duplicate entry ID "${entry.id}".`);
    ids.add(entry.id);
    plugins.push(entry);
  }
  plugins.sort((a, b) => a.id.localeCompare(b.id) || a.type.localeCompare(b.type));

  const registryPath = path.join(root, "registry.json");
  const existing = await readExistingRegistry(registryPath);
  const unchanged = existing !== null && JSON.stringify(existing.plugins) === JSON.stringify(plugins);
  const generatedAt = unchanged && typeof existing.generatedAt === "string"
    ? existing.generatedAt
    : new Date().toISOString();
  return { schemaVersion: SCHEMA_VERSION, generatedAt, plugins };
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
