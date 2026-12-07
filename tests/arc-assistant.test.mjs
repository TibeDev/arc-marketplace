import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as assistant from "../plugins/arc-assistant/main.js";

function expect(actual) {
  const matchers = (negate) => ({
    toBe: (expected) => (negate ? assert.notStrictEqual : assert.strictEqual)(actual, expected),
    toEqual: (expected) => (negate ? assert.notDeepStrictEqual : assert.deepStrictEqual)(actual, expected),
    toBeNull: () => (negate ? assert.notStrictEqual : assert.strictEqual)(actual, null),
    toContain: (expected) => assert.equal(actual.includes(expected), !negate, `${JSON.stringify(actual)} ${negate ? "contains" : "lacks"} ${JSON.stringify(expected)}`),
    toThrow: (message) => assert.throws(actual, message === undefined ? undefined : (error) => String(error?.message ?? error).includes(message)),
  });
  return { ...matchers(false), not: matchers(true) };
}

describe("arc assistant path validation", () => {
  it("accepts workspace-relative paths", () => {
    expect(assistant.resolveWorkspacePath("src/./main.ts")).toBe("src/main.ts");
    expect(assistant.resolveWorkspacePath("src\\lib\\a.ts")).toBe("src/lib/a.ts");
    expect(assistant.resolveWorkspacePath("")).toBe("");
  });

  it("rejects absolute paths and traversal", () => {
    for (const path of ["/etc/passwd", "C:\\Windows", "~/.ssh", "../secret", "src/../../x", "file:///etc"]) {
      expect(() => assistant.resolveWorkspacePath(path)).toThrow();
    }
    expect(() => assistant.resolveWorkspacePath(42)).toThrow();
  });

  it("maps editor paths into the workspace", () => {
    expect(assistant.toWorkspaceRelative("/home/me/app/src/a.ts", "/home/me/app")).toBe("src/a.ts");
    expect(assistant.toWorkspaceRelative("/elsewhere/a.ts", "/home/me/app")).toBeNull();
    expect(assistant.toWorkspaceRelative("src/a.ts", "/home/me/app")).toBe("src/a.ts");
  });
});

describe("arc assistant permissions", () => {
  it("allows reads, asks by default, and honours always and speech", () => {
    expect(assistant.permissionDecision("read", {})).toBe("allow");
    expect(assistant.permissionDecision("edit", {})).toBe("ask");
    expect(assistant.permissionDecision("terminal", { "permission.terminal": "always" })).toBe("allow");
    expect(assistant.permissionDecision("speech", {})).toBe("deny");
    expect(assistant.permissionDecision("speech", { allowSpeech: true })).toBe("allow");
    expect(assistant.permissionDecision("edit", { autoMode: true })).toBe("allow");
    expect(assistant.permissionDecision("speech", { autoMode: true })).toBe("deny");
  });

  it("refuses sensitive settings", () => {
    expect(() => assistant.safeSettingsPatch({ remoteEnabled: true })).toThrow("cannot be changed");
    expect(() => assistant.safeSettingsPatch({ agentEnabledProviderIds: [] })).toThrow();
    expect(assistant.safeSettingsPatch({ fontSize: 14 })).toEqual({ fontSize: 14 });
    expect(() => assistant.safeSettingsPatch([])).toThrow();
  });
});

describe("arc assistant editor helpers", () => {
  it("clamps and snaps the robot to the window", () => {
    expect(assistant.clampPosition({ x: -40, y: 5000 }, { width: 800, height: 600 })).toEqual({ x: 0, y: 548 });
    expect(assistant.clampPosition({ x: 300, y: 10 }, { width: 800, height: 600 })).toEqual({ x: 300, y: 0 });
  });

  it("finds line ranges", () => {
    const text = "one\ntwo\nthree";
    expect(text.slice(...Object.values(assistant.lineRange(text, 2, 2)))).toBe("two");
    expect(text.slice(...Object.values(assistant.lineRange(text, 2, 3)))).toBe("two\nthree");
    expect(text.slice(...Object.values(assistant.lineRange(text, 1, 1)))).toBe("one");
  });

  it("attaches selection context", () => {
    const block = assistant.buildContextBlock({ path: "src/a.ts", language: "typescript", cursorLine: 3, selectionText: "let a = 1;", startLine: 3, endLine: 3 });
    expect(block).toContain("src/a.ts");
    expect(block).toContain("```typescript\nlet a = 1;\n```");
    expect(assistant.buildContextBlock(null)).toBe("");
  });

  it("splits markdown code blocks", () => {
    expect(assistant.parseMarkdownBlocks("Hi\n```js\nx()\n```\nBye")).toEqual([
      { type: "text", text: "Hi\n" },
      { type: "code", lang: "js", text: "x()" },
      { type: "text", text: "\nBye" },
    ]);
  });

  it("diffs lines", () => {
    expect(assistant.diffLines("a\nb\nc", "a\nB\nc")).toEqual([
      { kind: "same", text: "a" },
      { kind: "remove", text: "b" },
      { kind: "add", text: "B" },
      { kind: "same", text: "c" },
    ]);
  });

  it("describes the detected context in the placeholder", () => {
    expect(assistant.contextPlaceholder(null)).toBe("Ask Arc Assistant…");
    expect(assistant.contextPlaceholder({ path: "src/a.ts", selectionText: "" })).toBe("Ask about a.ts…");
    expect(assistant.contextPlaceholder({ path: "src/a.ts", selectionText: "x", startLine: 3, endLine: 9 })).toBe("Ask about lines 3–9 of a.ts…");
    expect(assistant.contextPlaceholder({ path: "a.ts", selectionText: "x", startLine: 4, endLine: 4 })).toBe("Ask about line 4 of a.ts…");
  });

  it("recaps the latest messages within the limit", () => {
    const recap = assistant.chatRecap([
      { role: "user", text: "old question" },
      { role: "info", text: "skip me" },
      { role: "assistant", text: "recent answer" },
    ], 40);
    expect(recap).toContain("Assistant: recent answer");
    expect(recap).not.toContain("old question");
    expect(recap).not.toContain("skip me");
    expect(assistant.chatRecap([])).toBe("");
    expect(assistant.chatTitle("  Fix the build\nplease")).toBe("Fix the build");
  });

  it("keeps the chat box inside the window", () => {
    const view = { width: 800, height: 600 };
    expect(assistant.placeBox({ x: 790, y: 590 }, { width: 360, height: 200 }, view)).toEqual({ x: 428, y: 388 });
    expect(assistant.placeBesideRobot({ x: 700, y: 500 }, { width: 360, height: 200 }, view)).toEqual({ x: 392, y: 290 });
    expect(assistant.placeBesideRobot({ x: 700, y: 20 }, { width: 360, height: 200 }, view)).toEqual({ x: 392, y: 82 });
  });

  it("colors the robot from the selected color theme or a custom color", () => {
    const theme = { text: "#e0e0e0", editor: "#1e1e1e", accent: "#ff8800", accentText: "#000000" };
    expect(assistant.robotPalette("theme", "#000000", theme)).toEqual({ body: "#e0e0e0", eye: "#1e1e1e" });
    expect(assistant.robotPalette("accent", "", theme)).toEqual({ body: "#ff8800", eye: "#000000" });
    expect(assistant.robotPalette("custom", "#ffee00", theme).eye).toBe("#101114");
    expect(assistant.robotPalette("custom", "#1a1a40", theme).eye).toBe("#f6f7f9");
    expect(assistant.robotPalette("custom", "nope", theme).body).toBe("#e0e0e0");
    expect(assistant.robotPalette("theme", "", {}).body).toBe("var(--app-text)");
  });

  it("ends hold-to-talk only when the shortcut is really let go", () => {
    expect(assistant.endsHeldShortcut({ key: "s", ctrlKey: true, altKey: true }, "ctrl+alt+s")).toBe(true);
    expect(assistant.endsHeldShortcut({ key: "Control", altKey: true }, "ctrl+alt+s")).toBe(false);
    expect(assistant.endsHeldShortcut({ key: "Alt", ctrlKey: true }, "ctrl+alt+s")).toBe(false);
    expect(assistant.endsHeldShortcut({ key: "Alt" }, "ctrl+alt+s")).toBe(true);
    expect(assistant.endsHeldShortcut({ key: "x", ctrlKey: true, altKey: true }, "ctrl+alt+s")).toBe(false);
    expect(assistant.endsHeldShortcut({ key: " " }, "ctrl+space")).toBe(true);
  });

  it("points the bubble tail at the robot", () => {
    expect(assistant.bubbleTailX(150, 300)).toBe(150);
    expect(assistant.bubbleTailX(-40, 300)).toBe(24);
    expect(assistant.bubbleTailX(400, 300)).toBe(276);
  });

  it("scales the robot box within limits", () => {
    expect(assistant.robotBoxSize(1)).toEqual({ width: 52, height: 52 });
    expect(assistant.robotBoxSize(5)).toEqual({ width: 104, height: 104 });
    expect(assistant.robotBoxSize(0.1).width).toBe(31);
  });

  it("tells the model to read first and ask when unsure", () => {
    expect(assistant.INSTRUCTIONS).toContain("Read before you write");
    expect(assistant.INSTRUCTIONS).toContain("ask one short question");
  });
});

describe("arc assistant editor actions", () => {
  it("validates panel requests", () => {
    expect(assistant.panelRequest("explorer")).toEqual({ panel: "explorer", action: "open" });
    expect(assistant.panelRequest("agents", "toggle")).toEqual({ panel: "agents", action: "toggle" });
    expect(() => assistant.panelRequest("nope")).toThrow("Unknown panel");
    expect(() => assistant.panelRequest("explorer", "hide")).toThrow("Unknown action");
    expect(() => assistant.panelRequest("terminal", "close")).toThrow("arc_terminal_close");
  });

  it("hides blocked settings and filters by query", () => {
    const settings = [
      { id: "fontSize", label: "Font size", section: "Editor" },
      { id: "remoteEnabled", label: "Remote", section: "Remote" },
      { id: "agentSpeechToTextEnabled", label: "Speech", section: "Agents" },
      { id: "wordWrap", label: "Word wrap", section: "Editor", description: "Wrap long lines" },
    ];
    expect(assistant.visibleSettings(settings).map((entry) => entry.id)).toEqual(["fontSize", "wordWrap"]);
    expect(assistant.visibleSettings(settings, "wrap").map((entry) => entry.id)).toEqual(["wordWrap"]);
  });

  it("points the model at the direct tools", () => {
    expect(assistant.INSTRUCTIONS).toContain("arc_app_state");
    expect(assistant.INSTRUCTIONS).toContain("arc_run_command");
  });
});

describe("arc assistant creation", () => {
  it("routes create requests to the creation tools and limits questions", () => {
    expect(assistant.INSTRUCTIONS).toContain("arc_creation_guide");
    expect(assistant.INSTRUCTIONS).toContain("arc_create_theme");
    expect(assistant.INSTRUCTIONS).toContain("Never write theme or plugin files yourself");
    expect(assistant.INSTRUCTIONS).toContain("at most two short questions");
  });
});

describe("arc assistant bubble summary", () => {
  it("keeps answers to questions whole", () => {
    const answer = "This function parses the config file. It reads JSON, fills defaults, and throws when a required key is missing.";
    expect(assistant.bubbleSummary(answer, false)).toBe(answer);
  });

  it("keeps a short reply after an action", () => {
    expect(assistant.bubbleSummary("Dracula theme is on.", true)).toBe("Dracula theme is on.");
  });

  it("shrinks a long reply after an action to its first sentence", () => {
    expect(assistant.bubbleSummary("Created the Dracula theme. I picked purple for keywords, pink for control flow, and green for functions so it matches the original palette.", true)).toBe("Created the Dracula theme.");
  });

  it("falls back to a short done line", () => {
    expect(assistant.bubbleSummary("", true, 0)).toBe("Done!");
    expect(assistant.bubbleSummary("x".repeat(200), true, 1)).toBe("All set.");
  });

  it("asks the model for short task replies", () => {
    expect(assistant.INSTRUCTIONS).toContain("at most eight words");
  });
});

