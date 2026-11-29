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

async function collectFiles(folder, label, required, icon) {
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
  if (total > MAX_TOTAL_BYTES) throw new Error(`${label} exceeds the 5 MB size limit.`);
  const paths = new Set(files.map((file) => file.path));
  for (const name of required) {
    if (!paths.has(name)) throw new Error(`${label} is missing ${name}.`);
  }
  if (icon !== undefined && !paths.has(icon)) throw new Error(`${label} icon is not listed in the files.`);
  return files;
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
    path: `themes/${theme.id}`,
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

async function buildEntry(pluginsDirectory, directoryName) {
  const folder = path.join(pluginsDirectory, directoryName);
  const manifestPath = path.join(folder, "plugin.json");
  const label = `plugins/${directoryName}`;
  const manifest = validateManifest(JSON.parse(await readFile(manifestPath, "utf8")), `${label}/plugin.json`);
  if (manifest.id !== directoryName) throw new Error(`${label} folder name must match plugin ID "${manifest.id}".`);

  const files = await collectFiles(folder, label, ["plugin.json", "main.js"], manifest.icon);

  return {
    id: manifest.id,
    type: "plugin",
    name: manifest.name,
    version: manifest.version,
    description: manifest.description,
    ...(manifest.author === undefined ? {} : { author: manifest.author }),
    ...(manifest.repository === undefined ? {} : { repository: manifest.repository }),
    path: `plugins/${manifest.id}`,
    files,
    ...(manifest.tags === undefined ? {} : { tags: manifest.tags }),
    ...(manifest.icon === undefined ? {} : { icon: manifest.icon }),
    ...(manifest.iconGlyph === undefined ? {} : { iconGlyph: manifest.iconGlyph }),
    ...(manifest.iconColor === undefined ? {} : { iconColor: manifest.iconColor }),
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
    const entry = await buildEntry(pluginsDirectory, directoryName);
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
