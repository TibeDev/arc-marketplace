import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildStatusText,
  chatTitleFromChannelName,
  chunkText,
  deriveChatTitle,
  localRelayConfig,
  rememberMessageLink,
} from "../plugins/discord/helpers.js";

describe("Discord plugin helpers", () => {
  it("splits long text into Discord-sized chunks", () => {
    const chunks = chunkText("word ".repeat(900), 2000);
    assert.ok(chunks.length > 1);
    for (const chunk of chunks) {
      assert.ok(chunk.length <= 2000);
      assert.ok(chunk.length > 0);
    }
    assert.match(chunks.join(" ").replaceAll(/\s+/g, " "), /word word/);
  });

  it("keeps short text in one chunk and handles whitespace", () => {
    assert.deepEqual(chunkText("hello"), ["hello"]);
    assert.deepEqual(chunkText("  \r\n  "), []);
  });

  it("hard-cuts a long unbroken token", () => {
    const chunks = chunkText("a".repeat(4500), 2000);
    assert.deepEqual(chunks.map((chunk) => chunk.length), [2000, 2000, 500]);
  });

  it("remembers recent Discord message links with a cap", () => {
    let links = [];
    for (let index = 0; index < 5; index += 1) {
      links = rememberMessageLink(links, `m${index}`, "thread-a", 3);
    }
    assert.deepEqual(links, [
      ["m2", "thread-a"],
      ["m3", "thread-a"],
      ["m4", "thread-a"],
    ]);
    links = rememberMessageLink(links, "m4", "thread-b", 3);
    assert.deepEqual(links.at(-1), ["m4", "thread-b"]);
    assert.equal(links.filter(([id]) => id === "m4").length, 1);
  });

  it("derives a compact chat title from the first line", () => {
    assert.equal(deriveChatTitle("  Fix the build\nsecond line"), "Fix the build");
    assert.equal(deriveChatTitle("   "), "Discord chat");
    const long = deriveChatTitle("x".repeat(120));
    assert.ok(long.length <= 60);
    assert.equal(long.endsWith("..."), true);
  });

  it("detects when the panel can manage a local relay", () => {
    assert.deepEqual(localRelayConfig("http://127.0.0.1:8787"), {
      host: "127.0.0.1",
      port: 8787,
      url: "http://127.0.0.1:8787",
    });
    assert.deepEqual(localRelayConfig("localhost:9000"), {
      host: "127.0.0.1",
      port: 9000,
      url: "http://localhost:9000",
    });
    assert.equal(localRelayConfig("https://relay.example.com"), null);
    assert.equal(localRelayConfig("http://192.168.1.5:8787"), null);
  });

  it("converts Discord channel names to chat titles", () => {
    assert.equal(chatTitleFromChannelName("release-checklist"), "Release checklist");
    assert.equal(chatTitleFromChannelName(""), "Discord chat");
  });

  it("formats command status output", () => {
    const status = buildStatusText({
      paired: true,
      connected: true,
      chatTitle: "Release checklist",
      linkedCount: 3,
      runningCount: 1,
      relayUrl: "http://127.0.0.1:8787",
      user: { username: "tib" },
    });
    assert.match(status, /connected as tib/);
    assert.match(status, /Chat: Release checklist/);
    assert.match(status, /Linked chats: 3, 1 running/);
  });
});
