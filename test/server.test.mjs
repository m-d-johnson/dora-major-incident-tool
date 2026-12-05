// Tests for the local development server. The request handler is driven with
// fake request/response objects, so no sockets are opened.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import server from "../server.js";

const { DEFAULT_PORT, contentTypeFor, createRequestHandler, listenWithRetry } = server;

function request(handler, url) {
  return new Promise((resolve) => {
    const res = {
      status: undefined,
      headers: undefined,
      writeHead(status, headers) {
        this.status = status;
        this.headers = headers;
      },
      end(body) {
        resolve({ status: this.status, headers: this.headers, body: String(body) });
      },
    };
    handler({ url }, res);
  });
}

function makeSite(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dora-server-test-"));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

describe("contentTypeFor", () => {
  it("maps known extensions", () => {
    assert.equal(contentTypeFor("script.js"), "text/javascript");
    assert.equal(contentTypeFor("a/b.css"), "text/css");
    assert.equal(contentTypeFor("data.json"), "application/json");
    assert.equal(contentTypeFor("img.png"), "image/png");
    assert.equal(contentTypeFor("img.jpg"), "image/jpg");
  });

  it("defaults to text/html", () => {
    assert.equal(contentTypeFor("index.html"), "text/html");
    assert.equal(contentTypeFor("README"), "text/html");
    assert.equal(contentTypeFor("photo.jpeg"), "text/html");
  });
});

describe("request handler", () => {
  let site;
  let handler;

  before(() => {
    site = makeSite({
      "index.html": "<p>home</p>",
      "script.js": "console.log(1);",
      "sub/page.css": "body{}",
      "404.html": "<h1>custom 404</h1>",
    });
    handler = createRequestHandler(site);
  });

  after(() => fs.rmSync(site, { recursive: true, force: true }));

  it("serves index.html for /", async () => {
    const res = await request(handler, "/");
    assert.equal(res.status, 200);
    assert.deepEqual(res.headers, { "Content-Type": "text/html" });
    assert.equal(res.body, "<p>home</p>");
  });

  it("serves files with their content type", async () => {
    const js = await request(handler, "/script.js");
    assert.equal(js.status, 200);
    assert.deepEqual(js.headers, { "Content-Type": "text/javascript" });
    assert.equal(js.body, "console.log(1);");

    const css = await request(handler, "/sub/page.css");
    assert.equal(css.status, 200);
    assert.deepEqual(css.headers, { "Content-Type": "text/css" });
  });

  it("serves the custom 404 page for missing files", async () => {
    const res = await request(handler, "/missing.html");
    assert.equal(res.status, 404);
    assert.deepEqual(res.headers, { "Content-Type": "text/html" });
    assert.equal(res.body, "<h1>custom 404</h1>");
  });

  it("falls back to a built-in 404 body when 404.html is missing", async () => {
    const bare = makeSite({ "index.html": "x" });
    try {
      const res = await request(createRequestHandler(bare), "/nope");
      assert.equal(res.status, 404);
      assert.equal(res.body, "<h1>404 - Not Found</h1>");
    } finally {
      fs.rmSync(bare, { recursive: true, force: true });
    }
  });

  it("refuses paths outside the served directory", async () => {
    for (const url of ["/../secret.txt", "/sub/../../secret.txt", "/../" + path.basename(site) + "-sibling/x"]) {
      const res = await request(handler, url);
      assert.equal(res.status, 403, url);
      assert.equal(res.body, "Forbidden");
    }
  });

  it("allows .. segments that stay inside the directory", async () => {
    const res = await request(handler, "/sub/../script.js");
    assert.equal(res.status, 200);
    assert.equal(res.body, "console.log(1);");
  });

  it("returns 500 when a path cannot be read for another reason", async () => {
    // Reading a directory fails with EISDIR, not ENOENT
    const res = await request(handler, "/sub");
    assert.equal(res.status, 500);
    assert.equal(res.body, "Internal Server Error");
  });

  it("serves the current directory by default", async () => {
    const cwd = process.cwd();
    process.chdir(site);
    try {
      const res = await request(createRequestHandler(), "/");
      assert.equal(res.body, "<p>home</p>");
    } finally {
      process.chdir(cwd);
    }
  });
});

describe("listenWithRetry", () => {
  function fakeServer() {
    const s = new EventEmitter();
    s.ports = [];
    s.listen = (port) => s.ports.push(port);
    return s;
  }

  function fakeLogger() {
    return { lines: [], errors: [], log(m) { this.lines.push(m); }, error(...a) { this.errors.push(a); } };
  }

  it("defaults to port 8080", () => {
    assert.equal(DEFAULT_PORT, 8080);
    const s = fakeServer();
    listenWithRetry(s, undefined, fakeLogger());
    assert.deepEqual(s.ports, [8080]);
  });

  it("tries the next port each time the current one is busy, without stacking listeners", () => {
    const s = fakeServer();
    const log = fakeLogger();
    listenWithRetry(s, 9000, log);
    s.emit("error", Object.assign(new Error("busy"), { code: "EADDRINUSE" }));
    s.emit("error", Object.assign(new Error("busy"), { code: "EADDRINUSE" }));
    s.emit("listening");
    assert.deepEqual(s.ports, [9000, 9001, 9002]);
    assert.equal(s.listenerCount("error"), 1);
    assert.equal(s.listenerCount("listening"), 1);
    assert.deepEqual(log.lines, [
      "Port 9000 is busy, trying 9001...",
      "Port 9001 is busy, trying 9002...",
      "Server running at http://localhost:9002/",
      "Press Ctrl+C to stop the server",
    ]);
  });

  it("logs other errors without retrying", () => {
    const s = fakeServer();
    const log = fakeLogger();
    listenWithRetry(s, 9000, log);
    const err = Object.assign(new Error("denied"), { code: "EACCES" });
    s.emit("error", err);
    assert.deepEqual(s.ports, [9000]);
    assert.deepEqual(log.errors, [["Server error:", err]]);
  });
});
