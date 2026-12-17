import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { scriptedModel } from "@future-agi/omega-core/testing";
import { createAuditModel } from "../src/agents.js";
import { resolveConfig } from "../src/config.js";
import { readJsonLines } from "../src/logging.js";
import { runSoak } from "../src/soak.js";
import { createTempWorkspace, fakeFixOptions } from "./helpers.js";

test("runSoak runs repeated shifts and appends timestamped soak log entries", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  const result = await runSoak({
    config,
    durationMs: 60_000,
    intervalMs: 1_000,
    maxRuns: 2,
    model: createAuditModel({ env: {} }),
    fixOptions: fakeFixOptions(),
    sleep: async () => {}
  });

  assert.equal(result.shifts, 2);
  assert.equal(result.succeeded, 2);
  assert.equal(result.failed, 0);
  assert.equal(result.entries.length, 2);
  assert.match(result.entries[0].runId, /^soak-001-/);
  assert.match(result.entries[1].runId, /^soak-002-/);
  assert.ok(existsSync(result.entries[0].reportPath));
  assert.ok(existsSync(result.entries[1].reportPath));

  const events = readJsonLines(join(workspace.runsDir, "soak.jsonl"));
  assert.equal(events.filter((event) => event.kind === "soak.shift.started").length, 2);
  assert.equal(events.filter((event) => event.kind === "soak.shift.finished").length, 2);
  assert.equal(events.at(-1).kind, "soak.finished");
  for (const event of events) {
    assert.ok(!Number.isNaN(Date.parse(event.timestamp)));
  }
});

test("runSoak records failed shifts without stopping the soak", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  const failingModel = scriptedModel({ id: "failing-model", turns: [new Error("simulated outage")] });
  const result = await runSoak({
    config,
    durationMs: 60_000,
    intervalMs: 1_000,
    maxRuns: 1,
    model: failingModel,
    sleep: async () => {}
  });

  assert.equal(result.shifts, 1);
  assert.equal(result.failed, 1);
  assert.match(result.entries[0].error, /simulated outage/);
});

test("runSoak validates its timing and prefix options", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  await assert.rejects(() => runSoak({ config, durationMs: 0 }), /durationMs/);
  await assert.rejects(() => runSoak({ config, intervalMs: -1 }), /intervalMs/);
  await assert.rejects(() => runSoak({ config, maxRuns: 0 }), /maxRuns/);
  await assert.rejects(() => runSoak({ config, runPrefix: "../bad" }), /Invalid soak run prefix/);
});
