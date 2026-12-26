// Run with: node --test scripts/dev/lib/session.test.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { after, describe, it } from "node:test";
import { isSessionRunning, killSessionProcess, parseArgs, sessionMarker, sessionPaths, sleep } from "./session.mjs";

const idle = (flags) => spawn(process.execPath, [...flags, "-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
const alive = (child) => child.exitCode === null && child.signalCode === null;
const children = [];
const start = async (flags) => {
  const child = idle(flags);
  children.push(child);
  await sleep(300);
  return child;
};

after(() => children.forEach((child) => child.kill()));

describe("parseArgs", () => {
  it("rejects --id and --user without a value", () => {
    assert.throws(() => parseArgs(["--id"]), /--id needs a value/);
    assert.throws(() => parseArgs(["--id", "--no-seed"]), /--id needs a value/);
    assert.throws(() => parseArgs(["--user"]), /--user needs a value/);
  });

  it("reads the given values", () => {
    assert.equal(parseArgs(["--id", "abc", "--no-seed"]).id, "abc");
  });
});

describe("killSessionProcess", () => {
  const lines = [];
  const log = (line) => lines.push(line);

  it("leaves a process alone that does not belong to the session", async () => {
    const stranger = await start([]);
    const other = await start([sessionMarker("t1-other")]);

    killSessionProcess(stranger.pid, "t1", "backend", log);
    killSessionProcess(other.pid, "t1", "backend", log);
    await sleep(300);

    assert.ok(alive(stranger));
    assert.ok(alive(other));
  });

  it("stops the process of the session", async () => {
    const own = await start([sessionMarker("t2")]);
    killSessionProcess(own.pid, "t2", "backend", log);
    await sleep(500);
    assert.ok(!alive(own));
  });
});

describe("isSessionRunning", () => {
  const id = "session-lib-test";
  const { dataDir, sessionFile } = sessionPaths(id);
  after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  it("is true only while a recorded process of the session lives", async () => {
    assert.equal(isSessionRunning(id), false);
    const own = await start([sessionMarker(id)]);
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(sessionFile, JSON.stringify({ backendPid: own.pid, clientPid: null }));

    assert.equal(isSessionRunning(id), true);
    own.kill();
    await sleep(500);
    assert.equal(isSessionRunning(id), false);
  });
});
