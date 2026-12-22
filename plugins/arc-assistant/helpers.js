// Arc Assistant: a floating robot with its own chats. It thinks through the
// user's Agents provider in hidden, unsaved provider chats and acts on Arc
// through permissioned MCP tools.

import { CAPRI_CLIPS } from "./capri.js";
export { CAPRI_CLIPS };

export const SERVER_NAME = "arc";
export const SELF_ID = "arc-assistant";
export const VIEW_NAMES = ["explorer", "search", "settings", "themeMaker", "preview", "agents", "github", "issues", "plugins", "builder", "remote", "terminal", "assistant"];
export const OPEN_ONLY_VIEWS = new Set(["terminal", "assistant"]);
export const WINDOW_ACTIONS = ["minimize", "maximize", "fullscreen", "exit_fullscreen", "center"];
export const ROBOT_SIZE = { width: 52, height: 52 };
export const ROBOT_SCALE = { min: 0.6, max: 2, step: 0.1 };
export const CHAT_SIZE = { width: 360, height: 420 };
export const BUBBLE_WIDTH = 340;
export const BUBBLE_MIN_MS = 6_000;
export const BUBBLE_MAX_MS = 25_000;
export const DEFAULT_SHORTCUTS = { ask: "ctrl+alt+a", talk: "ctrl+alt+s" };
export const DEFAULT_ROBOT_COLOR = "#7c9cff";
export const ROBOT_SHAPES = [
  { value: "pebble", label: "Pebble" },
  { value: "square", label: "Rounded square" },
  { value: "round", label: "Round" },
  { value: "blob", label: "Blob" },
  { value: "capsule", label: "Capsule" },
];
export const ROBOT_SKINS = [
  { value: "robot", label: "Robot" },
  { value: "capri", label: "Capri" },
];
export const EDGE_SNAP = 24;
export const RELEASE_GRACE_MS = 220;
export const BLUR_GRACE_MS = 400;
export const SLEEP_AFTER_MS = 120_000;
export const MAX_CHATS = 40;
export const MAX_MESSAGES = 200;
export const MAX_MESSAGE_CHARS = 20_000;
export const RECAP_CHARS = 8_000;
export const CAPABILITIES = ["edit", "terminal", "arc", "agents"];
export const CAPABILITY_LABELS = {
  read: "Read files and move around Arc",
  edit: "Change files",
  terminal: "Run terminal commands",
  arc: "Change Arc",
  agents: "Start and message Agents chats",
  speech: "Use the microphone",
};
export const CAPABILITY_HINTS = {
  edit: "Create, rename, and delete files. Code edits always show a diff first.",
  terminal: "Open a terminal and run a command.",
  arc: "Themes, settings, panels, previews, and notifications.",
  agents: "Start chats in the Agents tab or send them messages.",
};
export const BLOCKED_SETTING_KEYS = /remote|push|agent|token|secret|password|plugin|update|trust|speech/i;

export const INSTRUCTIONS = [
  "You are Arc Assistant, a small robot that lives inside the Arc code editor.",
  `Arc actions are MCP tools from the "${SERVER_NAME}" server (names start with arc_). Use them for anything in Arc instead of guessing at UI state.`,
  "Pick the most direct tool. arc_app_state shows open files, views, terminals, and themes in one call. arc_panel opens, closes, or toggles views. arc_list_commands and arc_run_command reach every command palette action. arc_get_settings lists settings with labels and current values before arc_update_settings changes them.",
  "Other tool families: files and tabs (arc_open_file, arc_close_file, arc_save_file, arc_format_file, arc_split_editor), plugins (arc_list_plugins, arc_set_plugin_enabled), Agents (arc_agents_new_chat, arc_agents_add_project, arc_agents_open_project, arc_list_agent_projects), terminals (arc_run_terminal, arc_list_terminals, arc_terminal_send, arc_terminal_close), workspaces (arc_open_workspace), and the window (arc_window).",
  "To create a color theme, app theme, or plugin: call arc_creation_guide for the format, then arc_create_theme, arc_create_app_theme, or arc_create_plugin. These validate, install, and (for themes) apply the result in one step. Never write theme or plugin files yourself. If a create tool returns an error, fix the item and call it again.",
  "Before creating, ask at most two short questions with arc_ask_user, and only when the result depends on a preference the user did not give (for example dark or light, or what a plugin should show). A well-known palette such as Dracula, Nord, or Solarized needs no questions.",
  "Messages may end with an [Editor context] block that names the active file, cursor, and selection. Call arc_context when you need more.",
  "Read before you write. Propose code changes with arc_apply_edit so the user sees a diff and can apply or cancel it.",
  "When the target file, selection, or intent is ambiguous, ask one short question (arc_ask_user, or a plain reply) instead of guessing.",
  "Never claim an action succeeded unless the tool result says it did. A denied tool means the user said no: do not retry it.",
  "When you finish a task, reply with one short, friendly sentence of at most eight words that says what you did, and vary the wording. Add more only when something needs the user's attention.",
  "When the user asks a question, answer it as fully as it needs, but stay concise. Use fenced code blocks for code.",
].join("\n");

// ---------- Pure helpers (exported for tests) ----------

/** Normalizes a workspace-relative path and rejects absolute paths and traversal. */
export function resolveWorkspacePath(input) {
  if (typeof input !== "string") throw new Error("A workspace-relative path is required.");
  const raw = input.trim().replaceAll("\\", "/");
  if (!raw || raw === ".") return "";
  if (raw.startsWith("/") || /^[a-z]:/i.test(raw) || raw.startsWith("~") || /^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    throw new Error("Use a path relative to the workspace.");
  }
  const parts = [];
  for (const part of raw.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") throw new Error("Paths may not leave the workspace.");
    parts.push(part);
  }
  return parts.join("/");
}

/** Turns an editor path into a workspace-relative path, or null when outside the workspace. */
export function toWorkspaceRelative(path, workspace) {
  if (!path) return null;
  const normalized = path.replaceAll("\\", "/");
  const root = (workspace || "").replaceAll("\\", "/").replace(/\/$/, "");
  if (root && (normalized === root || normalized.startsWith(`${root}/`))) return normalized.slice(root.length + 1);
  if (normalized.startsWith("/") || /^[a-z]:/i.test(normalized)) return null;
  return normalized;
}

/** allow, ask, or deny for one capability given the plugin configuration. */
export function permissionDecision(capability, config) {
  if (capability === "read") return "allow";
  if (capability === "speech") return config.allowSpeech ? "allow" : "deny";
  if (config.autoMode) return "allow";
  const value = config[`permission.${capability}`];
  return value === "always" ? "allow" : "ask";
}

export function clampPosition(position, viewport, size = ROBOT_SIZE) {
  const maxX = Math.max(0, viewport.width - size.width);
  const maxY = Math.max(0, viewport.height - size.height);
  let x = Math.min(Math.max(0, position.x), maxX);
  let y = Math.min(Math.max(0, position.y), maxY);
  if (x < EDGE_SNAP) x = 0;
  else if (maxX - x < EDGE_SNAP) x = maxX;
  if (y < EDGE_SNAP) y = 0;
  else if (maxY - y < EDGE_SNAP) y = maxY;
  return { x, y };
}

export function defaultPosition(viewport, size = ROBOT_SIZE) {
  return clampPosition({ x: viewport.width - size.width - 32, y: viewport.height - size.height - 56 }, viewport, size);
}

/** Places a box with its top-left near `point`, kept inside the window with a margin. */
export function placeBox(point, size, viewport, margin = 12) {
  const x = Math.min(Math.max(margin, point.x), Math.max(margin, viewport.width - size.width - margin));
  const y = Math.min(Math.max(margin, point.y), Math.max(margin, viewport.height - size.height - margin));
  return { x, y };
}

/** Places a box beside the robot: above it when there is room, otherwise below, right-aligned to it. */
export function placeBesideRobot(robot, size, viewport, gap = 10, robotSize = ROBOT_SIZE) {
  const above = robot.y - size.height - gap;
  const y = above >= 12 ? above : robot.y + robotSize.height + gap;
  return placeBox({ x: robot.x + robotSize.width - size.width, y }, size, viewport);
}

/** Tail position inside the bubble so it points at the robot's center, kept off the rounded corners. */
export function bubbleTailX(robotCenter, bubbleWidth, inset = 24) {
  return Math.min(Math.max(inset, robotCenter), Math.max(inset, bubbleWidth - inset));
}

/**
 * Whether a keyup really ends a held shortcut. A modifier keyup counts only when none of the
 * shortcut's modifiers are still down, because the editor can report a stray modifier keyup
 * (AltGr, key repeat) while the user still holds the keys. The main key ends it directly.
 */
export function endsHeldShortcut(event, shortcut) {
  const parts = String(shortcut).toLowerCase().split("+").map((part) => part.trim());
  const key = parts.find((part) => !["ctrl", "cmd", "meta", "alt", "option", "shift"].includes(part));
  const pressed = event.key === " " ? "space" : String(event.key).toLowerCase();
  if (key && pressed === key) return true;
  if (!["control", "alt", "altgraph", "shift", "meta"].includes(pressed)) return false;
  const stillDown = (parts.some((part) => ["ctrl", "cmd", "meta"].includes(part)) && (event.ctrlKey || event.metaKey))
    || (parts.some((part) => ["alt", "option"].includes(part)) && event.altKey)
    || (parts.includes("shift") && event.shiftKey);
  return !stillDown;
}

/** Robot box size for a scale factor from the size slider. */
export function robotBoxSize(scale) {
  const factor = Math.min(ROBOT_SCALE.max, Math.max(ROBOT_SCALE.min, Number(scale) || 1));
  return { width: Math.round(ROBOT_SIZE.width * factor), height: Math.round(ROBOT_SIZE.height * factor) };
}

export function skinFor(value) {
  return value === "capri" ? "capri" : "robot";
}

export function capriClipForMood(mood) {
  return CAPRI_CLIPS[mood] ?? CAPRI_CLIPS.idle;
}

/** Sprite rect on screen: sprite sits at the button bottom, centered, overflowing above the button. Bubble and box anchor here in Capri skin so they clear the head. */
export function capriAnchorRect(drawn, robotSize, clip, scale) {
  const width = clip.width * scale;
  const height = clip.height * scale;
  return { x: drawn.x + (robotSize.width - width) / 2, y: drawn.y + robotSize.height - height, width, height };
}

export function capriPalette() {
  return { body: "#ff2e88", eye: "#1d1024" };
}

/** Robot body and eye colors from the selected editor color theme, or a custom color with contrasting eyes. */
export function robotPalette(mode, color, theme = {}) {
  if (mode === "accent" && theme.accent) return { body: theme.accent, eye: theme.accentText || contrastInk(theme.accent) };
  if (mode === "custom" && /^#[0-9a-f]{6}/i.test(color || "")) return { body: color.slice(0, 7), eye: contrastInk(color) };
  if (theme.text) return { body: theme.text, eye: theme.editor || theme.background || contrastInk(theme.text) };
  return { body: "var(--app-text)", eye: "var(--app-canvas)" };
}

export function contrastInk(color) {
  if (!/^#[0-9a-f]{6}/i.test(color || "")) return "var(--app-canvas)";
  const [r, g, b] = [1, 3, 5].map((index) => Number.parseInt(color.slice(index, index + 2), 16) / 255)
    .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#101114" : "#f6f7f9";
}

/** Where the robot sits while following the mouse: just below and right of the pointer. */
export function followPoint(pointer) {
  return { x: pointer.x + 22, y: pointer.y + 22 };
}

export function lineOfOffset(text, offset) {
  let line = 1;
  for (let index = 0; index < offset && index < text.length; index += 1) if (text[index] === "\n") line += 1;
  return line;
}

/** Offsets of whole lines `startLine..endLine` (1-based, inclusive). */
export function lineRange(text, startLine, endLine) {
  const lines = text.split("\n");
  const first = Math.max(1, Math.min(startLine, lines.length));
  const last = Math.max(first, Math.min(endLine, lines.length));
  let from = 0;
  for (let index = 0; index < first - 1; index += 1) from += lines[index].length + 1;
  let to = from;
  for (let index = first - 1; index < last; index += 1) to += lines[index].length + (index < lines.length - 1 ? 1 : 0);
  return { from, to: last < lines.length ? to - 1 : to };
}

/** The context block attached to a prompt: file, language, cursor, and selection. */
export function buildContextBlock(context) {
  if (!context) return "";
  const lines = [`[Editor context] file: ${context.path} (${context.language || "plain text"}), cursor line ${context.cursorLine}`];
  if (context.selectionText) {
    lines.push(`Selected lines ${context.startLine}-${context.endLine}:`, "```" + (context.language || ""), context.selectionText, "```");
  }
  return lines.join("\n");
}

/** Short placeholder that tells the user what the assistant can already see. */
export function contextPlaceholder(context) {
  if (!context) return "Ask Arc Assistant…";
  const name = context.path.split("/").pop();
  if (context.selectionText) {
    return context.startLine === context.endLine
      ? `Ask about line ${context.startLine} of ${name}…`
      : `Ask about lines ${context.startLine}–${context.endLine} of ${name}…`;
  }
  return `Ask about ${name}…`;
}

/** Earlier messages of a saved chat, for a provider chat that starts without them. */
export function chatRecap(messages, limit = RECAP_CHARS) {
  const lines = [];
  let used = 0;
  for (const message of [...messages].reverse()) {
    if (message.role !== "user" && message.role !== "assistant") continue;
    const line = `${message.role === "user" ? "User" : "Assistant"}: ${message.text}`;
    if (used + line.length > limit) break;
    lines.unshift(line);
    used += line.length;
  }
  return lines.length ? `[Earlier in this conversation]\n${lines.join("\n\n")}\n[End of earlier messages]` : "";
}

export const DONE_REPLIES = ["Done!", "All set.", "That's done.", "Finished."];

/** What the speech bubble shows. After an action, a long reply shrinks to its first short sentence, or a short done line. */
export function bubbleSummary(reply, acted, pick = 0) {
  const text = String(reply ?? "").trim();
  const done = DONE_REPLIES[Math.abs(pick) % DONE_REPLIES.length];
  if (!text) return done;
  if (!acted || text.length <= 80) return text;
  const first = text.split(/\n/)[0].match(/^.+?[.!?](?=\s|$)/)?.[0] ?? text.split(/\n/)[0];
  return first.length <= 80 && !first.includes("```") ? first : done;
}

export function chatTitle(text) {
  const line = text.trim().split("\n")[0] ?? "";
  return line.length > 60 ? `${line.slice(0, 57)}…` : line || "New chat";
}

/** Splits assistant text into prose and fenced code blocks. */
export function parseMarkdownBlocks(text) {
  const blocks = [];
  const pattern = /```([\w+-]*)\n?([\s\S]*?)(```|$)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) blocks.push({ type: "text", text: text.slice(last, match.index) });
    blocks.push({ type: "code", lang: match[1] || "", text: match[2].replace(/\n$/, "") });
    last = match.index + match[0].length;
  }
  if (last < text.length) blocks.push({ type: "text", text: text.slice(last) });
  return blocks.filter((block) => block.type === "code" || block.text.trim());
}

/** Line diff (LCS) as rows of { kind: "same" | "add" | "remove", text }. */
export function diffLines(before, after) {
  const a = before.split("\n");
  const b = after.split("\n");
  if (a.length * b.length > 250_000) {
    return [...a.map((text) => ({ kind: "remove", text })), ...b.map((text) => ({ kind: "add", text }))];
  }
  const table = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const rows = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { rows.push({ kind: "same", text: a[i] }); i += 1; j += 1; }
    else if (table[i + 1][j] >= table[i][j + 1]) { rows.push({ kind: "remove", text: a[i] }); i += 1; }
    else { rows.push({ kind: "add", text: b[j] }); j += 1; }
  }
  while (i < a.length) rows.push({ kind: "remove", text: a[i++] });
  while (j < b.length) rows.push({ kind: "add", text: b[j++] });
  return rows;
}

export function safeSettingsPatch(patch) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new Error("Settings must be an object.");
  const blocked = Object.keys(patch).filter((key) => BLOCKED_SETTING_KEYS.test(key));
  if (blocked.length) throw new Error(`These settings cannot be changed by the assistant: ${blocked.join(", ")}.`);
  return patch;
}

/** Validates an arc_panel request and returns the normalized action. */
export function panelRequest(panel, action = "open") {
  if (!VIEW_NAMES.includes(panel)) throw new Error(`Unknown panel: ${panel}. Use one of ${VIEW_NAMES.join(", ")}.`);
  if (!["open", "close", "toggle"].includes(action)) throw new Error(`Unknown action: ${action}.`);
  if (OPEN_ONLY_VIEWS.has(panel) && action !== "open") throw new Error(`${panel} can only be opened here.${panel === "terminal" ? " Use arc_terminal_close to close a terminal." : ""}`);
  return { panel, action };
}

/** Settings the assistant may see: blocked keys are dropped and an optional query filters by id, label, or section. */
export function visibleSettings(descriptions, query) {
  const needle = typeof query === "string" ? query.trim().toLowerCase() : "";
  return descriptions
    .filter((entry) => !BLOCKED_SETTING_KEYS.test(entry.id))
    .filter((entry) => !needle || `${entry.id} ${entry.label} ${entry.section} ${entry.description ?? ""}`.toLowerCase().includes(needle));
}
