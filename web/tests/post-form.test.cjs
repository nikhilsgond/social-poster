const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const js = ts.transpileModule(fs.readFileSync(path.join(__dirname, "../src/lib/postForm.ts"), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(js, { module: mod, exports: mod.exports, require: (name) => require(name), URL });
const f = mod.exports;
const base = { platform: "fb", contentType: "Image", date: "2026-12-07", time: "13:45", title: "", topic: " Excel ", text: "  Caption  ", mediaUrl: "res.cloudinary.com/x.png", status: "scheduled" };

test("normalizeUrl adds https and keeps existing schemes", () => {
  assert.equal(f.normalizeUrl(" example.com/a.jpg "), "https://example.com/a.jpg");
  assert.equal(f.normalizeUrl("http://a.b/c"), "http://a.b/c");
  assert.equal(f.normalizeUrl(""), "");
});

test("schema trims text, normalises URLs and reports inline errors", () => {
  const ok = f.postFormSchema.safeParse(base);
  assert.equal(ok.success, true);
  assert.equal(ok.data.topic, "Excel");
  assert.equal(ok.data.text, "Caption");
  assert.equal(ok.data.mediaUrl, "https://res.cloudinary.com/x.png");
  const bad = f.postFormSchema.safeParse({ ...base, date: "", time: "25:00", contentType: "", mediaUrl: "ftp://x" });
  assert.equal(bad.success, false);
  assert.deepEqual(bad.error.issues.map((issue) => issue.path[0]).sort(), ["contentType", "date", "mediaUrl", "time"]);
});

test("imported Facebook posts edit their caption instead of a hidden content field", () => {
  const post = { id: "1", platform: "fb", contentType: "Image", date: "2026-11-29", time: "13:45:00", caption: "AutoSum", status: "scheduled" };
  const values = f.postToFormValues(post);
  assert.equal(values.text, "AutoSum");
  assert.equal(values.time, "13:45");
  const changes = f.formValuesToChanges(f.postFormSchema.parse({ ...values, text: "AutoSum v2" }), post);
  assert.equal(changes.caption, "AutoSum v2");
  assert.equal(changes.content, undefined);
});
