import { Ollama } from "ollama";
import type { Provider } from "../types.js";

export function createOllamaProvider(opts?: {
  host?: string;
  model?: string;
}): Provider {
  const host = opts?.host || "http://localhost:11434";
  const model = opts?.model || "auto";
  const client = new Ollama({ host });

  let resolvedModel = model;

  return {
    name: "ollama",
    tier: "local",
    strengths: ["code", "summarize", "extract", "general", "analysis", "translate"],
    maxComplexity: "moderate",
    estimatedCostPerQuery: 0.02, // equivalent API cost saved

    async isAvailable(): Promise<boolean> {
      try {
        const list = await client.list();
        if (list.models.length === 0) return false;

        if (model === "auto") {
          // Pick best available model
          const preferred = [
            "qwen2.5-coder", "qwen2.5", "deepseek-coder-v2",
            "llama3.1", "llama3", "codellama",  "mistral", "gemma2",
          ];
          // Keep the tag: Ollama reads a bare name as ":latest"
          const available = list.models.map((m) => m.name).filter((name) => !name.includes("embed"));
          if (available.length === 0) return false;
          resolvedModel =
            preferred.map((p) => available.find((name) => name.includes(p))).find(Boolean) ?? available[0];
        }
        return true;
      } catch {
        return false;
      }
    },

    async generate(prompt: string, opts?: { maxTokens?: number }): Promise<string> {
      const response = await client.generate({
        model: resolvedModel,
        prompt,
        options: {
          num_predict: opts?.maxTokens || 4096,
        },
      });
      return response.response ?? "";
    },
  };
}
