#!/usr/bin/env node
// Runs the real CacheClear.js command on throwaway directories.
// Run: node tests/test_cache_clear.js

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

function load(name) {
  const source = fs.readFileSync(path.join(__dirname, "..", name), "utf8")
    .replace(/^\.pragma library\s*$/m, "");
  const names = [...source.matchAll(/^function\s+([A-Za-z0-9_]+)/gm)].map((m) => m[1]);
  const constants = [...source.matchAll(/^var\s+([A-Z][A-Z0-9_]*)/gm)].map((m) => m[1]);
  return new Function(`${source}\nreturn {${[...names, ...constants].join(",")}};`)();
}

const CacheClear = load("CacheClear.js");

let failures = 0;
let checks = 0;

function eq(label, actual, expected) {
  checks++;
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) {
    failures++;
    console.log(`  FAIL ${label}\n       got      ${JSON.stringify(actual)}` +
                `\n       expected ${JSON.stringify(expected)}`);
  }
}

function section(title, body) {
  console.log(title);
  const before = failures;
  body();
  console.log(before === failures ? "  ok" : "  ^^ failures above");
}

const CACHE = ".config/omarchy/quickdex/cache";

function fill(dir) {
  for (const sub of ["pokemon", "evolution"]) {
    fs.mkdirSync(path.join(dir, sub), { recursive: true });
    fs.writeFileSync(path.join(dir, sub, "1.json"), "{}");
  }
  for (const name of ["index.json", "types.json", "recents.json", "favorites.json"]) {
    fs.writeFileSync(path.join(dir, name), "{}");
  }
}

const ALL = ["evolution", "favorites.json", "index.json", "pokemon", "recents.json", "types.json"];
const KEPT = ["favorites.json", "recents.json"];

function withTemp(body) {
  // Spaces and quotes, because the paths go through a shell as arguments.
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "quick dex '$x\" ")));
  try {
    const home = path.join(base, "home");
    fs.mkdirSync(home);
    body(home, path.join(base, "elsewhere"));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}

function clear(home) {
  const [program, ...args] = CacheClear.command(home, CACHE);
  return spawnSync(program, args, { cwd: "/" }).status;
}

section("a normal cache is cleared, recents and favorites stay", () => withTemp((home) => {
  const cache = path.join(home, CACHE);
  fill(cache);
  eq("exit code", clear(home), 0);
  eq("what is left", fs.readdirSync(cache).sort(), KEPT);
}));

section("a cache that isn't there is fine", () => withTemp((home) => {
  eq("exit code", clear(home), 0);
}));

section("a symlinked home still works", () => withTemp((home, elsewhere) => {
  fill(path.join(home, CACHE));
  fs.symlinkSync(home, elsewhere);
  eq("exit code", clear(elsewhere), 0);
  eq("what is left", fs.readdirSync(path.join(home, CACHE)).sort(), KEPT);
}));

for (const link of [CACHE, ".config/omarchy/quickdex", ".config/omarchy", ".config"]) {
  section(`nothing is removed when ${link} is a symlink`, () => withTemp((home, elsewhere) => {
    const target = path.join(elsewhere, path.relative(link, CACHE));
    fill(target);
    fs.mkdirSync(path.dirname(path.join(home, link)), { recursive: true });
    fs.symlinkSync(elsewhere, path.join(home, link));
    eq("exit code", clear(home), CacheClear.REDIRECTED);
    eq("what is left", fs.readdirSync(target).sort(), ALL);
  }));
}

section("a symlink inside the cache is removed, not followed", () => withTemp((home, elsewhere) => {
  const cache = path.join(home, CACHE);
  fill(cache);
  fill(elsewhere);
  fs.rmSync(path.join(cache, "pokemon"), { recursive: true });
  fs.symlinkSync(elsewhere, path.join(cache, "pokemon"));
  eq("exit code", clear(home), 0);
  eq("what is left in the cache", fs.readdirSync(cache).sort(), KEPT);
  eq("what is left elsewhere", fs.readdirSync(elsewhere).sort(), ALL);
}));

section("errorMessage", () => {
  eq("success", CacheClear.errorMessage(0), "");
  eq("redirected", CacheClear.errorMessage(CacheClear.REDIRECTED).includes("symlink"), true);
  eq("anything else", CacheClear.errorMessage(1) !== "", true);
});

console.log();
if (failures) {
  console.log(`FAILED: ${failures} of ${checks} checks`);
  process.exit(1);
}
console.log(`all ${checks} checks passed`);
