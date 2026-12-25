# harvest

Run a YAML file of AI tasks in one go. Harvest picks a model for each task: easy ones go to a local model (Ollama or LM Studio), harder ones to a Claude, ChatGPT or Gemini account through an automated browser.

![Terminal: harvest route showing the complexity, category and score behind each routing decision](docs/route.jpg)

The image shows output captured from a real `harvest route` run on the example tasks, with only Ollama available. The architecture review is rated beyond a local model, so with no browser account signed in it falls back to Ollama and says so.

**What to look at first**

- [`src/router.ts`](src/router.ts): the routing rules. They are keyword and length heuristics, not a trained classifier, and their accuracy has not been measured.
- [`src/runner.ts`](src/runner.ts): runs the batch. One failed task never stops the others.
- [`test/cli.test.ts`](test/cli.test.ts): drives the real CLI end to end against a stand-in Ollama server, so `npm test` needs no model or account.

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

1. **Estimate complexity**: simple, moderate, complex or frontier, from keywords and prompt length. File contents and `context` are not counted.
2. **Detect category**: code, creative, research, analysis, summarize, translate, extract or general, from the first keyword match.
3. **Score providers**: a provider below the task's complexity is dropped. The rest get points for category strengths, and local models get a large bonus on simple and moderate tasks.
4. **Pick the highest score**: if nothing qualifies, the first available provider is used.

So the category preferences in the diagram decide between browser accounts on harder tasks. A simple creative task still stays local.

A task with an explicit `model` never moves to another provider. If that provider is unavailable, the task fails.

## Quick start

Needs Node 22.12 or later (`.nvmrc` pins 26) and a running Ollama or LM Studio server.

```bash
git clone https://github.com/aptsalt/harvest.git
cd harvest
npm install
npx playwright install chromium    # only for the browser providers

ollama pull qwen2.5-coder          # or run LM Studio

npx tsx src/cli.ts init            # example tasks.yaml and config
npx tsx src/cli.ts providers
npx tsx src/cli.ts route tasks.yaml   # preview, sends nothing to a model
npx tsx src/cli.ts run tasks.yaml     # writes harvest-output/<date>/
```

The example tasks are self-contained. `run` writes one Markdown file per task plus `report.md`.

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
    prompt: "Review this architecture and explain the trade-offs."
    context: "docs/architecture.md"
    # → Routes to CLAUDE if signed in (rated frontier)

  - name: "Blog post"
    prompt: "Write a blog post about AI in customer support"
    model: chatgpt  # force specific provider
```

### Supported fields

| Field | Description |
|-------|-------------|
| `name` | Task name (used for output filename) |
| `prompt` | The prompt. Use `{{file:path}}` to inline file contents; a missing file fails the task |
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
  preferLocal: true             # local first (default)
  localMaxComplexity: moderate  # hardest task a local model may take (default)
```

## Watch mode

```bash
npx tsx src/cli.ts watch tasks.yaml                 # check every 10 minutes
npx tsx src/cli.ts watch tasks.yaml --interval 30
```

It runs once at start, then again only when the tasks file has changed. Each run gets its own timestamped folder.

## Stats

`npx tsx src/cli.ts stats` prints lifetime totals from `~/.harvest/stats.json`. "Cost saved" is a fixed guess per provider (0.02 to 0.08 USD a task, set in `src/providers/`), not a measured bill.

## Development

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Built with

TypeScript 7, Commander 15, Ollama JS 0.6, Playwright 1.66, yaml 2, Node test runner

## License

[MIT](LICENSE)

---

Built by [Deepak Singh Kandari](https://github.com/aptsalt)
