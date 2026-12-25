import type { Provider } from "../types.js";

export function createLMStudioProvider(opts?: {
  host?: string;
  model?: string;
}): Provider {
  const host = opts?.host || "http://localhost:1234";
  const model = opts?.model || "default";

  return {
    name: "lmstudio",
    tier: "local",
    strengths: ["code", "summarize", "extract", "general", "analysis"],
    maxComplexity: "moderate",
    estimatedCostPerQuery: 0.02,

    async isAvailable(): Promise<boolean> {
      try {
        const res = await fetch(`${host}/v1/models`);
        const data = (await res.json()) as { data?: unknown[] };
        return Array.isArray(data?.data) && data.data.length > 0;
      } catch {
        return false;
      }
    },

    async generate(prompt: string, opts?: { maxTokens?: number }): Promise<string> {
      const res = await fetch(`${host}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          max_tokens: opts?.maxTokens || 4096,
        }),
      });
      if (!res.ok) throw new Error(`lmstudio: HTTP ${res.status} ${await res.text()}`);
      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      return data.choices?.[0]?.message?.content || "";
    },
  };
}
