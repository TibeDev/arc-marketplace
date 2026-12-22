export const DEFAULT_RELAY_URL = "http://127.0.0.1:8787";
export const MAX_DISCORD_MESSAGE = 2000;
export const MAX_LINKED_MESSAGES = 200;

export const SECRET_TOKEN = "relayToken";
export const SECRET_BOT_TOKEN = "discordBotToken";
export const STORAGE_LINKS = "messageLinks";
export const STORAGE_GUILD = "syncGuildId";
export const DEV_PORTAL_URL = "https://discord.com/developers/applications";
export const NODE_DOWNLOAD_URL = "https://nodejs.org/en/download";
export const TERMINAL_RUN_STATUSES = new Set(["completed", "failed", "stopped"]);
export const RELAY_LOG_LIMIT = 14;

export function chunkText(text, limit = MAX_DISCORD_MESSAGE) {
  let rest = String(text ?? "").replaceAll("\r\n", "\n").trim();
  const chunks = [];
  while (rest.length > limit) {
    let cut = rest.lastIndexOf("\n", limit);
    if (cut <= 0) cut = rest.lastIndexOf(" ", limit);
    if (cut <= 0) cut = limit;
    const head = rest.slice(0, cut).trimEnd();
    if (head) chunks.push(head);
    rest = rest.slice(cut).trimStart();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export function rememberMessageLink(links, messageId, threadId, limit = MAX_LINKED_MESSAGES) {
  const list = Array.isArray(links) ? links.filter((entry) => Array.isArray(entry) && entry.length === 2) : [];
  if (!messageId || !threadId) return list.slice(-limit);
  const next = list.filter(([id]) => id !== messageId);
  next.push([messageId, threadId]);
  return next.slice(-limit);
}

export function deriveChatTitle(text) {
  const line = String(text ?? "").split("\n").map((part) => part.trim()).find(Boolean) ?? "";
  const clean = line.replaceAll(/\s+/g, " ").trim();
  if (!clean) return "Discord chat";
  if (clean.length <= 60) return clean;
  return `${clean.slice(0, 57).trimEnd()}...`;
}

export function chatTitleFromChannelName(name) {
  const value = String(name ?? "").replaceAll(/[-_]+/g, " ").replaceAll(/\s+/g, " ").trim();
  if (!value) return "Discord chat";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function buildStatusText({ paired, connected, chatTitle, linkedCount, runningCount, relayUrl, user }) {
  const state = paired && connected ? "connected" : paired ? "offline" : "not paired";
  const lines = [
    `Discord: ${state}${user?.username ? ` as ${user.username}` : ""}`,
    `Chat: ${chatTitle || "none"}`,
    `Linked chats: ${linkedCount}${runningCount ? `, ${runningCount} running` : ""}`,
  ];
  if (!paired) lines.push(`Relay: ${relayUrl}`);
  return lines.join("\n");
}

export function normalizeRelayUrl(raw) {
  let value = String(raw ?? "").trim();
  if (!value) return DEFAULT_RELAY_URL;
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`;
  return value.replace(/\/+$/, "");
}

export function errorMessage(error) {
  if (error instanceof Error && error.message) return error.message;
  return String(error ?? "Unknown error");
}

export function formatExpiry(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "soon";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function isLocalRelay(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]", "::1"].includes(parsed.hostname);
  } catch {
    return false;
  }
}

export function localRelayConfig(rawUrl) {
  try {
    const parsed = new URL(normalizeRelayUrl(rawUrl));
    if (parsed.protocol !== "http:") return null;
    if (!["localhost", "127.0.0.1", "[::1]", "::1"].includes(parsed.hostname)) return null;
    const host = parsed.hostname === "[::1]" || parsed.hostname === "::1" ? "::1" : "127.0.0.1";
    return { host, port: Number(parsed.port || 80), url: parsed.origin };
  } catch {
    return null;
  }
}

export function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function relayStateRow(text, tone = "") {
  const row = element("div", `discord-state${tone ? ` discord-state--${tone}` : ""}`);
  row.append(element("span", "discord-state-dot"));
  row.append(element("span", "discord-state-text", text));
  return row;
}

export function button(label, action, modifiers = "action-button--secondary action-button--sm", extra = {}) {
  const element = document.createElement("button");
  element.type = "button";
  element.className = `action-button ${modifiers}`;
  element.dataset.action = action;
  element.textContent = label;
  for (const [key, value] of Object.entries(extra)) {
    if (key === "threadId") element.dataset.threadId = value;
    else if (key === "title") element.title = value;
    else if (key === "disabled") element.disabled = Boolean(value);
  }
  return element;
}

export function responseIds(data) {
  if (Array.isArray(data?.messageIds)) return data.messageIds.filter((id) => typeof id === "string");
  if (typeof data?.messageId === "string") return [data.messageId];
  return [];
}
