const PLAYER_PREFIX = "org.mpris.MediaPlayer2.";
const MPRIS_PATH = "/org/mpris/MediaPlayer2";
const PROPERTIES_GET_ALL = "org.freedesktop.DBus.Properties.GetAll";
const MPRIS_PLAYER = "org.mpris.MediaPlayer2.Player";
const METHODS = { previous: "Previous", "play-pause": "PlayPause", next: "Next" };
const REFRESH_MS = 2000;

const ICONS = {
  previous: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>`,
  play: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>`,
  next: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg>`,
  note: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 18a3 3 0 1 1-2-2.83V5l11-2v3.5L9 8.5z"/></svg>`,
  music: `<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M6 12.5a1.5 1.5 0 1 1-1-1.41V3l7-1.5v2.5L6 5.3z"/></svg>`,
  minimize: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M5 12h14"/></svg>`,
  expand: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M6 15l6-6 6 6"/></svg>`,
  close: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>`,
};

const STYLES = `
  .arc-mc-float {
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 99999;
    width: 340px;
    border-radius: 10px;
    overflow: hidden;
    background: var(--arc-panel, #1e1e24);
    color: var(--arc-text, #f2f2f4);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
    font-family: system-ui, sans-serif;
    font-size: 13px;
    user-select: none;
  }
  .arc-mc-float[hidden] { display: none; }
  .arc-mc-view { padding: 10px; display: flex; flex-direction: column; gap: 8px; }
  .arc-mc-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .arc-mc-art {
    flex: none;
    width: 72px;
    height: 72px;
    border-radius: 6px;
    overflow: hidden;
    background: rgba(255, 255, 255, 0.06);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .arc-mc-art-img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .arc-mc-art-empty { color: rgba(255, 255, 255, 0.3); }
  .arc-mc-art-empty svg { width: 24px; height: 24px; display: block; }
  .arc-mc-body { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 4px; }
  .arc-mc-text { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .arc-mc-title { font-weight: 600; white-space: nowrap; overflow: hidden; }
  .arc-mc-title-text { display: inline-block; white-space: nowrap; }
  .arc-mc-title-text[data-scroll="true"] { animation: arc-mc-marquee var(--arc-mc-duration, 6s) ease-in-out infinite alternate; }
  .arc-mc-meta { color: rgba(255, 255, 255, 0.55); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .arc-mc-controls { flex: none; display: flex; justify-content: center; gap: 0; }
  .arc-mc-btn {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  .arc-mc-btn svg { width: 18px; height: 18px; display: block; }
  .arc-mc-btn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.1); }
  .arc-mc-btn:disabled { opacity: 0.35; cursor: default; }
  .arc-mc-tools { flex: none; align-self: flex-start; display: flex; align-items: center; gap: 0; }
  .arc-mc-tool {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: rgba(255, 255, 255, 0.6);
    cursor: pointer;
  }
  .arc-mc-tool svg { width: 14px; height: 14px; display: block; }
  .arc-mc-tool:hover { background: rgba(255, 255, 255, 0.12); color: inherit; }
  .arc-mc-float[data-minimized="true"] { width: auto; }
  .arc-mc-float[data-minimized="true"] .arc-mc-view { padding: 6px; }
  .arc-mc-float[data-minimized="true"] .arc-mc-body,
  .arc-mc-float[data-minimized="true"] .arc-mc-players,
  .arc-mc-float[data-minimized="true"] .arc-mc-tools,
  .arc-mc-float[data-minimized="true"] .arc-mc-message { display: none; }
  @keyframes arc-mc-marquee {
    from { transform: translateX(0); }
    to { transform: translateX(var(--arc-mc-shift, 0)); }
  }
  .arc-mc-players { display: flex; flex-direction: column; gap: 2px; max-height: 140px; overflow-y: auto; }
  .arc-mc-players:empty { display: none; }
  .arc-mc-player {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1px;
    width: 100%;
    text-align: left;
    padding: 5px 8px;
    border-radius: 6px;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .arc-mc-player:hover { background: rgba(255, 255, 255, 0.08); }
  .arc-mc-player[data-active="true"] { background: rgba(255, 255, 255, 0.12); }
  .arc-mc-player-name { font-size: 12px; font-weight: 600; }
  .arc-mc-player-track { font-size: 11px; color: rgba(255, 255, 255, 0.5); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
  .arc-mc-message { font-size: 11px; color: rgba(255, 255, 255, 0.55); line-height: 1.4; }
  .arc-mc-panel .arc-mc-view { max-width: 420px; }
  .arc-mc-panel .arc-mc-art { width: 56px; height: 56px; }
`;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function readString(text, key) {
  const keyIndex = text.indexOf(`'${key}':`);
  if (keyIndex === -1) return "";
  let i = text.indexOf("<", keyIndex);
  if (i === -1) return "";
  i += 1;
  while (i < text.length && /\s/.test(text[i])) i += 1;
  const quote = text[i];
  if (quote !== "'" && quote !== '"') return "";
  i += 1;
  let value = "";
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\") {
      value += text[i + 1] ?? "";
      i += 2;
      continue;
    }
    if (ch === quote) break;
    value += ch;
    i += 1;
  }
  return value;
}

function readStringArray(text, key) {
  const keyIndex = text.indexOf(`'${key}':`);
  if (keyIndex === -1) return [];
  const start = text.indexOf("[", keyIndex);
  if (start === -1) return [];
  const values = [];
  let i = start + 1;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "]") break;
    if (ch !== "'" && ch !== '"') {
      i += 1;
      continue;
    }
    const quote = ch;
    let value = "";
    i += 1;
    while (i < text.length) {
      const c = text[i];
      if (c === "\\") {
        value += text[i + 1] ?? "";
        i += 2;
        continue;
      }
      if (c === quote) {
        i += 1;
        break;
      }
      value += c;
      i += 1;
    }
    values.push(value);
  }
  return values;
}

function displayName(busName) {
  const suffix = busName.slice(PLAYER_PREFIX.length);
  const base = suffix.split(".")[0] || suffix;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function parsePlayer(busName, text) {
  const artists = readStringArray(text, "xesam:artist");
  return {
    name: busName,
    display: displayName(busName),
    status: readString(text, "PlaybackStatus") || "Stopped",
    title: readString(text, "xesam:title"),
    artist: artists.filter(Boolean).join(", ") || readString(text, "xesam:artist"),
    album: readString(text, "xesam:album"),
    art: readString(text, "mpris:artUrl"),
  };
}

function artMime(url) {
  const path = url.split("?")[0].toLowerCase();
  if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
  if (path.endsWith(".webp")) return "image/webp";
  if (path.endsWith(".gif")) return "image/gif";
  return "image/png";
}

function iconButton(icon, title) {
  const button = element("button", "arc-mc-btn");
  button.type = "button";
  button.title = title;
  button.innerHTML = ICONS[icon];
  return button;
}

function createView(actions) {
  const root = element("div", "arc-mc-view");
  const row = element("div", "arc-mc-row");
  const artBox = element("div", "arc-mc-art");
  const art = element("img", "arc-mc-art-img");
  art.alt = "";
  art.draggable = false;
  art.style.display = "none";
  const artEmpty = element("span", "arc-mc-art-empty");
  artEmpty.innerHTML = ICONS.note;
  artBox.append(art, artEmpty);

  const textBox = element("div", "arc-mc-text");
  const title = element("div", "arc-mc-title");
  const titleText = element("span", "arc-mc-title-text", "No media playing");
  title.append(titleText);
  const meta = element("div", "arc-mc-meta", "");
  textBox.append(title, meta);

  const controls = element("div", "arc-mc-controls");
  const previous = iconButton("previous", "Previous track");
  const play = iconButton("play", "Play or pause");
  const next = iconButton("next", "Next track");
  previous.addEventListener("click", () => actions.control("previous"));
  play.addEventListener("click", () => actions.control("play-pause"));
  next.addEventListener("click", () => actions.control("next"));
  controls.append(previous, play, next);

  const body = element("div", "arc-mc-body");
  body.append(textBox, controls);
  row.append(artBox, body);

  const players = element("div", "arc-mc-players");
  const message = element("div", "arc-mc-message", "");

  root.append(row, players, message);

  let lastArt = null;
  let lastList = null;
  let lastTitle = null;

  function refreshTitleScroll() {
    const current = titleText.textContent;
    delete titleText.dataset.scroll;
    requestAnimationFrame(() => {
      if (titleText.textContent !== current) return;
      const overflow = titleText.scrollWidth - title.clientWidth;
      if (overflow <= 1) return;
      titleText.style.setProperty("--arc-mc-shift", `-${overflow}px`);
      titleText.style.setProperty("--arc-mc-duration", `${Math.max(4, overflow / 25)}s`);
      titleText.dataset.scroll = "true";
    });
  }

  function update(state) {
    const selected = state.players.find((p) => p.name === state.selected) || state.players[0] || null;
    const hasPlayer = Boolean(selected);

    previous.disabled = !hasPlayer;
    play.disabled = !hasPlayer;
    next.disabled = !hasPlayer;

    if (selected) {
      meta.textContent = [selected.artist, selected.album].filter(Boolean).join(" — ") || selected.status;
      play.innerHTML = selected.status === "Playing" ? ICONS.pause : ICONS.play;
    } else {
      meta.textContent = "";
      play.innerHTML = ICONS.play;
    }
    const nextTitle = selected ? (selected.title || "Unknown track") : "No media playing";
    if (nextTitle !== lastTitle) {
      lastTitle = nextTitle;
      titleText.textContent = nextTitle;
      refreshTitleScroll();
    }

    players.style.display = state.players.length > 1 ? "" : "none";

    if (state.art && state.art !== lastArt) {
      lastArt = state.art;
      art.src = state.art;
      art.style.display = "block";
      artEmpty.style.display = "none";
    } else if (!state.art && lastArt !== null) {
      lastArt = null;
      art.removeAttribute("src");
      art.style.display = "none";
      artEmpty.style.display = "";
    }

    const listKey = state.players
      .map((p) => `${p.name}\u001f${p.status}\u001f${p.title}\u001f${p.display}`)
      .join("\u001e") + `\u001d${state.selected}`;
    if (listKey !== lastList) {
      lastList = listKey;
      players.replaceChildren();
      for (const player of state.players) {
        const item = element("button", "arc-mc-player");
        item.type = "button";
        item.dataset.active = String(player.name === selected?.name);
        const track = [player.title, player.artist].filter(Boolean).join(" — ");
        if (track) {
          item.append(
            element("span", "arc-mc-player-name", player.display),
            element("span", "arc-mc-player-track", track),
          );
        } else {
          item.append(element("span", "arc-mc-player-name", player.display));
        }
        item.addEventListener("click", () => actions.select(player.name));
        players.append(item);
      }
    }

    const text = state.error || (state.players.length ? "" : "No MPRIS media players found. Start playback in Spotify or a browser.");
    message.textContent = text;
    message.style.display = text ? "" : "none";
  }

  art.addEventListener("error", () => {
    art.style.display = "none";
    artEmpty.style.display = "";
  });
  art.addEventListener("load", () => {
    art.style.display = "block";
    artEmpty.style.display = "none";
  });

  return { root, row, update, refreshTitleScroll };
}

export async function activate(api) {
  const state = {
    players: [],
    selected: api.storage.get("selectedPlayer", null),
    art: "",
    error: null,
    unsupported: null,
  };
  const listeners = new Set();
  const artCache = new Map();
  let gdbusPath = "";
  let timer = null;
  let refreshing = false;

  function emit() {
    for (const listener of listeners) {
      try {
        listener(state);
      } catch {
        // Isolate one broken view from the rest.
      }
    }
  }

  async function exec(command, args) {
    const result = await api.process.exec(command, args);
    if (typeof result === "string") return { code: 0, stdout: result, stderr: "" };
    return {
      code: Number(result?.code ?? result?.status ?? 0),
      stdout: result?.stdout ?? "",
      stderr: result?.stderr ?? "",
    };
  }

  function gdbus(...args) {
    return exec(gdbusPath, ["call", "--session", ...args]);
  }

  async function resolveArt(url) {
    if (!url) return "";
    if (/^https?:\/\//i.test(url) || /^data:image\//i.test(url)) return url;
    if (!url.startsWith("file://")) return "";
    if (artCache.has(url)) return artCache.get(url);
    try {
      const path = decodeURIComponent(new URL(url).pathname);
      const result = await exec("base64", ["-w0", path]);
      if (result.code !== 0) return "";
      const data = `data:${artMime(path)};base64,${String(result.stdout).replace(/\s+/g, "")}`;
      artCache.set(url, data);
      return data;
    } catch {
      return "";
    }
  }

  async function refresh() {
    if (refreshing || state.unsupported) return;
    refreshing = true;
    try {
      const listing = await gdbus(
        "--dest", "org.freedesktop.DBus",
        "--object-path", "/org/freedesktop/DBus",
        "--method", "org.freedesktop.DBus.ListNames",
      );
      if (listing.code !== 0) throw new Error(listing.stderr || "D-Bus session unavailable");

      const names = [...String(listing.stdout).matchAll(/'((?:[^'\\]|\\.)*)'/g)]
        .map((match) => match[1].replace(/\\(.)/g, "$1"))
        .filter((name) => name.startsWith(PLAYER_PREFIX));

      const players = (await Promise.all(names.map(async (name) => {
        try {
          const props = await gdbus(
            "--dest", name,
            "--object-path", MPRIS_PATH,
            "--method", PROPERTIES_GET_ALL,
            MPRIS_PLAYER,
          );
          if (props.code !== 0) return null;
          return parsePlayer(name, String(props.stdout));
        } catch {
          return null;
        }
      }))).filter(Boolean);

      const previous = state.selected;
      const selected = players.find((p) => p.name === state.selected) || players[0] || null;
      state.players = players;
      state.selected = selected?.name ?? null;
      state.error = null;
      if (state.selected !== previous) {
        if (state.selected) api.storage.set("selectedPlayer", state.selected);
        else api.storage.remove("selectedPlayer");
      }
      state.art = await resolveArt(selected?.art ?? "");
    } catch (error) {
      state.players = [];
      state.art = "";
      state.error = `Media controls need a running D-Bus session (gdbus). ${String(error?.message || error)}`;
    } finally {
      refreshing = false;
      emit();
    }
  }

  async function control(action) {
    const method = METHODS[action];
    if (!method || !state.selected) return;
    try {
      const result = await gdbus(
        "--dest", state.selected,
        "--object-path", MPRIS_PATH,
        "--method", `${MPRIS_PLAYER}.${method}`,
      );
      if (result.code !== 0) throw new Error(result.stderr || "Player rejected the command");
      await refresh();
    } catch (error) {
      api.ui.notify(`Media control failed: ${String(error?.message || error)}`);
    }
  }

  function select(name) {
    if (!name) return;
    state.selected = name;
    api.storage.set("selectedPlayer", name);
    emit();
    refresh();
  }

  const actions = { control, select };

  try {
    if (!api.process || typeof api.process.exec !== "function") {
      state.unsupported = "This Arc build does not expose api.process.";
    } else if (typeof api.process.which === "function") {
      gdbusPath = (await api.process.which("gdbus")) || "";
    } else {
      gdbusPath = "gdbus";
    }
  } catch {
    gdbusPath = "gdbus";
  }
  if (!state.unsupported && !gdbusPath) {
    state.unsupported = "gdbus was not found. Install glib2 or run Arc on Linux with D-Bus.";
  }
  if (state.unsupported) state.error = state.unsupported;

  const removeStyles = api.ui.addStyles(STYLES);

  const panelView = createView(actions);

  api.ui.registerPanel({
    id: "media-controls-panel",
    title: "Media controls",
    mount(container) {
      container.classList.add("arc-mc-panel");
      container.replaceChildren(panelView.root);
      listeners.add(panelView.update);
      panelView.update(state);
      return () => {
        listeners.delete(panelView.update);
        container.classList.remove("arc-mc-panel");
        container.replaceChildren();
      };
    },
  });

  const floating = element("div", "arc-mc-float");
  const floatView = createView(actions);
  listeners.add(floatView.update);

  const tools = element("div", "arc-mc-tools");
  const minimizeButton = element("button", "arc-mc-tool");
  minimizeButton.type = "button";
  minimizeButton.title = "Minimize";
  const closeButton = element("button", "arc-mc-tool");
  closeButton.type = "button";
  closeButton.title = "Close";
  closeButton.innerHTML = ICONS.close;
  tools.append(minimizeButton, closeButton);
  floatView.row.append(tools);

  floating.append(floatView.root);
  document.body.append(floating);
  floatView.update(state);

  function setVisible(visible) {
    floating.hidden = !visible;
    if (!visible) return;
    clampIntoView();
    floatView.refreshTitleScroll();
  }

  function setMinimized(minimized) {
    if (minimized) floating.dataset.minimized = "true";
    else delete floating.dataset.minimized;
    minimizeButton.innerHTML = minimized ? ICONS.expand : ICONS.minimize;
    minimizeButton.title = minimized ? "Expand" : "Minimize";
    api.storage.set("minimized", minimized);
    clampIntoView();
    if (!minimized) floatView.refreshTitleScroll();
  }

  function clampIntoView() {
    if (floating.hidden || !floating.style.left) return;
    const maxLeft = Math.max(0, window.innerWidth - floating.offsetWidth);
    const maxTop = Math.max(0, window.innerHeight - floating.offsetHeight);
    floating.style.left = `${Math.min(maxLeft, Math.max(0, parseFloat(floating.style.left) || 0))}px`;
    floating.style.top = `${Math.min(maxTop, Math.max(0, parseFloat(floating.style.top) || 0))}px`;
  }

  function applyPosition() {
    const saved = api.storage.get("position", null);
    if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
      floating.style.right = "auto";
      floating.style.bottom = "auto";
      floating.style.left = `${saved.left}px`;
      floating.style.top = `${saved.top}px`;
      clampIntoView();
    }
  }

  let drag = null;
  function onPointerMove(event) {
    if (!drag) return;
    drag.moved = true;
    const maxLeft = Math.max(0, window.innerWidth - floating.offsetWidth);
    const maxTop = Math.max(0, window.innerHeight - floating.offsetHeight);
    const left = Math.min(maxLeft, Math.max(0, drag.left + event.clientX - drag.startX));
    const top = Math.min(maxTop, Math.max(0, drag.top + event.clientY - drag.startY));
    floating.style.left = `${left}px`;
    floating.style.top = `${top}px`;
    floating.style.right = "auto";
    floating.style.bottom = "auto";
  }
  function onPointerUp() {
    if (drag?.moved) {
      api.storage.set("position", {
        left: parseFloat(floating.style.left) || 0,
        top: parseFloat(floating.style.top) || 0,
      });
    } else if (drag && floating.dataset.minimized) {
      setMinimized(false);
    }
    drag = null;
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
  }
  function onPointerDown(event) {
    if (event.button !== 0 || event.target.closest("button")) return;
    const rect = floating.getBoundingClientRect();
    drag = { startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top, moved: false };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  }
  floating.addEventListener("pointerdown", onPointerDown);

  minimizeButton.addEventListener("click", () => {
    setMinimized(!floating.dataset.minimized);
  });
  closeButton.addEventListener("click", () => setVisible(false));

  applyPosition();
  setMinimized(api.storage.get("minimized", false));

  let iconName = "";
  try {
    if (api.icons && typeof api.icons.register === "function") {
      iconName = "media-controls";
      api.icons.register(iconName, ICONS.music);
    }
  } catch {
    iconName = "";
  }

  const toggleAction = api.ui.registerAction({
    id: "toggle-media-controls",
    label: "Media controls",
    title: "Show or hide floating media controls",
    icon: iconName || "puzzle",
    onClick: () => setVisible(floating.hidden),
  });
  const toggleCommand = api.ui.registerCommand({
    id: "toggle-floating-player",
    title: "Media controls: Show or hide floating player",
    run: () => setVisible(floating.hidden),
  });

  if (!state.unsupported) {
    refresh();
    timer = api.timers.setInterval(() => {
      refresh();
    }, REFRESH_MS);
  }

  return () => {
    if (timer !== null) {
      api.timers.clearInterval(timer);
      timer = null;
    }
    listeners.clear();
    artCache.clear();
    if (iconName) {
      try {
        api.icons.unregister(iconName);
      } catch {
        // Icon may already be gone.
      }
    }
    if (typeof toggleAction === "function") toggleAction();
    if (typeof toggleCommand === "function") toggleCommand();
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    floating.remove();
    removeStyles();
  };
}
