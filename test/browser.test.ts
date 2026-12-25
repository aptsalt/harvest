import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { BrowserContext } from "playwright";
import { createBrowserProvider } from "../src/providers/browser-base.js";
import { runTasks } from "../src/runner.js";
import type { Provider } from "../src/types.js";

function fakeContext(cookieNames: string[]) {
  const state = { closed: false, visited: 0 };
  const context = {
    pages: () => [{ goto: async () => void state.visited++ }],
    cookies: async () => cookieNames.map((name) => ({ name })),
    close: async () => void (state.closed = true),
  } as unknown as BrowserContext;
  return { state, context };
}

const browserProvider = (context: BrowserContext) =>
  createBrowserProvider({
    name: "claude",
    url: "https://example.invalid",
    strengths: ["general"],
    maxComplexity: "frontier",
    estimatedCostPerQuery: 0,
    inputSelector: "#in",
    submitSelector: "#send",
    responseSelector: "#out",
    waitForResponse: "#out",
    sessionCookie: /^sessionKey$/,
    launch: async () => context,
  });

test("a browser profile without a session is unavailable and gets closed", async () => {
  const { state, context } = fakeContext(["analytics"]);

  assert.equal(await browserProvider(context).isAvailable(), false);
  assert.deepEqual(state, { closed: true, visited: 0 });
});

test("a signed-in profile is available and stays open until close()", async () => {
  const { state, context } = fakeContext(["sessionKey"]);
  const provider = browserProvider(context);

  assert.equal(await provider.isAvailable(), true);
  assert.equal(state.closed, false);
  await provider.close!();
  assert.equal(state.closed, true);
});

function fakeProvider(generate: Provider["generate"]) {
  const state = { closed: 0 };
  const provider: Provider = {
    name: "ollama",
    tier: "local",
    strengths: ["general"],
    maxComplexity: "frontier",
    estimatedCostPerQuery: 0,
    isAvailable: async () => true,
    generate,
    close: async () => void state.closed++,
  };
  return { state, discover: async () => [provider] };
}

function taskFile(yaml: string): string {
  const path = join(mkdtempSync(join(tmpdir(), "harvest-")), "tasks.yaml");
  writeFileSync(path, yaml);
  return path;
}

test("runTasks closes providers after success and after a failed task", async () => {
  for (const generate of [async () => "ok", async () => Promise.reject(new Error("boom"))]) {
    const { state, discover } = fakeProvider(generate);

    await runTasks(taskFile("tasks:\n  - name: a\n    prompt: hi\n"), { discover });

    assert.equal(state.closed, 1);
  }
});

test("runTasks closes providers when the run itself throws", async () => {
  const { state, discover } = fakeProvider(async () => "ok");
  const [provider] = await discover();
  Object.defineProperty(provider, "tier", { get: () => assert.fail("broken provider") });

  await assert.rejects(runTasks(taskFile("tasks:\n  - name: a\n    prompt: hi\n"), { discover }), /broken provider/);
  assert.equal(state.closed, 1);
});

test("runTasks rejects a task without a prompt before opening any provider", async () => {
  const discover = async () => assert.fail("discovered providers");

  await assert.rejects(runTasks(taskFile("tasks:\n  - name: a\n"), { discover }), /task 1 \(a\) has no prompt/);
});
