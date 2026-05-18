#!/usr/bin/env node

import { Command } from "commander";
import { writeFileSync, mkdirSync, existsSync } from "fs";
import { runTasks, generateReport } from "./runner.js";

// ─── Templates ───────────────────────────────────────────

const EXAMPLE_TASKS = `# harvest tasks — edit these for your needs
# model: auto (smart routing) | ollama | lmstudio | claude | chatgpt | gemini

defaults:
  model: auto

tasks:
  - name: "Summarize article"
    prompt: "Summarize the key points of this article in 5 bullet points: {{file:article.txt}}"

  - name: "Code review"
    prompt: "Review this TypeScript code for bugs, security issues, and performance problems."
    context: "src/auth.ts"

  - name: "Competitor analysis"
    prompt: "Analyze the top 5 competitors to Notion. Compare pricing, features, target market. Output as a markdown table."

  - name: "Blog post draft"
    prompt: "Write a 1000-word blog post about why startups should adopt AI for customer support."

  - name: "Extract emails"
    prompt: "Extract all email addresses from this text: {{file:contacts.txt}}"

  - name: "Architecture review"
    prompt: "Review this system architecture for scalability, security, and cost optimization."
    context: "docs/architecture.md"

  - name: "Data cleaning script"
    prompt: "Write a Python script that reads a CSV, removes duplicates, normalizes phone numbers to E.164 format, validates emails."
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
  .description("Batch AI tasks across free model quotas + local models. $0 cost.")
  .version("0.1.0");

program
  .command("run")
  .description("Execute tasks from a YAML file")
  .argument("<file>", "Path to tasks YAML file")
  .option("--dry-run", "Show routing decisions without executing")
  .option("-v, --verbose", "Verbose output with routing details")
  .option("-o, --output <dir>", "Output directory for report", "harvest-output")
  .action(async (file: string, opts: { dryRun?: boolean; verbose?: boolean; output: string }) => {
    console.log("\n  🌾 harvest — batch AI tasks, $0 cost\n");

    const results = await runTasks(file, {
      dryRun: opts.dryRun,
      verbose: opts.verbose,
    });

    const successful = results.filter((r) => r.success);
    const totalSaved = results.reduce((s, r) => s + r.estimatedCostSaved, 0);
    const localCount = results.filter((r) => r.tier === "local").length;
    const freeCount = results.filter((r) => r.tier === "free").length;

    console.log(`\n  ─────────────────────────────────────`);
    console.log(`  ✓ ${successful.length}/${results.length} tasks complete`);
    console.log(`  🏠 ${localCount} local | ☁️  ${freeCount} free-tier`);
    console.log(`  💰 Estimated cost saved: $${totalSaved.toFixed(2)}`);

    // Generate report
    if (!opts.dryRun) {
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
    }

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
    const { discoverProviders } = await import("./providers/index.js");
    console.log("\n  🔍 Discovering providers...\n");

    const config = { providers: {}, routing: { preferLocal: true } };
    const providers = await discoverProviders(config);

    if (providers.length === 0) {
      console.log("  No providers found!\n");
      console.log("  Local (recommended):");
      console.log("    • Install Ollama: https://ollama.ai");
      console.log("    • Or LM Studio: https://lmstudio.ai\n");
      console.log("  Free-tier (for complex tasks):");
      console.log("    • Log in at claude.ai, chatgpt.com, or gemini.google.com");
      console.log("    • Then run 'harvest auth'\n");
    } else {
      for (const p of providers) {
        const icon = p.tier === "local" ? "🏠" : "☁️";
        console.log(`  ${icon} ${p.name} (${p.tier}) — ${p.strengths.join(", ")}`);
      }
      console.log(`\n  ${providers.length} provider(s) ready\n`);
    }
  });

program
  .command("route")
  .description("Preview how tasks would be routed (dry run)")
  .argument("<file>", "Path to tasks YAML file")
  .action(async (file: string) => {
    await runTasks(file, { dryRun: true, verbose: true });
  });

program.parse();
