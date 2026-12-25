# IndusAI — Autonomous Multi-Agent Intelligence Platform

> **Beyond Chat. Think, Plan, Research and Execute.**

IndusAI is a full-stack AI platform built with **Next.js 16 (App Router)**, **Express.js (TypeScript)**, **MongoDB (Mongoose)**, and **LangGraph.js**. It combines a multimodal AI chat workspace (**Chat Mode**) with a centralized **Supervisor Multi-Agent Orchestrator**, an internal **A2A (Agent-to-Agent) Communication Protocol**, **8 specialized AI agents**, and real-time **Server-Sent Events (SSE)** execution streaming.

---

## Key Features

### 1. Multi-Agent Supervisor & A2A Protocol *(Phase 1 — Implemented & Tested)*
- **Centralized LangGraph.js Supervisor** (`/dashboard/supervisor`):
  - **Intent Router**: Classifies task complexity (`simple` / `moderate` / `complex`). Simple questions bypass multi-agent overhead to minimize latency and API quota usage.
  - **Task Planner & Dependency Graph**: Decomposes complex goals into subtasks with `dependsOn` relationships.
  - **Parallel Wave Executor**: Runs independent subtasks concurrently via `Promise.allSettled` and passes upstream context to downstream agents.
  - **Verification & Critic Agents**: Checks subtask completeness and triggers bounded retries (`MAX_RETRIES = 1`) before synthesizing a downloadable final Markdown report.
- **Internal A2A Communication Protocol** (`/api/a2a`):
  - Zod-validated `AgentMessage` schema (`task_request`, `task_result`, `assist_request`, `failure_report`, `verification`) with `correlationId`, priority, and token tracking.
  - Agent Card discovery registry (`GET /api/a2a`) and typed dispatch (`POST /api/a2a`).
  - `AgentBus` loop protection (`maxMessages`, `maxTokenBudget`, `timeoutMs`).
- **Checkpointing & Cancellation**:
  - `MemorySaver` + MongoDB `SupervisorRun` checkpoint persistence after every graph node.
  - Cancel running workflows via `POST /api/supervisor/cancel` (`AbortController`).
  - Reconnect to past/active runs via `?threadId=...`.

### 2. RAG, Long-Term Memory & Knowledge Graph *(Phase 2 — Implemented & Tested)*
- **RAG & Document Intelligence** (`/dashboard/knowledge`, `/api/knowledge`, `/api/knowledge/query`):
  - Upload `.pdf` (page-level extraction via `unpdf`), `.txt`, `.md`, `.csv`, `.json`, or code files (max 8 MB).
  - Overlapping chunking, zero-cost local hashed-ngram embeddings, **hybrid keyword + vector retrieval**, page-level citations with `score` (`kw`/`vec`), strict user-level isolation, and prompt-injection framing (`<untrusted_document_context>`).
- **Long-Term AI Memory** (`/dashboard/memory`, `/api/memory`):
  - Supports `semantic`, `episodic`, `preference`, and `project` memories with optional TTL expiration and enable/disable toggle.
  - Automatic secret blocker prevents storing passwords, API keys (`sk-`, `hf_`), tokens, or MongoDB URIs.
- **Deep Research Credibility Upgrade** (`lib/agent-tools/credibility.ts`):
  - Deterministic source credibility scoring (`high`/`medium`/`low` using DOI, venue, citation count, recency, and abstract) plus contradictory evidence detection.
- **AI Knowledge Graph** (`/dashboard/knowledge-graph`, `/api/knowledge-graph`):
  - Extracts real entities & relationships from Documents, Memories, Agent Runs, and Supervisor Runs into MongoDB (`GraphEntity`) with an interactive SVG explorer and search filter.

### 3. Security Hardening & Evaluation Dashboard *(Phase 6 — Implemented & Tested)*
- **Signed HTTP-Only Sessions** (`lib/security/security.ts`, `/api/auth/login`, `/api/auth/signup`, `/api/auth/logout`):
  - HMAC-SHA256 session cookies (`indus_session`, `HttpOnly`, `SameSite=Lax`, `Secure` in prod) verified with `timingSafeEqual`.
  - Zod input validation + sliding-window IP rate limiting on auth & Express AI routes.
  - IDOR protection & `ObjectId` validation on `/api/chats/[id]`.
  - Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `x-powered-by` disabled), configurable `CORS_ORIGIN`, SSRF URL guard, and secret redactor.
  - MongoDB `AuditLog` tracking auth & access-control events.
- **Real Evaluation & Observability Dashboard** (`/dashboard/eval`, `/api/eval`):
  - Aggregates live MongoDB execution logs (`AgentRun`, `SupervisorRun`, `KnowledgeDoc`, `Memory`, `GraphEntity`, `AuditLog`).
  - Displays success rate, retry rate, **Avg / P50 / P95 latency**, research credibility score, critic pass rate, Recharts tool breakdown chart, and security audit logs.

### 4. MCP Tool Registry, HITL Approvals & Data Analyst *(Phase 3 — Implemented & Tested)*
- **MCP Tool Registry** (`/api/mcp`, `lib/mcp/registry.ts`):
  - Separates `read-only` tools (`openalex_search`, `rag_hybrid_search`, `memory_read`, `data_profiler`) from `write` tools (`github_create_pr`, `gmail_send_email`, `calendar_create_event`, `workspace_delete_file`).
  - Honestly reports `ready` vs `awaiting_configuration` based on configured credentials.
- **Human-in-the-Loop Approvals** (`/dashboard/approvals`, `/api/approvals`, `Approval` model):
  - Any `write` MCP call automatically pauses in MongoDB (`status: 'pending'`) until explicitly approved or rejected (logged in `AuditLog`).
- **Real Data Analyst Workspace** (`/dashboard/data`, `/api/data-analyze`, `lib/data/analyzer.ts`):
  - Upload or paste real CSV/JSON datasets for deterministic profiling: missing values, duplicates, descriptive stats (`min`/`max`/`mean`/`median`/`stdDev`), **Pearson correlation matrix**, Recharts visualization, and JSON export.

### 5. Specialized AI Agents (Agent Mode)
- **Research & Assignment Agent *(LangGraph.js + Live SSE)*** — `planner → researcher → writer → critic` state graph with OpenAlex / Crossref paper retrieval, APA/MLA/IEEE/Harvard citations, quality audit, self-correction loops, and live **Agent Trace**.
- **Autonomous Exam Prep Agent** — Day-by-day study schedule, recall notes, flashcards, and MCQ quiz.
- **Step-by-Step Tutor Agent** — Socratic progressive hints, practice problems, and step-by-step solutions.
- **Deep Thesis & Literature Agent** — OpenAlex search, citation mapping, theme synthesis, and open research gaps.
- **Adaptive Note-Taking Agent** — Converts text or uploaded `.pdf`/`.txt`/`.md` into structured notes, concept maps, and flashcards.
- **AI Mock & Assessment Agent** — Timed syllabus-matched MCQ exam with instant grading and revision list.
- **AI Code & Software Agent** — Multi-file code generation (`build`) and root-cause debugging (`debug`).
- **Autonomous Schedule & Goal Planner** — Deadline-driven daily study blocks and milestones.

### 6. Chat Mode, Multimodal & Reliability
- **Multimodal Chat** (`POST /api/chat` on Express backend): Multi-turn history, vision/image attachments, Markdown + syntax-highlighted code blocks, and inline base64 history sanitization.
- **OpenRouter Multi-Model Fallback**: `nvidia/nemotron-3.5-super-vl:free` → `nvidia/nemotron-3.5-lightning:free` → `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` → `openrouter/free` with timeouts and empty-reply guards.
- **Image Generation**: Hugging Face Inference (`stabilityai/stable-diffusion-xl-base-1.0`) with automatic free **Pollinations** fallback, rendered inline in chat with a download button.
- **Live API Quota Monitor** (`/api/quota`): Real-time OpenRouter free daily quota pill (`remaining / 50`) and low/exhausted alert banners across Chat Mode, Agent Hub, Agent Workspace, and Supervisor Workspace.

---

## Architecture Diagrams

### Centralized Supervisor & Multi-Agent Flow

```mermaid
flowchart TD
    U["User Goal"] --> IR["Intent Router"]
    IR -- "simple" --> FAST["Direct Answer (Fast Bypass)"]
    FAST --> END1["Final Response"]

    IR -- "moderate / complex" --> PL["Supervisor Task Planner"]
    PL --> EX["Parallel Wave Executor (topological dependsOn)"]
    EX <-->|"Typed A2A AgentMessages + correlationId"| A1["Research / Literature / Code / Tutor / Exam Prep / Notes / Mock Exam / Schedule"]
    EX --> VER["Verification Agent"]
    VER --> CRIT["Critic Agent"]
    CRIT -- "incomplete (retries < 1)" --> EX
    CRIT -- "approved" --> OUT["Synthesized Report + MongoDB Checkpoint"]
```

### LangGraph Research Agent Flow

```mermaid
flowchart TD
    A["Topic + Citation Style + Target Words"] --> B["planner (0ms fast-path / LLM expansion on retry)"]
    B --> C["researcher (OpenAlex + Crossref parallel search)"]
    C --> D{"Enough unique papers (>= 4)?"}
    D -- "No (attempt < 2)" --> B
    D -- "Yes" --> E["writer (structured JSON draft with [S#] citations)"]
    E --> F["critic (word count, thesis & citation check)"]
    F --> G{"Passed quality gate?"}
    G -- "No (revision < 2)" --> E
    G -- "Yes" --> H["Formatted References + Saved AgentRun + Live Trace"]
```

---

## Engineering Highlight: 200s+ Timeout → ~9.8s Verified JSON

During live benchmarking of free OpenRouter models:
- Default `openrouter/free` routed to slow/rate-limited providers (`429`), and reasoning models spent `max_tokens` inside hidden chain-of-thought (`reasoning`), resulting in **200s+ timeouts** and **empty `content` replies**.
- **Fixes implemented**:
  1. Benchmarked available free models and passed `reasoning: { enabled: false }` on compatible endpoints.
  2. Implemented a **0ms heuristic first-pass planner** in the Research Agent (invoking the LLM planner only when OpenAlex returns `< 4` papers).
  3. Added a **multi-model fallback chain** across both Express Chat Mode and LangGraph agents.
  4. Sanitized prior `[IMAGE]data:image/...` base64 payloads from chat history before forwarding context to the LLM.
- **Result**: Cut single-pass generation from **28.7s empty reply / 200s+ timeout down to ~9.8s** with valid Zod-checked JSON.

---

## Tech Stack

- **Frontend**: Next.js 16 (App Router, Webpack build), React 19, TypeScript, Tailwind CSS v4, Shadcn/Radix UI, Framer Motion, GSAP, Recharts, `react-markdown`, `unpdf`.
- **AI & Orchestration**: LangGraph.js (`@langchain/langgraph`), LangChain (`@langchain/core`, `@langchain/openai`), Zod, OpenRouter API, Hugging Face Inference, Pollinations API, OpenAlex & Crossref APIs.
- **Backend**: Express.js, TypeScript, CORS, dotenv (`port 5001` default on macOS).
- **Database**: MongoDB Atlas + Mongoose (`User`, `Chat`, `AgentRun`, `SupervisorRun`, `ContactMessage`, `Waitlist`).

---

## Project Structure

```text
IndusAI-main/
├── backend/                          # Express.js + TypeScript API (port 5001)
│   └── src/
│       ├── index.ts                  # /api/health & /api/chat (fallback chain + history sanitizer)
│       ├── routes/imageRoutes.ts     # /generate-image
│       ├── controllers/imageController.ts
│       └── services/huggingfaceService.ts  # HF + Pollinations fallback
│
├── frontend/                         # Next.js 16 + React 19 App (port 3000)
│   ├── app/
│   │   ├── api/
│   │   │   ├── a2a/                  # GET Agent Cards, POST typed A2A message dispatch
│   │   │   ├── supervisor/           # stream (SSE), cancel, runs
│   │   │   ├── agent-tools/          # run, stream (SSE), runs CRUD, extract (PDF/text)
│   │   │   ├── auth/                 # login, signup (bcryptjs)
│   │   │   ├── chats/                # persistent chat CRUD
│   │   │   ├── quota/                # live OpenRouter key quota check
│   │   │   ├── user/profile/
│   │   │   ├── contact/ & waitlist/
│   │   │   └── generate-image/
│   │   └── dashboard/
│   │       ├── page.tsx              # Chat Mode + Agent Mode hub
│   │       ├── supervisor/page.tsx   # Live Multi-Agent Supervisor Workspace
│   │       └── agents/[tool]/        # Individual specialized agent workspaces
│   ├── components/
│   │   ├── ApiQuotaBadge.tsx         # Live quota pill & limit-exhausted banner
│   │   ├── agent/AgentDashboard.tsx
│   │   └── agent-tools/              # AgentWorkspace (Live SSE) & results (Agent Trace)
│   ├── lib/
│   │   ├── agents/
│   │   │   ├── a2a-protocol.ts       # AgentCard registry, Zod schemas & bounded AgentBus
│   │   │   ├── cancellation.ts       # AbortController registry by threadId
│   │   │   └── supervisor-graph.ts   # Centralized LangGraph.js Supervisor StateGraph
│   │   ├── agent-tools/
│   │   │   ├── config.ts
│   │   │   ├── research-graph.ts     # LangGraph.js Research StateGraph + streaming
│   │   │   └── server.ts             # OpenAlex/Crossref tools, citations & workflows
│   │   └── models/                   # User, Chat, AgentRun, SupervisorRun, ContactMessage, Waitlist
│   └── tests/
│       └── phase1-supervisor.test.ts # Automated unit tests (node --test)
│
├── IMPLEMENTATION_PLAN.md            # Phased platform roadmap
├── PROGRESS.md                       # Verified status tracker
└── ARCHITECTURE.md                   # System architecture notes
```

---

## API Overview

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `http://localhost:5001/api/health` | Express backend health check |
| `POST` | `http://localhost:5001/api/chat` | Multimodal AI chat with fallback chain |
| `POST` | `http://localhost:5001/generate-image` | Image generation (HF → Pollinations fallback) |
| `GET` | `/api/a2a` | A2A Agent Card discovery registry |
| `POST` | `/api/a2a` | Dispatch Zod-validated A2A message |
| `POST` | `/api/supervisor/stream` | SSE stream for Supervisor LangGraph run |
| `POST` | `/api/supervisor/cancel` | Cancel an active Supervisor workflow |
| `GET` | `/api/supervisor/runs` | List or fetch saved Supervisor runs |
| `POST` | `/api/agent-tools/stream` | SSE stream for Research LangGraph agent |
| `POST` | `/api/agent-tools/run` | Execute any specialized agent tool |
| `POST` | `/api/agent-tools/extract` | Extract text from PDF / TXT / MD uploads |
| `GET` | `/api/quota` | Live OpenRouter quota & limit status |
| `GET/POST/DELETE` | `/api/knowledge` | Upload, list, and delete RAG documents |
| `POST` | `/api/knowledge/query` | Hybrid keyword + vector RAG Q&A with page citations |
| `GET/POST/PATCH/DELETE` | `/api/memory` | Long-term AI memory CRUD with secret blocker |
| `GET/POST` | `/api/knowledge-graph` | Fetch or sync entity/relationship graph |
| `POST` | `/api/auth/logout` | Clear signed HTTP-only session cookie |
| `GET` | `/api/eval` | Real aggregated latency, success, credibility & audit metrics |
| `GET/POST` | `/api/mcp` | MCP tool registry health check & approval-gated write dispatch |
| `GET/PATCH` | `/api/approvals` | Human-in-the-Loop approval queue (approve/reject + AuditLog) |
| `POST` | `/api/data-analyze` | Real CSV/JSON profiling, stats & Pearson correlations |

---

## Local Setup

### 1. Environment Variables

Create **`backend/.env`**:
```env
NODE_ENV=development
PORT=5001
OPENROUTER_API_KEY=your_openrouter_api_key
HF_API_KEY=your_hf_api_key
CORS_ORIGIN=http://localhost:3000
# CHAT_MODEL=nvidia/nemotron-3.5-super-vl:free
```
*(Port `5001` avoids macOS AirPlay Receiver conflicts on port `5000`.)*

Create **`frontend/.env.local`**:
```env
NEXT_PUBLIC_API_URL=http://localhost:5001
NEXT_PUBLIC_APP_NAME=IndusAI
MONGODB_URI=your_mongodb_connection_string
OPENROUTER_API_KEY=your_openrouter_api_key
HF_API_KEY=your_hf_api_key
AGENT_TOOLS_MODEL=nvidia/nemotron-3.5-super-vl:free
# OPENALEX_API_KEY=optional_openalex_key
# AGENT_ENABLE_LLM_CRITIC=true
```

### 2. Install & Run

```bash
# Terminal 1 — Express Backend
cd backend && npm install && npm run dev

# Terminal 2 — Next.js Frontend + LangGraph Agents
cd frontend && npm install && npm run dev
```

Open `http://localhost:3000`, sign up / log in, and test:
- **Chat Mode** (text chat + image generation)
- **Agent Mode → Research & Assignment Agent** (Live SSE + `Agent trace` tab)
- **Agent Mode → Supervisor Multi-Agent** (`/dashboard/supervisor` — live task dependency graph + A2A Message Bus)

### 3. Build & Tests

```bash
# Backend build
cd backend && npm run build

# Frontend production build
cd frontend && npm run build

# Phase 1 + Phase 2 + Phase 3 + Phase 6 automated unit tests (Node 22+)
cd frontend && node --test tests/phase1-supervisor.test.ts tests/phase2-intelligence.test.ts tests/phase3-mcp-data.test.ts tests/phase6-security-eval.test.ts
```

---

## Project Documentation & Roadmap

- [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) — Full Phase 0–7 roadmap
- [PROGRESS.md](./PROGRESS.md) — Current implementation status of every feature
- [ARCHITECTURE.md](./ARCHITECTURE.md) — System architecture overview

### Current Limitations & Next Phases
- **OpenRouter Free Quota**: The free tier allows **50 requests/day** shared across Chat Mode, Agent Mode, Supervisor, and RAG Q&A (resets daily at UTC midnight / ~5:30 AM IST). A single complex Supervisor prompt can consume 4–7 calls. MongoDB, OpenAlex/Crossref, local RAG/Memory/Graph indexing, and Pollinations image fallback remain unaffected when OpenRouter hits `0/50`.
- **Upcoming phases**: Visual Agent Studio & Job Queue (Phase 4), Artifacts & Multimodal upgrades (Phase 5), Docker/CI/OpenAPI/Full E2E Suite (Phase 7).

## Security Notes
- Never commit `.env` or `.env.local` (already gitignored).
- Rotate API keys and database credentials before deploying publicly.

## License
MIT
