import assert from "node:assert/strict";
import { test } from "node:test";
import { detectCategory, estimateComplexity, routeTask } from "../src/router.js";
import type { Provider } from "../src/types.js";

const provider = (name: Provider["name"], tier: Provider["tier"], maxComplexity: Provider["maxComplexity"]): Provider => ({
  name,
  tier,
  maxComplexity,
  strengths: ["code", "summarize"],
  estimatedCostPerQuery: 0,
  isAvailable: async () => true,
  generate: async () => "",
});
const providers = [provider("ollama", "local", "moderate"), provider("claude", "free", "frontier")];
const config = { providers: {} };

test("classifies prompts by keyword", () => {
  assert.equal(estimateComplexity({ name: "t", prompt: "Summarize this" }), "simple");
  assert.equal(detectCategory({ name: "t", prompt: "Fix this python function" }), "code");
});

test("keeps simple tasks local and sends complex ones to a free tier", () => {
  assert.equal(routeTask({ name: "t", prompt: "Summarize this" }, providers, config).provider, "ollama");
  assert.equal(routeTask({ name: "t", prompt: "Review the architecture" }, providers, config).provider, "claude");
});

test("honours a forced provider", () => {
  assert.equal(routeTask({ name: "t", prompt: "Summarize this", model: "claude" }, providers, config).provider, "claude");
});

test("refuses to reroute a task pinned to an unavailable provider", () => {
  assert.throws(() => routeTask({ name: "t", prompt: "hi", model: "lmstudio" }, providers, config), /not available/);
});

test("localMaxComplexity limits what stays local", () => {
  const simpleOnly = { providers: {}, routing: { localMaxComplexity: "simple" as const } };
  const task = { name: "t", prompt: "Say hi", complexity: "moderate" as const };

  assert.equal(routeTask(task, providers, config).provider, "ollama");
  assert.equal(routeTask(task, providers, simpleOnly).provider, "claude");
});

test("matches category keywords as whole words", () => {
  assert.equal(detectCategory({ name: "t", prompt: "Summarize this rapid digital rollout" }), "summarize");
});
