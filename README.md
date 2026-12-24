# harvest

> Batch AI tasks from a YAML file across local models and browser-based chat accounts.

![Demo](demo.gif)

Harvest reads a list of tasks and routes each one with keyword heuristics: simple and moderate tasks to a local model (Ollama or LM Studio), harder ones to Claude, ChatGPT or Gemini through an automated browser.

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

The demo and sample output are illustrative. "Cost saved" is a fixed per-provider estimate (0.02 to 0.08 USD a task, set in `src/providers/`), not a measured bill.

**Browser providers are fragile.** They drive the live sites with fixed CSS selectors. A provider counts as available only if its browser profile holds the site's session cookie; that check and the selectors have not been verified against live accounts. Check each provider's terms before automating it.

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

## Quick start

Needs Node 22.12 or later (`.nvmrc` pins 26) and a local model server.

```bash
git clone https://github.com/aptsalt/harvest.git
cd harvest
npm install
npx playwright install chromium    # only for the browser providers

ollama pull qwen2.5-coder          # or run LM Studio

npx tsx src/cli.ts init            # example tasks.yaml and config
npx tsx src/cli.ts providers
npx tsx src/cli.ts route tasks.yaml   # dry run
npx tsx src/cli.ts run tasks.yaml
```

Browser sessions are stored under `~/.harvest/sessions/<provider>`. Harvest runs that browser headless and has no login command; to sign in, open the profile once with Playwright, sign in, and close the window:

```bash
npx playwright open --user-data-dir ~/.harvest/sessions/claude  https://claude.ai
npx playwright open --user-data-dir ~/.harvest/sessions/chatgpt https://chatgpt.com
npx playwright open --user-data-dir ~/.harvest/sessions/gemini  https://gemini.google.com
```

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
| **Claude** | ☁️ Free | Complex code, deep analysis | Session in the profile above |
| **ChatGPT** | ☁️ Free | Creative writing, research | Session in the profile above |
| **Gemini** | ☁️ Free | Research, analysis | Session in the profile above |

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

Watch mode re-runs only when the tasks file has changed since the last run, and writes each run to a timestamped folder.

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

## Development

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Built with

TypeScript 7, Commander 15, Ollama JS 0.6, Playwright 1.66, yaml 2

## License

[MIT](LICENSE)

---

Built by [Deepak Singh Kandari](https://github.com/aptsalt)
