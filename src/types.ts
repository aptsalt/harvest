export type TaskComplexity = "simple" | "moderate" | "complex" | "frontier";

export type ModelTier = "local" | "free" | "paid";

export type ProviderName = "ollama" | "lmstudio" | "claude" | "chatgpt" | "gemini" | "grok";

export type TaskCategory = "code" | "creative" | "research" | "analysis" | "summarize" | "translate" | "extract" | "general";

export type Task = {
  name: string;
  prompt: string;
  model?: ProviderName | "auto";
  category?: TaskCategory;
  complexity?: TaskComplexity;
  context?: string; // file path or inline context
  output?: string; // output file path
  maxTokens?: number;
};

export type TaskResult = {
  task: Task;
  provider: ProviderName;
  tier: ModelTier;
  response: string;
  durationMs: number;
  estimatedCostSaved: number; // what this would have cost via API
  success: boolean;
  error?: string;
};

export type TaskFile = {
  version?: string;
  defaults?: {
    model?: ProviderName | "auto";
    category?: TaskCategory;
  };
  tasks: Task[];
};

export type ProviderStatus = {
  name: ProviderName;
  tier: ModelTier;
  available: boolean;
  model?: string;
  dailyQuota?: number;
  used?: number;
};

export type Provider = {
  name: ProviderName;
  tier: ModelTier;
  isAvailable: () => Promise<boolean>;
  generate: (prompt: string, opts?: { maxTokens?: number }) => Promise<string>;
  close?: () => Promise<void>;
  strengths: TaskCategory[];
  maxComplexity: TaskComplexity;
  estimatedCostPerQuery: number; // what equivalent API call would cost
};

export type RouterDecision = {
  provider: ProviderName;
  tier: ModelTier;
  reason: string;
};

export type HarvestConfig = {
  providers: {
    ollama?: { host?: string; model?: string };
    lmstudio?: { host?: string; model?: string };
    claude?: { enabled?: boolean };
    chatgpt?: { enabled?: boolean };
    gemini?: { enabled?: boolean };
    grok?: { enabled?: boolean };
  };
  routing?: {
    preferLocal?: boolean; // default true — use local first
    localMaxComplexity?: TaskComplexity; // default "moderate"
  };
};
