export async function activate(api) {
  if (api.platform !== "linux" || !api.mcp?.exposeTool || !api.process?.spawn) {
    throw new Error("Arc IDE MCP needs the Linux plugin process and MCP APIs.");
  }
  const disposables = [];
  const tool = (name, description, properties, required, readOnly, handler) => {
    disposables.push(api.mcp.exposeTool({
      name, description,
      inputSchema: { type: "object", properties, required, additionalProperties: false },
      annotations: { readOnlyHint: readOnly, destructiveHint: !readOnly, openWorldHint: false },
    }, async (args = {}) => {
      try { return await handler(args); }
      catch (error) {
        return { isError: true, content: [{ type: "text", text: String(error.message || error) }] };
      }
    }));
  };
  const active = () => {
    const document = api.editor.getActive();
    if (!document) throw new Error("No file is active in Arc.");
    return document;
  };
  tool("get_state", "Read Arc's current workspace and open files (including unsaved status).", {}, [], true, () => {
    const { workspace, activeFile, openFiles } = api.app.getState();
    return { workspace, activeFile, openFiles };
  });
  tool("get_editor", "Read the active editor's live text, selection, path and unsaved status.", {}, [], true, () => {
    const document = active();
    return { ...document, selectedText: document.text.slice(document.selection.from, document.selection.to), context: api.editor.getContext() };
  });
  tool("open_file", "Open a file inside Arc's current workspace at a 1-based line and column.", {
    path: { type: "string", minLength: 1, description: "Workspace-relative path; absolute paths and parent traversal are rejected by Arc." },
    line: { type: "integer", minimum: 1, default: 1 },
    column: { type: "integer", minimum: 1, default: 1 },
  }, ["path"], false, async ({ path, line = 1, column = 1 }) => {
    if (typeof path !== "string" || !path || !Number.isInteger(line) || line < 1 || !Number.isInteger(column) || column < 1) throw new Error("Invalid file location.");
    // Use Arc's workspace-relative file API rather than arbitrary disk access.
    if (!(await api.files.stat(path)).isFile) throw new Error("Not a file.");
    await api.editor.openAt(path, line, column);
    return { opened: path, line, column };
  });
  tool("replace_selection", "Replace the active selection without saving. Requires the path and exact selected text from get_editor; rejects stale selections.", {
    path: { type: "string" }, expectedText: { type: "string" }, text: { type: "string" },
    from: { type: "integer", minimum: 0 }, to: { type: "integer", minimum: 0 },
  }, ["path", "expectedText", "text", "from", "to"], false, ({ path, expectedText, text, from, to }) => {
    const document = active();
    if (typeof expectedText !== "string" || typeof text !== "string" || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to > document.text.length) throw new Error("Invalid replacement.");
    if (document.path !== path || document.selection.from !== from || document.selection.to !== to || document.text.slice(from, to) !== expectedText) throw new Error("The active file or selection changed. Call get_editor again.");
    api.editor.replaceRange({ from, to }, text, path);
    return { path, saved: false };
  });
  tool("save_file", "Save the active file only when its path and full current text match. Requires explicit intent to save.", {
    path: { type: "string" }, expectedText: { type: "string" },
  }, ["path", "expectedText"], false, async ({ path, expectedText }) => {
    const document = active();
    if (document.path !== path || document.text !== expectedText) throw new Error("The active document changed. Call get_editor again.");
    if (!await api.editor.save(path)) throw new Error("Arc could not save the file.");
    return { path, saved: true };
  });

  try {
    let exposure;
    for (let attempt = 0; attempt < 50; attempt++) {
      exposure = api.mcp.getExposure();
      if (exposure?.serverUrl && exposure.authorization) break;
      await new Promise((resolve) => api.timers.setTimeout(resolve, 100));
    }
    if (!exposure?.serverUrl || !exposure.authorization) throw new Error("Arc's MCP listener did not start.");
    const helper = await api.assets.resolvePath("bridge.py");
    const process = await api.process.spawn("/usr/bin/python3", ["-c", installBridge, helper]);
    await new Promise((resolve, reject) => {
      const timer = api.timers.setTimeout(() => {
        void process.stop();
        reject(new Error("Timed out publishing the MCP connection."));
      }, 5000);
      process.onExit(({ code }) => {
        api.timers.clearTimeout(timer);
        if (code === 0) resolve();
        else reject(new Error("Could not publish the private MCP connection."));
      });
      process.onError((error) => { api.timers.clearTimeout(timer); reject(new Error(error)); });
      // Credentials go through stdin, never process arguments or OpenCode config.
      void process.write(JSON.stringify({ url: exposure.serverUrl, authorization: exposure.authorization, source: bridgeSource }))
        .then(() => process.closeStdin()).catch(reject);
    });
    await process.stop();
    api.notify("Arc IDE MCP is ready for local clients.");
  } catch (error) {
    disposables.forEach((dispose) => dispose());
    throw error;
  }
  return () => disposables.forEach((dispose) => dispose());
}

// Arc's folder installer copies only main.js and plugin.json. Bootstrap the
// bundled helper ourselves, with credentials passed exclusively over stdin.
const installBridge = String.raw`import io, json, os, sys, tempfile
from pathlib import Path
payload = json.load(sys.stdin)
source = payload.pop("source")
target = Path(sys.argv[1])
os.chmod(target.parent, 0o700)
fd, name = tempfile.mkstemp(prefix=".bridge-", dir=target.parent)
try:
    with os.fdopen(fd, "w") as output:
        output.write(source)
    os.replace(name, target)
finally:
    if os.path.exists(name):
        os.unlink(name)
scope = {"__file__": str(target), "__name__": "arc_bridge"}
exec(compile(source, str(target), "exec"), scope)
sys.stdin = io.StringIO(json.dumps(payload))
scope["publish"]()
`;

const bridgeSource = String.raw`#!/usr/bin/env python3
"""Dependency-free, newline-delimited stdio proxy for Arc's local MCP listener."""

import json
import os
from pathlib import Path
import stat
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request


DIRECTORY = Path(__file__).resolve().parent
CONNECTION = DIRECTORY / "connection.json"


def validate(connection):
    url = urllib.parse.urlsplit(connection["url"])
    if (url.scheme != "http" or url.hostname != "127.0.0.1" or not url.port
            or url.path != "/mcp" or url.username or url.password or url.query or url.fragment):
        raise ValueError("Arc discovery must point to http://127.0.0.1:PORT/mcp")
    authorization = connection["authorization"]
    if not isinstance(authorization, str) or not authorization.startswith("Bearer ") or "\n" in authorization or "\r" in authorization:
        raise ValueError("Invalid Arc authorization")
    return connection


def publish():
    connection = validate(json.load(sys.stdin))
    os.chmod(DIRECTORY, 0o700)
    fd, name = tempfile.mkstemp(prefix=".connection-", dir=DIRECTORY)
    try:
        with os.fdopen(fd, "w") as output:
            json.dump(connection, output)
        os.replace(name, CONNECTION)
    finally:
        if os.path.exists(name):
            os.unlink(name)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError("Refusing to redirect Arc credentials")


def forward(message):
    # Re-read on every request: Arc changes both its token and port on restart.
    fd = os.open(CONNECTION, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd) as source:
        metadata = os.fstat(source.fileno())
        if metadata.st_uid != os.getuid() or stat.S_IMODE(metadata.st_mode) & 0o077:
            raise ValueError("Arc connection file must be owned by you with mode 600")
        connection = validate(json.load(source))
    request = urllib.request.Request(connection["url"], data=json.dumps(message).encode(), headers={
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        "Authorization": connection["authorization"],
    }, method="POST")
    # Never send the bearer token through a system-configured HTTP proxy.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    try:
        with opener.open(request, timeout=25) as response:
            body = response.read()
    except urllib.error.HTTPError as error:
        error.close()
        raise ValueError("Arc rejected the request") from None
    if "id" not in message:
        return None
    result = json.loads(body)
    if not isinstance(result, dict) or result.get("jsonrpc") != "2.0" or result.get("id") != message["id"]:
        raise ValueError("Invalid response from Arc")
    return result


def serve():
    for line in sys.stdin:
        message = None
        try:
            message = json.loads(line)
            if not isinstance(message, dict) or message.get("jsonrpc") != "2.0" or not isinstance(message.get("method"), str):
                raise ValueError("Invalid JSON-RPC request")
            response = forward(message)
        except Exception:
            # Do not print exceptions: urllib errors could expose connection data.
            if isinstance(message, dict) and "id" not in message:
                continue
            response = {"jsonrpc": "2.0", "id": message.get("id") if isinstance(message, dict) else None,
                        "error": {"code": -32603, "message": "Arc is unavailable. Open Arc with the Arc IDE MCP plugin enabled."}}
        if response is not None:
            print(json.dumps(response, separators=(",", ":")), flush=True)


if __name__ == "__main__":
    if sys.argv[1:] == ["--publish"]:
        publish()
    elif not sys.argv[1:]:
        serve()
    else:
        sys.exit("Usage: bridge.py [--publish]")
`;
