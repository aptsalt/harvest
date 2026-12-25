import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";

// Runs the real CLI against a stand-in for Ollama's HTTP API, so no model is needed.
const root = resolve(fileURLToPath(import.meta.url), "../..");
const requests: { model: string; prompt: string }[] = [];
let cwd = "";

const server = createServer(async (req, res) => {
  res.setHeader("content-type", "application/json");
  if (req.url === "/api/tags") {
    res.end(JSON.stringify({ models: [{ name: "embeddinggemma:latest" }, { name: "qwen2.5-coder:7b" }] }));
    return;
  }
  let body = "";
  for await (const chunk of req) body += chunk;
  requests.push(JSON.parse(body));
  res.end(JSON.stringify({ response: `answer ${requests.length}` }));
});

before(() => new Promise<void>((done) => server.listen(0, "127.0.0.1", done)));
after(() => server.close());

beforeEach(() => {
  requests.length = 0;
  cwd = mkdtempSync(join(tmpdir(), "harvest-cli-"));
  const { port } = server.address() as AddressInfo;
  writeFileSync(
    join(cwd, "harvest.config.yaml"),
    `providers:
  ollama: { host: "http://127.0.0.1:${port}" }
  lmstudio: { host: "http://127.0.0.1:1" }
  claude: { enabled: false }
  chatgpt: { enabled: false }
  gemini: { enabled: false }
`
  );
});

function harvest(...args: string[]): Promise<{ code: number; output: string }> {
  return new Promise((done) => {
    execFile(
      process.execPath,
      ["--import", import.meta.resolve("tsx"), join(root, "src/cli.ts"), ...args],
      { cwd, env: { ...process.env, HOME: cwd, USERPROFILE: cwd } },
      (error, stdout, stderr) => done({ code: error ? Number(error.code) : 0, output: stdout + stderr })
    );
  });
}

const outputDir = () => join(cwd, "harvest-output", readdirSync(join(cwd, "harvest-output"))[0]);

test("init, run and stats work from an empty folder", async () => {
  await harvest("init");
  const run = await harvest("run", "tasks.yaml");

  assert.match(run.output, /5\/5 tasks complete/);
  assert.equal(requests.length, 5);
  assert.ok(requests.every((r) => r.model === "qwen2.5-coder:7b"), "auto keeps the installed tag");
  assert.equal(readFileSync(join(outputDir(), "extract-emails.md"), "utf8"), "answer 2");
  assert.match(readFileSync(join(outputDir(), "report.md"), "utf8"), /Tasks completed \| 5\/5/);
  assert.match((await harvest("stats")).output, /Total tasks completed: {2}5/);
});

test("a dry run sends nothing to a model", async () => {
  await harvest("init");
  const run = await harvest("run", "tasks.yaml", "--dry-run");

  assert.match(run.output, /nothing was sent/);
  assert.equal(requests.length, 0);
});

test("a missing file fails its own task and the batch continues", async () => {
  writeFileSync(
    join(cwd, "tasks.yaml"),
    `tasks:
  - { name: a, prompt: "Summarize {{file:nope.txt}}" }
  - { name: b, prompt: Summarize, context: docs/nope.md }
  - { name: c, prompt: Summarize, model: claude }
  - { name: d, prompt: Summarize, context: some inline text }
`
  );
  const run = await harvest("run", "tasks.yaml");

  assert.match(run.output, /1\/4 tasks complete/);
  assert.match(run.output, /requested provider "claude" is not available/);
  assert.deepEqual(requests.map((r) => r.prompt), ["Context:\nsome inline text\n\nSummarize"]);
});

test("a missing task file prints one line and exits 1", async () => {
  const run = await harvest("run", "nope.yaml");

  assert.equal(run.code, 1);
  assert.match(run.output, /✗ ENOENT/);
  assert.doesNotMatch(run.output, /\n\s+at /);
});
