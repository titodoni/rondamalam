import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { scriptedModel } from "@future-agi/omega-core/testing";
import { createAuditModel } from "../src/agents.js";
import { resolveConfig } from "../src/config.js";
import { initSchedule, tickSchedule } from "../src/schedule.js";
import { createTempWorkspace, fakeFixOptions, writeSchedule } from "./helpers.js";

const BASE_SCHEDULE = {
  scheduleId: "nightly-sonar-fix",
  cadence: "daily",
  hourUtc: 2,
  lastRunAt: "2026-09-22T02:00:00.000Z"
};

test("tickSchedule skips before the slot and runs once when due", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  writeSchedule(workspace.scheduleFile, BASE_SCHEDULE);

  const early = await tickSchedule({ config, now: "2026-09-23T01:45:00Z", model: createAuditModel({ env: {} }) });
  assert.equal(early.status, "not_due");
  assert.equal(early.dueReason, "not_due");

  const due = await tickSchedule({
    config,
    now: "2026-09-23T02:00:07Z",
    model: createAuditModel({ env: {} }),
    fixOptions: fakeFixOptions()
  });
  assert.equal(due.status, "succeeded");
  assert.equal(due.runId, "nightly-20260923T020000Z");
  assert.equal(due.lastRunAt, "2026-09-23T02:00:00.000Z");
  assert.ok(existsSync(due.reportPath));

  const repeat = await tickSchedule({ config, now: "2026-09-23T02:00:07Z", model: createAuditModel({ env: {} }) });
  assert.equal(repeat.status, "not_due");
  const saved = JSON.parse(readFileSync(workspace.scheduleFile, "utf8"));
  assert.equal(saved.lastRunAt, "2026-09-23T02:00:00.000Z");
  const runDirs = readdirSync(workspace.runsDir).filter((name) => name.startsWith("nightly-"));
  assert.equal(runDirs.length, 1);

  const nextNight = await tickSchedule({
    config,
    now: "2026-09-24T02:00:04Z",
    model: createAuditModel({ env: {} }),
    fixOptions: fakeFixOptions()
  });
  assert.equal(nextNight.status, "succeeded");
  assert.equal(nextNight.runId, "nightly-20260924T020000Z");
});

test("a failed scheduled run does not advance lastRunAt", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  writeSchedule(workspace.scheduleFile, { ...BASE_SCHEDULE, lastRunAt: null });
  const failingModel = scriptedModel({ id: "failing-model", turns: [new Error("simulated provider outage")] });

  const failed = await tickSchedule({ config, now: "2026-09-23T02:00:07Z", model: failingModel });
  assert.equal(failed.status, "failed");
  assert.equal(failed.lastRunAt, null);
  const saved = JSON.parse(readFileSync(workspace.scheduleFile, "utf8"));
  assert.equal(saved.lastRunAt, null);

  const retried = await tickSchedule({
    config,
    now: "2026-09-23T02:00:07Z",
    model: createAuditModel({ env: {} }),
    fixOptions: fakeFixOptions()
  });
  assert.equal(retried.status, "succeeded");
  assert.equal(retried.runId, failed.runId);
  assert.equal(retried.lastRunAt, "2026-09-23T02:00:07.000Z");
});

test("initSchedule creates a schedule once and preserves it afterwards", (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);

  const created = initSchedule({ config, now: new Date("2026-09-23T15:00:00Z") });
  assert.equal(created.created, true);
  assert.equal(created.schedule.lastRunAt, "2026-09-23T02:00:00.000Z");
  assert.ok(existsSync(workspace.scheduleFile));

  const existing = initSchedule({ config, now: new Date("2026-09-24T15:00:00Z") });
  assert.equal(existing.created, false);
  assert.equal(existing.schedule.lastRunAt, "2026-09-23T02:00:00.000Z");
});
