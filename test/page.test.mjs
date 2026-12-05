// Smoke test for the page wiring: loads assessment.js and script.js the way
// index.html does (two classic scripts sharing one global scope) into a VM
// context with a minimal fake DOM, then clicks through assessments.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

class FakeElement {
  constructor(tag, id) {
    this.tagName = tag;
    this.id = id;
    this.children = [];
    this.attributes = {};
    this.style = {};
    this.className = "";
    this.textContent = "";
    this._innerHTML = "";
    this.listeners = {};
    const el = this;
    this.classList = {
      add(c) { el.className = (el.className + " " + c).trim(); },
      remove(c) { el.className = el.className.split(" ").filter((x) => x !== c).join(" "); },
      contains(c) { return el.className.split(" ").includes(c); },
    };
  }
  get innerHTML() { return this._innerHTML; }
  set innerHTML(v) { this._innerHTML = v; this.children = []; }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k]; }
  appendChild(c) { this.children.push(c); return c; }
  removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; }
  addEventListener(type, fn) { this.listeners[type] = fn; }
}

function loadPage({ clipboard } = {}) {
  const elements = {};
  for (const id of ["current-node", "node-content", "options", "history-list", "copy-log", "copy-feedback", "progress-bar", "progress-fill", "progress-label"]) {
    elements[id] = new FakeElement("div", id);
  }
  const body = new FakeElement("body");
  const announcements = [];
  const timers = [];
  const copied = [];
  const context = {
    document: {
      body,
      getElementById: (id) => elements[id],
      createElement: (tag) => new FakeElement(tag),
    },
    navigator: {
      clipboard: clipboard || {
        writeText: (text) => { copied.push(text); return Promise.resolve(); },
      },
    },
    setTimeout: (fn) => { timers.push(fn); },
    console: { error() {} },
    Intl,
    Date,
  };
  context.window = context;
  vm.createContext(context);

  // index.html must load assessment.js before script.js
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  assert.deepEqual(scripts, ["assessment.js", "script.js"]);
  for (const src of scripts) {
    vm.runInContext(fs.readFileSync(path.join(root, src), "utf8"), context, { filename: src });
  }

  const origAppend = body.appendChild.bind(body);
  body.appendChild = (c) => { announcements.push(c.textContent); return origAppend(c); };

  const click = (text) => {
    const button = elements.options.children.find((b) => b.textContent === text);
    assert.ok(button, `no "${text}" button; have ${elements.options.children.map((b) => b.textContent)}`);
    button.onclick();
  };
  const flush = () => { while (timers.length) timers.shift()(); };
  return { elements, body, announcements, copied, click, flush };
}

describe("page", () => {
  it("starts on the critical-services gate with Yes/No buttons", () => {
    const { elements } = loadPage();
    assert.match(elements["node-content"].innerHTML, /^Does the incident affect critical services under Article 6\?/);
    assert.equal(elements["current-node"].className, "node node-gate");
    assert.deepEqual(elements.options.children.map((b) => b.textContent), ["Yes", "No"]);
    assert.equal(elements.options.children[0].getAttribute("aria-label"), "Select: Yes");
    assert.ok(!elements["progress-bar"].classList.contains("visible"));
  });

  it("walks to a major operational incident and copies the log", async () => {
    const page = loadPage();
    const { elements, click, announcements, copied } = page;
    click("Yes");
    click("No");
    // First threshold shows the progress bar
    assert.equal(elements["current-node"].className, "node node-threshold");
    assert.ok(elements["progress-bar"].classList.contains("visible"));
    assert.equal(elements["progress-label"].textContent, "Threshold 1 of 6");
    assert.equal(elements["progress-fill"].style.width, "0%");
    assert.equal(elements["progress-bar"].getAttribute("aria-valuenow"), "1");
    for (const answer of ["Yes", "Yes", "No", "No", "No", "No"]) click(answer);

    assert.equal(elements["current-node"].className, "node node-outcome-major");
    assert.match(elements["node-content"].innerHTML, /Article 8\(1\)\(b\)/);
    assert.ok(!elements["progress-bar"].classList.contains("visible"));
    assert.equal(elements["history-list"].children.length, 8);
    assert.equal(elements["history-list"].getAttribute("aria-label"), "Decision history with 8 entries");
    const first = elements["history-list"].children[0].children.map((s) => [s.className, s.textContent]);
    assert.deepEqual(first.slice(0, 2), [
      ["history-label", "Critical services (Article 6)"],
      ["history-answer-yes", " Yes"],
    ]);
    assert.equal(announcements.at(-1), "This is a MAJOR OPERATIONAL INCIDENT under DORA");
    assert.equal(announcements.length, 9);

    elements["copy-log"].listeners.click();
    await new Promise((r) => setImmediate(r));
    assert.equal(copied.length, 1);
    assert.ok(copied[0].endsWith("OUTCOME: This is a MAJOR OPERATIONAL INCIDENT under DORA."));
    assert.equal(elements["copy-log"].textContent, "Copied!");
    assert.equal(elements["copy-log"].style.backgroundColor, "#FF9800");
    assert.equal(elements["copy-feedback"].textContent, "Copied to clipboard!");
    page.flush();
    assert.equal(elements["copy-log"].textContent, "Copy Log");
    assert.equal(elements["copy-log"].style.backgroundColor, "#4CAF50");
    assert.equal(elements["copy-feedback"].style.display, "none");
    assert.equal(page.body.children.length, 0, "announcements are removed after the timeout");
  });

  it("restarting clears the history", () => {
    const { elements, click, announcements } = loadPage();
    click("No");
    assert.equal(elements["current-node"].className, "node node-outcome-not-major");
    // The screen-reader label carries the outcome text without its HTML tags
    const label = elements["current-node"].getAttribute("aria-label");
    assert.ok(label.startsWith("Current Question: This is NOT a major incident under DORA."), label);
    assert.ok(label.includes("Recurring Incidents (Article 8(2)):"), label);
    assert.ok(!label.includes("<strong>"), label);
    click("Start New Assessment");
    assert.equal(elements["history-list"].children.length, 0);
    assert.equal(elements["history-list"].getAttribute("aria-label"), "No decisions made yet");
    assert.equal(announcements.at(-1), "Starting a new assessment");
    assert.equal(elements["current-node"].className, "node node-gate");
  });

  it("reports a clipboard failure", async () => {
    const page = loadPage({ clipboard: { writeText: () => Promise.reject(new Error("denied")) } });
    page.elements["copy-log"].listeners.click();
    await new Promise((r) => setImmediate(r));
    assert.equal(page.elements["copy-feedback"].textContent, "Failed to copy!");
    page.flush();
    assert.equal(page.elements["copy-feedback"].style.display, "none");
  });
});
