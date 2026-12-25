#!/usr/bin/env node

import { Command } from "commander";
import { writeFileSync, mkdirSync, existsSync, readFileSync, statSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { runTasks, generateReport, loadConfig } from "./runner.js";
import type { TaskResult } from "./types.js";

// ─── Stats tracking ──────────────────────────────────────

type Stats = {
  totalTasks: number;
  localTasks: number;
  freeTasks: number;
  totalSaved: number;
  totalRuns: number;
  since: string;
};

function statsPath() {
  return join(homedir(), ".harvest", "stats.json");
}

function loadStats(): Stats {
  try {
    return JSON.parse(readFileSync(statsPath(), "utf8"));
  } catch {
    return { totalTasks: 0, localTasks: 0, freeTasks: 0, totalSaved: 0, totalRuns: 0, since: "" };
  }
}

function updateStats(results: TaskResult[]) {
  const stats = loadStats();
  if (!stats.since) stats.since = new Date().toISOString().split("T")[0];
  stats.totalRuns++;
  for (const r of results) {
    if (!r.success) continue;
    stats.totalTasks++;
    if (r.tier === "local") stats.localTasks++;
    else stats.freeTasks++;
    stats.totalSaved += r.estimatedCostSaved;
  }
  const dir = join(homedir(), ".harvest");
  mkdirSync(dir, { recursive: true });
  writeFileSync(statsPath(), JSON.stringify(stats, null, 2), "utf8");
}

// ─── Templates ───────────────────────────────────────────

const EXAMPLE_TASKS = `# harvest tasks — edit these for your needs
# model: auto (smart routing) | ollama | lmstudio | claude | chatgpt | gemini

defaults:
  model: auto

tasks:
  - name: "Summarize note"
    prompt: "Summarize the key points of this note in 3 bullet points."
    context: |
      The March release slipped by two weeks. The payment provider changed its
      webhook format, and nobody noticed until staging failed. We now run a
      contract test against their sandbox every night.

  - name: "Extract emails"
    prompt: "Extract all email addresses from the context, one per line."
    context: "Contact ana@example.com for billing and sam@example.org for support."

  - name: "Code review"
    prompt: "Review this TypeScript function for bugs."
    context: |
      const average = (xs: number[]) => xs.reduce((a, b) => a + b) / xs.length;

  - name: "Blog post draft"
    prompt: "Write a 300-word blog post about using AI in customer support."

  - name: "Architecture review"
    prompt: "Review this architecture and explain the trade-offs."
    context: "One Node.js API server, one Postgres database, sessions kept in server memory."

  # Read files with {{file:notes.txt}} in a prompt, or context: "docs/design.md"
`;

const EXAMPLE_CONFIG = `# harvest.config.yaml — provider configuration

providers:
  ollama:
    host: "http://localhost:11434"
    model: auto
  lmstudio:
    host: "http://localhost:1234"
    model: default
  claude:
    enabled: true
  chatgpt:
    enabled: true
  gemini:
    enabled: true

routing:
  preferLocal: true
  localMaxComplexity: moderate
`;

// ─── CLI ─────────────────────────────────────────────────

const program = new Command();

program
  .name("harvest")
  .description("Run a YAML file of AI tasks, routing each to a local model or a browser chat account.")
  .version("0.1.0");

program
  .command("run")
  .description("Execute tasks from a YAML file")
  .argument("<file>", "Path to tasks YAML file")
  .option("--dry-run", "Show routing decisions without executing")
  .option("-v, --verbose", "Verbose output with routing details")
  .option("-o, --output <dir>", "Output directory for report", "harvest-output")
  .action(async (file: string, opts: { dryRun?: boolean; verbose?: boolean; output: string }) => {
    console.log("\n  🌾 harvest — batch AI tasks\n");

    const results = await runTasks(file, {
      dryRun: opts.dryRun,
      verbose: opts.verbose,
    });

    if (opts.dryRun) {
      console.log("\n  Dry run: nothing was sent to a model.\n");
      return;
    }

    const successful = results.filter((r) => r.success);
    const totalSaved = results.reduce((s, r) => s + r.estimatedCostSaved, 0);
    const localCount = results.filter((r) => r.tier === "local").length;
    const freeCount = results.filter((r) => r.tier === "free").length;

    console.log(`\n  ─────────────────────────────────────`);
    console.log(`  ✓ ${successful.length}/${results.length} tasks complete`);
    console.log(`  🏠 ${localCount} local | ☁️  ${freeCount} free-tier`);
    console.log(`  💰 Estimated cost saved: $${totalSaved.toFixed(2)}`);

    // Generate report
    const date = new Date().toISOString().split("T")[0];
    const outDir = `${opts.output}/${date}`;
    mkdirSync(outDir, { recursive: true });

    const report = generateReport(results);
    writeFileSync(`${outDir}/report.md`, report, "utf8");

    // Write individual results
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      if (r.success && !r.task.output) {
        const name = (r.task.name || `task-${i + 1}`)
          .replace(/[^a-zA-Z0-9]/g, "-")
          .toLowerCase();
        writeFileSync(`${outDir}/${name}.md`, r.response, "utf8");
      }
    }

    console.log(`  📁 Results: ${outDir}/`);
    console.log(`  📊 Report: ${outDir}/report.md`);

    updateStats(results);

    console.log();
  });

program
  .command("init")
  .description("Create example task file and config")
  .action(() => {
    if (!existsSync("tasks.yaml")) {
      writeFileSync("tasks.yaml", EXAMPLE_TASKS, "utf8");
      console.log("  ✓ Created tasks.yaml");
    } else {
      console.log("  · tasks.yaml already exists");
    }

    if (!existsSync("harvest.config.yaml")) {
      writeFileSync("harvest.config.yaml", EXAMPLE_CONFIG, "utf8");
      console.log("  ✓ Created harvest.config.yaml");
    } else {
      console.log("  · harvest.config.yaml already exists");
    }

    console.log("\n  Next: edit tasks.yaml, then run 'harvest run tasks.yaml'\n");
  });

program
  .command("providers")
  .description("Check which AI providers are available")
  .action(async () => {
    const { closeProviders, discoverProviders } = await import("./providers/index.js");
    console.log("\n  🔍 Discovering providers...\n");

    const providers = await discoverProviders(loadConfig());

    if (providers.length === 0) {
      console.log("  No providers found!\n");
      console.log("  Local (recommended):");
      console.log("    • Install Ollama: https://ollama.ai");
      console.log("    • Or LM Studio: https://lmstudio.ai\n");
      console.log("  Free-tier (for complex tasks):");
      console.log("    • Sign in once in Harvest's browser profile, for example:");
      console.log("      npx playwright open --user-data-dir ~/.harvest/sessions/claude https://claude.ai\n");
    } else {
      for (const p of providers) {
        const icon = p.tier === "local" ? "🏠" : "☁️";
        console.log(`  ${icon} ${p.name} (${p.tier}) — ${p.strengths.join(", ")}`);
      }
      console.log(`\n  ${providers.length} provider(s) ready\n`);
    }
    await closeProviders(providers);
  });

program
  .command("route")
  .description("Preview how tasks would be routed (dry run)")
  .argument("<file>", "Path to tasks YAML file")
  .action(async (file: string) => {
    await runTasks(file, { dryRun: true, verbose: true });
  });

program
  .command("watch")
  .description("Watch a tasks file and re-run on changes (overnight mode)")
  .argument("<file>", "Path to tasks YAML file")
  .option("-i, --interval <minutes>", "Re-check interval in minutes", "10")
  .option("-o, --output <dir>", "Output directory", "harvest-output")
  .option("-v, --verbose", "Verbose output")
  .action(async (file: string, opts: { interval: string; output: string; verbose?: boolean }) => {
    const intervalMs = parseInt(opts.interval) * 60 * 1000;
    let lastMtime = 0;
    let runCount = 0;
    let totalSaved = 0;

    console.log("\n  🌙 harvest watch — overnight mode");
    console.log(`  📄 Watching: ${file}`);
    console.log(`  ⏱  Interval: every ${opts.interval} minutes`);
    console.log(`  Press Ctrl+C to stop\n`);

    const runOnce = async () => {
      try {
        const stat = statSync(file);
        const mtime = stat.mtimeMs;

        if (mtime === lastMtime && runCount > 0) {
          const now = new Date().toLocaleTimeString();
          process.stdout.write(`\r  [${now}] No changes, waiting...   `);
          return;
        }

        lastMtime = mtime;
        runCount++;

        console.log(`\n  ── Run #${runCount} at ${new Date().toLocaleTimeString()} ──\n`);

        const results = await runTasks(file, { verbose: opts.verbose });
        const saved = results.reduce((s, r) => s + r.estimatedCostSaved, 0);
        totalSaved += saved;

        const successful = results.filter((r) => r.success);
        const localCount = results.filter((r) => r.tier === "local").length;
        const freeCount = results.filter((r) => r.tier === "free").length;

        // Save report
        const date = new Date().toISOString().split("T")[0];
        const time = new Date().toISOString().split("T")[1].split(".")[0].replace(/:/g, "-");
        const outDir = `${opts.output}/${date}/${time}`;
        mkdirSync(outDir, { recursive: true });

        const report = generateReport(results);
        writeFileSync(`${outDir}/report.md`, report, "utf8");

        for (let i = 0; i < results.length; i++) {
          const r = results[i];
          if (r.success && !r.task.output) {
            const name = (r.task.name || `task-${i + 1}`).replace(/[^a-zA-Z0-9]/g, "-").toLowerCase();
            writeFileSync(`${outDir}/${name}.md`, r.response, "utf8");
          }
        }

        console.log(`\n  ─────────────────────────────────────`);
        console.log(`  ✓ ${successful.length}/${results.length} tasks | 🏠 ${localCount} local | ☁️  ${freeCount} free`);
        console.log(`  💰 This run: $${saved.toFixed(2)} | Total saved: $${totalSaved.toFixed(2)}`);
        console.log(`  📁 ${outDir}/`);
        console.log(`  ⏳ Next run in ${opts.interval} minutes...\n`);

        // Update lifetime stats
        updateStats(results);
      } catch (err) {
        console.error(`  ✗ Error: ${err}`);
      }
    };

    await runOnce();
    setInterval(runOnce, intervalMs);
  });

program
  .command("stats")
  .description("Show lifetime harvest statistics")
  .action(() => {
    const stats = loadStats();
    console.log("\n  📊 Harvest Lifetime Stats\n");
    console.log(`  Total tasks completed:  ${stats.totalTasks}`);
    console.log(`  Tasks routed locally:   ${stats.localTasks} (${stats.totalTasks ? Math.round(stats.localTasks / stats.totalTasks * 100) : 0}%)`);
    console.log(`  Tasks routed to free:   ${stats.freeTasks}`);
    console.log(`  Total cost saved:       $${stats.totalSaved.toFixed(2)}`);
    console.log(`  Total runs:             ${stats.totalRuns}`);
    console.log(`  Since:                  ${stats.since || "never"}`);
    console.log();
  });

program.parseAsync().catch((err: Error) => {
  console.error(`\n  ✗ ${err.message}\n`);
  process.exitCode = 1;
});
