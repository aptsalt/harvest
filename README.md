# harvest

![License](https://img.shields.io/badge/license-MIT-blue) ![Cost](https://img.shields.io/badge/cost-%240-brightgreen) ![Local First](https://img.shields.io/badge/local_first-80%25+_tasks-purple) ![Providers](https://img.shields.io/badge/providers-Ollama_%7C_LMStudio_%7C_Claude_%7C_ChatGPT_%7C_Gemini-orange)

> Batch AI tasks across your free model quotas + local models. **$0 cost.**

![Demo](demo.gif)

Every person on Earth has ~$15/day in free AI compute (ChatGPT, Claude, Gemini, Grok). You use maybe $1. **The rest expires unused.**

Harvest fixes that. It routes your tasks to the **cheapest capable model** — local models handle the grunt work, frontier free tiers only get called for what actually needs them.

```bash
npx tsx src/cli.ts run tasks.yaml
```

```
  Loaded 7 tasks from tasks.yaml

  Found 4 providers: 1 local, 3 free-tier
    ✓ ollama (local)
    ✓ claude (free)
    ✓ chatgpt (free)
    ✓ gemini (free)

  [1/7] ✓ Summarize article → ollama (local) (1.2s)
  [2/7] ✓ Code review → ollama (local) (3.1s)
  [3/7] ✓ Competitor analysis → ollama (local) (2.8s)
  [4/7] ✓ Blog post draft → ollama (local) (4.2s)
  [5/7] ✓ Extract emails → ollama (local) (0.4s)
  [6/7] ✓ Architecture review → claude (free) (8.3s)
  [7/7] ✓ Data cleaning script → ollama (local) (2.9s)

  ✓ 7/7 tasks complete
  🏠 6 local | ☁️  1 free-tier
  💰 Estimated cost saved: $0.22
  📁 Results: harvest-output/2026-05-18/
```

## How it works

```
┌─────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  tasks.yaml │ ──→ │   Smart Router    │ ──→ │    Providers    │
│             │     │                  │     │                 │
│ - summarize │     │ complexity?      │     │ 🏠 Ollama       │
│ - code      │     │   simple → local │     │ 🏠 LM Studio    │
│ - research  │     │   moderate → local│     │ ☁️  Claude free  │
│ - analyze   │     │   complex → free │     │ ☁️  ChatGPT free │
│ - extract   │     │   frontier → free│     │ ☁️  Gemini free  │
└─────────────┘     │                  │     └─────────────────┘
                    │ category?        │              │
                    │   code → Claude  │              ▼
                    │   creative → GPT │     ┌─────────────────┐
                    │   research → Gem │     │  harvest-output/ │
                    │   extract → local│     │  ├── report.md   │
                    └──────────────────┘     │  ├── task-1.md   │
                                             │  └── task-2.md   │
                                             └─────────────────┘
```

### The routing logic

1. **Estimate complexity** — simple/moderate/complex/frontier based on prompt analysis
2. **Detect category** — code/creative/research/analysis/summarize/extract/translate
3. **Score providers** — local gets massive bonus for simple+moderate tasks
4. **Route** — cheapest capable provider wins

**Result:** 80%+ of tasks stay on your local GPU. Frontier models only get called for what they're actually good at.

## Quick start

```bash
git clone https://github.com/aptsalt/harvest.git
cd harvest
npm install

# Create example task file
npx tsx src/cli.ts init

# Check available providers
npx tsx src/cli.ts providers

# Preview routing (dry run)
npx tsx src/cli.ts route tasks.yaml

# Run for real
npx tsx src/cli.ts run tasks.yaml
```

### Prerequisites

**Local models (recommended — handles 80% of tasks):**
- [Ollama](https://ollama.ai) with any model (`ollama pull qwen2.5-coder`)
- Or [LM Studio](https://lmstudio.ai) with any model

**Free-tier frontier models (for complex tasks):**
- claude.ai, chatgpt.com, gemini.google.com (logged-in browser sessions)

## Task file format

```yaml
defaults:
  model: auto  # smart routing (recommended)

tasks:
  - name: "Extract emails"
    prompt: "Extract all email addresses from: {{file:contacts.txt}}"
    # → Routes to LOCAL (simple extraction, no frontier needed)

  - name: "Architecture review"
    prompt: "Review this system for scalability and security issues."
    context: "docs/architecture.md"
    # → Routes to CLAUDE (complex analysis needs frontier reasoning)

  - name: "Blog post"
    prompt: "Write a blog post about AI in customer support"
    model: chatgpt  # force specific provider
```

### Supported fields

| Field | Description |
|-------|-------------|
| `name` | Task name (used for output filename) |
| `prompt` | The prompt. Use `{{file:path}}` to inline file contents |
| `model` | `auto` (default), `ollama`, `lmstudio`, `claude`, `chatgpt`, `gemini` |
| `category` | `code`, `creative`, `research`, `analysis`, `summarize`, `extract`, `translate`, `general` |
| `complexity` | `simple`, `moderate`, `complex`, `frontier` (auto-detected if omitted) |
| `context` | File path or inline text to prepend as context |
| `output` | Custom output file path |

## Providers

| Provider | Tier | Best for | Setup |
|----------|------|----------|-------|
| **Ollama** | 🏠 Local | Code, extraction, summarization | `ollama pull qwen2.5-coder` |
| **LM Studio** | 🏠 Local | Code, analysis, general | Download from lmstudio.ai |
| **Claude** | ☁️ Free | Complex code, deep analysis | Log in at claude.ai |
| **ChatGPT** | ☁️ Free | Creative writing, research | Log in at chatgpt.com |
| **Gemini** | ☁️ Free | Research (web access), analysis | Log in at gemini.google.com |

## Config

```yaml
# harvest.config.yaml
providers:
  ollama:
    host: "http://localhost:11434"
    model: auto  # auto-picks best available
  lmstudio:
    host: "http://localhost:1234"

routing:
  preferLocal: true           # local first (default)
  localMaxComplexity: moderate # complex+ goes to frontier
```

## Overnight mode

Queue tasks before bed, wake up to results:

```bash
# Watch tasks.yaml, re-run every 10 minutes
npx tsx src/cli.ts watch tasks.yaml

# Custom interval
npx tsx src/cli.ts watch tasks.yaml --interval 30
```

```
  🌙 harvest watch — overnight mode
  📄 Watching: tasks.yaml
  ⏱  Interval: every 10 minutes

  ── Run #1 at 11:30:00 PM ──

  ✓ 7/7 tasks | 🏠 6 local | ☁️  1 free
  💰 This run: $0.22 | Total saved: $0.22
  ⏳ Next run in 10 minutes...

  ── Run #3 at 11:50:00 PM ──

  ✓ 7/7 tasks | 🏠 6 local | ☁️  1 free
  💰 This run: $0.22 | Total saved: $0.66
```

Each run creates a timestamped output folder. Edit `tasks.yaml` while it's running — harvest picks up changes automatically.

## Track your savings

```bash
npx tsx src/cli.ts stats
```

```
  📊 Harvest Lifetime Stats

  Total tasks completed:  142
  Tasks routed locally:   118 (83%)
  Tasks routed to free:   24
  Total cost saved:       $4.56
  Total runs:             21
  Since:                  2026-05-18
```

## Why this exists

| Scenario | Without Harvest | With Harvest |
|----------|----------------|--------------|
| Summarize 10 articles | $0.50 API cost | $0 (local) |
| Code review 5 files | $0.40 API cost | $0 (local) |
| Architecture review | $0.10 API cost | $0 (free Claude) |
| Extract data from CSVs | $0.20 API cost | $0 (local) |
| **Daily total** | **$1.20** | **$0.00** |

## Built with

TypeScript, Commander, Ollama SDK, Playwright, YAML

## License

MIT

---

Built by [Deepak Singh Kandari](https://github.com/aptsalt)
