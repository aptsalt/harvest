import type {
  Task,
  TaskComplexity,
  TaskCategory,
  Provider,
  RouterDecision,
  HarvestConfig,
} from "./types.js";

// Complexity scoring heuristics
function estimateComplexity(task: Task): TaskComplexity {
  if (task.complexity) return task.complexity;

  const prompt = task.prompt.toLowerCase();
  const len = task.prompt.length;

  // Frontier-level: multi-step reasoning, novel creation, complex analysis
  const frontierSignals = [
    "compare and contrast", "step by step", "trade-offs",
    "architecture", "design system", "security review",
    "debug this", "find the bug", "root cause",
    "write a complete", "build a", "implement",
    "analyze the implications", "strategic",
  ];

  // Complex: requires significant reasoning
  const complexSignals = [
    "explain why", "pros and cons", "review",
    "optimize", "refactor", "rewrite",
    "what are the best", "recommend",
  ];

  // Simple: extraction, formatting, translation
  const simpleSignals = [
    "summarize", "translate", "extract",
    "convert", "format", "list the",
    "what is", "define", "how to",
  ];

  const frontierScore = frontierSignals.filter((s) => prompt.includes(s)).length;
  const complexScore = complexSignals.filter((s) => prompt.includes(s)).length;
  const simpleScore = simpleSignals.filter((s) => prompt.includes(s)).length;

  if (frontierScore >= 2 || len > 2000) return "frontier";
  if (frontierScore >= 1 || complexScore >= 2 || len > 1000) return "complex";
  if (simpleScore >= 1 || len < 200) return "simple";
  return "moderate";
}

// Category detection
function detectCategory(task: Task): TaskCategory {
  if (task.category) return task.category;

  const prompt = task.prompt.toLowerCase();

  if (/\b(code|functions?|class(es)?|apis?|bugs?|typescript|python|javascript|sql|git|debug|refactor)\b/.test(prompt)) return "code";
  if (/write.*post|story|creative|poem|marketing|copy|headline|slogan/.test(prompt)) return "creative";
  if (/\b(research|markets?|competitors?|industry|trends?|tam|reports?)\b/.test(prompt)) return "research";
  if (/analyze|analysis|compare|evaluate|assess|audit|review/.test(prompt)) return "analysis";
  if (/summarize|summary|tldr|key points|overview|brief/.test(prompt)) return "summarize";
  if (/translate|translation|convert.*language/.test(prompt)) return "translate";
  if (/extract|parse|find.*in|pull.*from|list.*from/.test(prompt)) return "extract";
  return "general";
}

const COMPLEXITY_ORDER: TaskComplexity[] = ["simple", "moderate", "complex", "frontier"];

function complexityFits(
  providerMax: TaskComplexity,
  taskComplexity: TaskComplexity
): boolean {
  return COMPLEXITY_ORDER.indexOf(providerMax) >= COMPLEXITY_ORDER.indexOf(taskComplexity);
}

export function routeTask(
  task: Task,
  providers: Provider[],
  config: HarvestConfig
): RouterDecision {
  const complexity = estimateComplexity(task);
  const category = detectCategory(task);
  const preferLocal = config.routing?.preferLocal !== false;

  // If user forced a specific provider
  if (task.model && task.model !== "auto") {
    const forced = providers.find((p) => p.name === task.model);
    // Never reroute: a task pinned to a local model may hold private data
    if (!forced) throw new Error(`requested provider "${task.model}" is not available`);
    return {
      provider: forced.name,
      tier: forced.tier,
      reason: `user-specified → ${forced.name}`,
    };
  }

  // Score each provider
  const scored = providers.map((p) => {
    let score = 0;

    // Can it handle the complexity?
    const maxComplexity =
      (p.tier === "local" && config.routing?.localMaxComplexity) || p.maxComplexity;
    if (!complexityFits(maxComplexity, complexity)) {
      return { provider: p, score: -1, reason: "complexity exceeds capability" };
    }

    // Strength match
    if (p.strengths.includes(category)) score += 30;

    // Local preference (massive bonus)
    if (preferLocal && p.tier === "local") {
      // Only prefer local for tasks within its complexity range
      if (complexity === "simple") score += 100;
      else if (complexity === "moderate") score += 80;
      else if (complexity === "complex") score += 20; // slight local preference still
      // frontier: no local bonus
    }

    // Tier-based cost efficiency
    if (p.tier === "local") score += 50; // free + fast + private
    if (p.tier === "free") score += 20; // free but limited

    // Provider-specific bonuses
    if (category === "code" && p.name === "claude") score += 25;
    if (category === "code" && p.name === "ollama") score += 15;
    if (category === "creative" && p.name === "chatgpt") score += 25;
    if (category === "research" && p.name === "gemini") score += 25; // web access
    if (category === "research" && p.name === "chatgpt") score += 15;
    if (category === "analysis" && p.name === "claude") score += 20;
    if (category === "summarize" && p.name === "ollama") score += 20; // local is fine for this
    if (category === "extract" && p.name === "ollama") score += 25; // definitely local
    if (category === "translate" && p.name === "chatgpt") score += 15;

    const reason = `${category}/${complexity} → ${p.name} (${p.tier}) [score=${score}]`;
    return { provider: p, score, reason };
  });

  // Sort by score descending
  scored.sort((a, b) => b.score - a.score);

  const best = scored[0];
  if (!best || best.score < 0) {
    // Fallback to first available
    return {
      provider: providers[0].name,
      tier: providers[0].tier,
      reason: "fallback — no ideal match",
    };
  }

  return {
    provider: best.provider.name,
    tier: best.provider.tier,
    reason: best.reason,
  };
}

export { estimateComplexity, detectCategory };
