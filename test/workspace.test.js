import assert from "node:assert/strict";
import test from "node:test";
import { collectWorkspaceFacts, verifyWorkspace } from "../src/workspace.js";
import { createTempWorkspace } from "./helpers.js";

test("collectWorkspaceFacts summarizes docs, tests, scripts, and TODO markers", (t) => {
  const { root } = createTempWorkspace(t);
  const facts = collectWorkspaceFacts(root);

  assert.equal(facts.docs.readme, true);
  assert.equal(facts.docs.envExample, true);
  assert.equal(facts.tests.testFiles, 1);
  assert.equal(facts.todos.count, 1);
  assert.equal(facts.todos.items[0].kind, "TODO");
  assert.deepEqual(facts.packageJson.scripts, ["test"]);
  assert.ok(facts.totalFiles >= 5);
});

test("verifyWorkspace returns pass and warn checks", (t) => {
  const { root } = createTempWorkspace(t);
  const verification = verifyWorkspace(root);

  const byId = Object.fromEntries(verification.checks.map((check) => [check.id, check.status]));
  assert.equal(byId["package-json"], "pass");
  assert.equal(byId.readme, "pass");
  assert.equal(byId["env-example"], "pass");
  assert.equal(byId.tests, "pass");
  assert.equal(byId["todo-markers"], "warn");
  assert.equal(byId.scripts, "pass");
  assert.equal(verification.summary.warnings, 1);
  assert.equal(verification.summary.failed, 0);
});

test("collectWorkspaceFacts rejects a missing workspace", () => {
  assert.throws(() => collectWorkspaceFacts("/path/that/does/not/exist"), /ENOENT/);
});
