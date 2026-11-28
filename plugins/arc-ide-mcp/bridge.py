#!/usr/bin/env python3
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
