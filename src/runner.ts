import { readFileSync, writeFileSync } from "fs";
import { parse } from "yaml";
import { routeTask, estimateComplexity, detectCategory } from "./router.js";
import { closeProviders, discoverProviders } from "./providers/index.js";
import type {
  Task,
  TaskFile,
  TaskResult,
  Provider,
  HarvestConfig,
} from "./types.js";

function loadConfig(): HarvestConfig {
  try {
    const raw = readFileSync("harvest.config.yaml", "utf8");
    return parse(raw) as HarvestConfig;
  } catch {
    return { providers: {}, routing: { preferLocal: true, localMaxComplexity: "moderate" } };
  }
}

function loadTasks(filePath: string): Task[] {
  const raw = readFileSync(filePath, "utf8");
  const parsed = parse(raw) as TaskFile;

  return parsed.tasks.map((t) => ({
    ...t,
    model: t.model || parsed.defaults?.model || "auto",
    category: t.category || parsed.defaults?.category,
  }));
}

function resolveContext(task: Task): string {
  let prompt = task.prompt;

  // Replace {{file:path}} with file contents
  prompt = prompt.replace(/\{\{file:(.+?)\}\}/g, (_, path) => {
    try {
      return readFileSync(path.trim(), "utf8");
    } catch {
      return `[ERROR: could not read ${path}]`;
    }
  });

  if (task.context) {
    try {
      const ctx = readFileSync(task.context, "utf8");
      prompt = `Context:\n${ctx}\n\n${prompt}`;
    } catch {
      // context is inline text
      prompt = `Context:\n${task.context}\n\n${prompt}`;
    }
  }

  return prompt;
}

export async function runTasks(
  taskFile: string,
  opts: { dryRun?: boolean; verbose?: boolean; discover?: typeof discoverProviders } = {}
): Promise<TaskResult[]> {
  const config = loadConfig();
  const tasks = loadTasks(taskFile);

  console.log(`\n  Loaded ${tasks.length} tasks from ${taskFile}\n`);

  // Discover available providers
  console.log("  Discovering providers...");
  const providers = await (opts.discover ?? discoverProviders)(config);

  if (providers.length === 0) {
    console.error("  No providers available! Start a local model server or sign in to a browser provider (see README).");
    console.error("  Or install Ollama: https://ollama.ai\n");
    process.exit(1);
  }

  try {
    const localCount = providers.filter((p) => p.tier === "local").length;
    const freeCount = providers.filter((p) => p.tier === "free").length;
    console.log(
      `  Found ${providers.length} providers: ${localCount} local, ${freeCount} free-tier\n`
    );

    for (const p of providers) {
      console.log(`    ✓ ${p.name} (${p.tier})`);
    }
    console.log();

    // Route and execute tasks
    const results: TaskResult[] = [];
    const providerMap = new Map<string, Provider>(providers.map((p) => [p.name, p]));

    for (let i = 0; i < tasks.length; i++) {
      const task = tasks[i];
      const decision = routeTask(task, providers, config);
      const provider = providerMap.get(decision.provider)!;
      const complexity = estimateComplexity(task);
      const category = detectCategory(task);

      const prefix = `  [${i + 1}/${tasks.length}]`;
      const label = `${task.name || "task"} → ${decision.provider} (${decision.tier})`;

      if (opts.verbose) {
        console.log(`${prefix} ${label}`);
        console.log(`         complexity=${complexity} category=${category}`);
        console.log(`         reason: ${decision.reason}`);
      }

      if (opts.dryRun) {
        console.log(`${prefix} [DRY RUN] ${label}`);
        results.push({
          task,
          provider: decision.provider,
          tier: decision.tier,
          response: "[dry run]",
          durationMs: 0,
          estimatedCostSaved: provider.estimatedCostPerQuery,
          success: true,
        });
        continue;
      }

      const start = Date.now();
      try {
        process.stdout.write(`${prefix} ◐ ${label}...`);
        const prompt = resolveContext(task);
        const response = await provider.generate(prompt, { maxTokens: task.maxTokens });
        const duration = Date.now() - start;

        results.push({
          task,
          provider: decision.provider,
          tier: decision.tier,
          response,
          durationMs: duration,
          estimatedCostSaved: provider.estimatedCostPerQuery,
          success: true,
        });

        process.stdout.write(`\r${prefix} ✓ ${label} (${(duration / 1000).toFixed(1)}s)\n`);

        // Write to output file if specified
        if (task.output) {
          writeFileSync(task.output, response, "utf8");
        }
      } catch (err) {
        const duration = Date.now() - start;
        process.stdout.write(`\r${prefix} ✗ ${label} — ${err}\n`);
        results.push({
          task,
          provider: decision.provider,
          tier: decision.tier,
          response: "",
          durationMs: duration,
          estimatedCostSaved: 0,
          success: false,
          error: String(err),
        });
      }
    }

    return results;
  } finally {
    await closeProviders(providers);
  }
}

export function generateReport(results: TaskResult[]): string {
  const successful = results.filter((r) => r.success);
  const totalTime = results.reduce((s, r) => s + r.durationMs, 0);
  const totalSaved = results.reduce((s, r) => s + r.estimatedCostSaved, 0);
  const localCount = results.filter((r) => r.tier === "local").length;
  const freeCount = results.filter((r) => r.tier === "free").length;

  let md = `# Harvest Report\n\n`;
  md += `**Generated:** ${new Date().toISOString()}\n\n`;
  md += `| Metric | Value |\n|--------|-------|\n`;
  md += `| Tasks completed | ${successful.length}/${results.length} |\n`;
  md += `| Total time | ${(totalTime / 1000).toFixed(1)}s |\n`;
  md += `| Routed to local | ${localCount} |\n`;
  md += `| Routed to free-tier | ${freeCount} |\n`;
  md += `| Estimated cost saved | $${totalSaved.toFixed(2)} |\n\n`;

  md += `## Results\n\n`;

  for (const r of results) {
    const icon = r.success ? "✓" : "✗";
    const badge = r.tier === "local" ? "🏠 LOCAL" : "☁️ FREE";
    md += `### ${icon} ${r.task.name || "Unnamed task"}\n\n`;
    md += `**Provider:** ${r.provider} (${badge}) | **Time:** ${(r.durationMs / 1000).toFixed(1)}s | **Saved:** $${r.estimatedCostSaved.toFixed(2)}\n\n`;

    if (r.success) {
      md += `${r.response}\n\n`;
    } else {
      md += `**Error:** ${r.error}\n\n`;
    }
    md += `---\n\n`;
  }

  return md;
}
