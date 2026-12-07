const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const js = ts.transpileModule(fs.readFileSync(path.join(__dirname, "../src/lib/dates.ts"), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(js, { module: mod, exports: mod.exports, Date, Intl, Number, String });
const d = mod.exports;
const now = new Date(2026, 11, 7);

test("parseDateInput accepts ISO, slashes, month names and relative words", () => {
  const p = (text, dayFirst = true) => d.parseDateInput(text, { now, dayFirst });
  assert.equal(p("2026-12-07"), "2026-12-07");
  assert.equal(p(" 2026/1/5 "), "2026-01-05");
  assert.equal(p("7/12/2026"), "2026-12-07");
  assert.equal(p("12/7/2026", false), "2026-12-07");
  assert.equal(p("25/12"), "2026-12-25");
  assert.equal(p("12/25/2026"), "2026-12-25"); // impossible month flips the order
  assert.equal(p("7 Dec 2026"), "2026-12-07");
  assert.equal(p("December 7th, 2026"), "2026-12-07");
  assert.equal(p("jan 3"), "2026-01-03");
  assert.equal(p("today"), "2026-12-07");
  assert.equal(p("Tomorrow"), "2026-12-08");
  assert.equal(p("+30"), "2027-01-06");
  assert.equal(p("-2"), "2026-12-05");
});

test("parseDateInput rejects impossible or empty dates", () => {
  for (const bad of ["", "2026-02-30", "31/31/2026", "soon", "13 Foo 2026"]) assert.equal(d.parseDateInput(bad, { now }), null, bad);
});

test("formatters are consistent and tolerate bad input", () => {
  assert.equal(d.formatTime("13:45:00"), "13:45");
  assert.equal(d.formatTime(""), "—");
  assert.equal(d.formatDate("2026-12-07"), "7 Dec 2026");
  assert.equal(d.formatDate("2026-12-07", { short: true }), "7 Dec");
  assert.equal(d.relativeTime("2026-12-07T10:00:00Z", Date.parse("2026-12-07T13:00:00Z")), "3h ago");
  assert.equal(d.relativeTime("not a date"), "—");
});
