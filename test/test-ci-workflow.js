import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const wfPath = path.resolve(process.cwd(), ".github/workflows/ci.yml");
assert.ok(fs.existsSync(wfPath), "Expected .github/workflows/ci.yml to exist");

const content = fs.readFileSync(wfPath, "utf8");
assert.match(content, /contracts\/agentsub_registry/, "CI must test contracts/agentsub_registry");
assert.match(content, /cargo test/, "CI must run cargo test");
assert.match(content, /npm run build/, "CI must run npm run build");
assert.match(content, /npm test/, "CI must run npm test");
assert.match(content, /RUSTFLAGS:\s*"-D warnings"/, "CI must enforce zero-warning Rust builds");
console.log("PASS: test-ci-workflow.js (5 assertions passed, 0 failed)");
