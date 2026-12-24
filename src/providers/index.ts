import type { Provider, HarvestConfig } from "../types.js";
import { createOllamaProvider } from "./ollama.js";
import { createLMStudioProvider } from "./lmstudio.js";
import { createBrowserProvider } from "./browser-base.js";

export async function closeProviders(providers: Provider[]): Promise<void> {
  await Promise.allSettled(providers.map((p) => p.close?.()));
}

export async function discoverProviders(
  config: HarvestConfig
): Promise<Provider[]> {
  const candidates: Provider[] = [];

  // Local providers first (always preferred)
  candidates.push(createOllamaProvider(config.providers.ollama));
  candidates.push(createLMStudioProvider(config.providers.lmstudio));

  // Free-tier browser providers
  if (config.providers.claude?.enabled !== false) {
    candidates.push(
      createBrowserProvider({
        name: "claude",
        url: "https://claude.ai/new",
        strengths: ["code", "analysis", "summarize", "general"],
        maxComplexity: "frontier",
        estimatedCostPerQuery: 0.08,
        inputSelector: '[contenteditable="true"]',
        submitSelector: 'button[aria-label="Send Message"]',
        responseSelector: "[data-is-streaming]",
        waitForResponse: "[data-is-streaming]",
        sessionCookie: /^sessionKey$/,
      })
    );
  }

  if (config.providers.chatgpt?.enabled !== false) {
    candidates.push(
      createBrowserProvider({
        name: "chatgpt",
        url: "https://chatgpt.com",
        strengths: ["creative", "research", "general", "translate"],
        maxComplexity: "frontier",
        estimatedCostPerQuery: 0.06,
        inputSelector: "#prompt-textarea",
        submitSelector: 'button[data-testid="send-button"]',
        responseSelector: ".markdown",
        waitForResponse: ".markdown",
        sessionCookie: /^__Secure-next-auth\.session-token(\.\d+)?$/,
      })
    );
  }

  if (config.providers.gemini?.enabled !== false) {
    candidates.push(
      createBrowserProvider({
        name: "gemini",
        url: "https://gemini.google.com",
        strengths: ["research", "analysis", "summarize", "general"],
        maxComplexity: "frontier",
        estimatedCostPerQuery: 0.05,
        inputSelector: 'rich-textarea [contenteditable="true"]',
        submitSelector: 'button[aria-label="Send message"]',
        responseSelector: ".model-response-text",
        waitForResponse: ".model-response-text",
        sessionCookie: /^__Secure-1PSID$/,
      })
    );
  }

  // Check availability in parallel
  const results = await Promise.allSettled(
    candidates.map(async (p) => ({
      provider: p,
      available: await p.isAvailable(),
    }))
  );

  const available: Provider[] = [];
  for (const r of results) {
    if (r.status === "fulfilled" && r.value.available) {
      available.push(r.value.provider);
    }
  }

  return available;
}
