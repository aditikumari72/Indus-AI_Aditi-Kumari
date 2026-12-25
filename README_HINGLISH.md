# IndusAI — Poora Guide (Hinglish Mein, Zero Skip)

> **Beyond Chat. Think, Plan, Research and Execute.**

Yeh file is tarah likhi gayi hai ki **ek normal insaan, college friend, teammate, ya interviewer** — koi bhi padh kar poori tarah samajh jaaye ki **IndusAI kya hai, kaise chalta hai, aur iske andar ka har file/function kya kaam karta hai.**

*(Note: GitHub/recruiters ke liye English version [README.md](./README.md) mein already hai.)*

---

## 1. IndusAI Kya Hai? (Simple Bhasha Mein)

Normal AI chatbot (jaise sirf ek chat box) sirf tumhare sawal ka ek text jawab deta hai.  
**IndusAI** usse aage hai — yeh ek **Full-Stack AI + Multi-Agent Platform** hai jisme:

1. **Chat Mode** → Normal baat-cheet, coding help, photo samajhna (vision), aur **AI image banana** (jaise *"Create an image of cat"*).
2. **Agent Mode** → Alag-alag kaam ke liye **8 specialized AI Agents** (Research, Exam Prep, Tutor, Literature Review, Notes, Mock Test, Code, aur Schedule Planner).
3. **Supervisor Multi-Agent Mode** → Ek **Boss AI (Supervisor)** jo bada kaam dekh kar khud plan banata hai, alag-alag agents ko **ek saath (parallel)** kaam baantta hai, unke beech messages bhejta hai (**A2A Protocol**), result check karta hai (**Verifier + Critic**), aur final report bana kar deta hai.

---

## 2. Project Folder Structure (Kaunsi File Kahan Hai?)

```text
IndusAI-main/
├── backend/                              # Express.js + TypeScript Server (Port 5001)
│   ├── .env                              # Backend ke secret keys (GitHub pe nahi jaata)
│   └── src/
│       ├── index.ts                      # Main server: /api/health, /api/chat (fallback + sanitizer)
│       ├── routes/imageRoutes.ts         # POST /generate-image route
│       ├── controllers/imageController.ts# Image request handle karke base64/dataURL bhejta hai
│       └── services/huggingfaceService.ts# Hugging Face image gen + Pollinations free fallback
│
├── frontend/                             # Next.js 16 + React 19 + Tailwind CSS (Port 3000)
│   ├── .env.local                        # Frontend + Next.js API keys (GitHub pe nahi jaata)
│   ├── next.config.mjs                   # Server external packages config (LangChain/LangGraph/unpdf)
│   ├── app/
│   │   ├── dashboard/
│   │   │   ├── page.tsx                  # Main Dashboard: Chat Mode + Agent Mode switch
│   │   │   ├── supervisor/page.tsx       # Supervisor Multi-Agent Live Workspace
│   │   │   └── agents/[tool]/page.tsx    # 8 alag agents ke workspace pages
│   │   └── api/
│   │       ├── auth/login/route.ts       # User Login (bcryptjs verify)
│   │       ├── auth/signup/route.ts      # User Signup (bcryptjs hash + profession)
│   │       ├── user/profile/route.ts     # Profile dekhna/update karna
│   │       ├── chats/route.ts            # User ke chats list/create
│   │       ├── chats/[id]/route.ts       # Single chat load/save/rename/delete
│   │       ├── generate-image/route.ts   # Next.js side image route (HF)
│   │       ├── quota/route.ts            # Live OpenRouter API quota checker
│   │       ├── contact/route.ts          # Contact form save
│   │       ├── waitlist/route.ts         # Waitlist signup save
│   │       ├── a2a/route.ts              # Agent-to-Agent discovery (GET) + message dispatch (POST)
│   │       ├── supervisor/
│   │       │   ├── stream/route.ts       # Supervisor ka Live SSE streaming endpoint
│   │       │   ├── cancel/route.ts       # Running Supervisor kaam ko beech mein rokna
│   │       │   └── runs/route.ts         # Saved Supervisor runs ki history/reconnect
│   │       └── agent-tools/
│   │           ├── run/route.ts          # Normal agent tools chalana (JSON response)
│   │           ├── stream/route.ts       # Research Agent ka Live SSE stream endpoint
│   │           ├── extract/route.ts      # PDF / TXT / MD / Code file se text nikalna
│   │           ├── runs/route.ts         # Agent history list karna
│   │           └── runs/[id]/route.ts    # Single run load / progress save / delete
│   ├── components/
│   │   ├── ApiQuotaBadge.tsx             # Top bar quota pill + limit khatam hone ka warning banner
│   │   ├── agent/AgentDashboard.tsx      # Student Agent Mode home screen (8 cards + Supervisor bar)
│   │   └── agent-tools/
│   │       ├── AgentWorkspace.tsx        # Agent form, history sidebar, Live SSE console
│   │       └── results.tsx               # Har agent ka result UI (incl. Research ka Agent Trace tab)
│   ├── lib/
│   │   ├── mongodb.ts                    # MongoDB connection helper (cached connection)
│   │   ├── professions.ts                # Professions list (student, doctor, engineer, teacher, business)
│   │   ├── models/                       # MongoDB Tables (Schemas)
│   │   │   ├── User.ts
│   │   │   ├── Chat.ts
│   │   │   ├── AgentRun.ts
│   │   │   ├── SupervisorRun.ts
│   │   │   ├── ContactMessage.ts
│   │   │   └── Waitlist.ts
│   │   ├── agents/                       # Multi-Agent Core (Phase 1)
│   │   │   ├── a2a-protocol.ts           # AgentMessage schema, Agent Cards, AgentBus (loop guard)
│   │   │   ├── cancellation.ts           # Active AbortController registry
│   │   │   └── supervisor-graph.ts       # LangGraph Supervisor StateGraph
│   │   └── agent-tools/                  # 8 Specialized Agents Core
│   │       ├── config.ts                 # UI form fields, steps, examples (client-safe)
│   │       ├── research-graph.ts         # LangGraph Research Agent + live streaming
│   │       └── server.ts                 # OpenAlex/Crossref tool, citations, autoSchedule, runAgentTool
│   └── tests/
│       └── phase1-supervisor.test.ts     # Automated unit tests (node --test)
│
├── README.md                             # Professional English README
├── README_HINGLISH.md                    # Yeh complete Hinglish guide
├── IMPLEMENTATION_PLAN.md                # Phase 0 se Phase 7 ka poora roadmap
├── PROGRESS.md                           # Kaunse features complete & tested hain
└── ARCHITECTURE.md                       # System architecture summary
```

---

## 3. Kaise Start Karein? (Step-by-Step Setup)

### Step 1: Zaroori Cheezein
- **Node.js 18+** (recommended 20/22+)
- **MongoDB Atlas** free cluster (`cloud.mongodb.com`)
- **OpenRouter API Key** (`openrouter.ai/keys` — free tier: 50 requests/day)
- *(Optional)* **Hugging Face Token** (`HF_API_KEY`) — agar na bhi ho toh image fallback Pollinations se free chalega.

### Step 2: Dono `.env` Files Banao
*(Alag-alag kyun? Kyunki Express backend `backend/.env` padhta hai aur Next.js `frontend/.env.local` padhta hai.)*

**`backend/.env`**
```env
NODE_ENV=development
PORT=5001
OPENROUTER_API_KEY=apni_openrouter_key_yahan
HF_API_KEY=apni_hf_key_yahan
CORS_ORIGIN=http://localhost:3000
# Optional: CHAT_MODEL=nvidia/nemotron-3.5-super-vl:free
```
*(Port `5001` isliye rakha hai kyunki Mac pe port `5000` AirPlay Receiver use karta hai.)*

**`frontend/.env.local`**
```env
NEXT_PUBLIC_API_URL=http://localhost:5001
NEXT_PUBLIC_APP_NAME=IndusAI
MONGODB_URI=apni_mongodb_connection_string_yahan
OPENROUTER_API_KEY=apni_openrouter_key_yahan
HF_API_KEY=apni_hf_key_yahan
AGENT_TOOLS_MODEL=nvidia/nemotron-3.5-super-vl:free
# Optional:
# OPENALEX_API_KEY=apni_openalex_key
# AGENT_ENABLE_LLM_CRITIC=true
```

### Step 3: Dependencies Install Karke Chalao
Do alag terminals kholo:

```bash
# Terminal 1 — Backend (port 5001)
cd backend
npm install
npm run dev
```

```bash
# Terminal 2 — Frontend + LangGraph Agents (port 3000)
cd frontend
npm install
npm run dev
```

Ab browser mein kholo: **`http://localhost:3000`**

---

## 4. Poora System Kaise Kaam Karta Hai? (Simple Diagram)

```mermaid
flowchart LR
    U["User Browser (Next.js UI)"]
    U -->|"Chat & Image Gen"| EXP["Express Backend (:5001)"]
    EXP -->|"Fallback Chain"| OR["OpenRouter AI"]
    EXP -->|"HF -> Pollinations"| IMG["Image Generator"]

    U -->|"Research Agent (SSE)"| RES["LangGraph Research Graph"]
    U -->|"Complex Goal (SSE)"| SUP["LangGraph Supervisor Graph"]
    SUP <-->|"A2A AgentBus"| A2A["8 Specialized Agents"]
    RES --> OA["OpenAlex / Crossref API"]
    SUP --> DB[("MongoDB Atlas")]
    U -->|"Auth / Chats / Quota"| API["Next.js API Routes"]
    API --> DB
```

---

## 5. Har Module Aur Har Function Ka Kaam (Zero Skip)

### A. Express Backend (`backend/src/`)

| File | Function / Route | Kya Kaam Karta Hai (Simple Explanation) |
|---|---|---|
| `index.ts` | `GET /` | Batata hai ki backend zinda hai (`IndusAI Backend is Live!`). |
| `index.ts` | `GET /api/health` | Health check JSON deta hai (`status: "ok"`). |
| `index.ts` | `POST /api/chat` | User message + images + last 10 messages ki history leta hai. Identity questions (`who made you`, `hi`) ka instant reply deta hai. **History sanitizer**: agar pichle message mein `[IMAGE]data:image/...` (50KB base64) hai toh use `"[Generated an image for the user]"` mein badal deta hai taaki LLM choke na ho. Phir **fallback chain** (`nemotron-3.5-super-vl:free` → `lightning` → `nano` → `openrouter/free`) try karta hai (`reasoning: { enabled: false }`, 30s timeout, empty-reply check). Limit khatam hone par clear `429 / API Limit Reached` message deta hai. |
| `imageRoutes.ts` | `POST /generate-image` | ImageController ko call karta hai. |
| `imageController.ts` | `ImageController.generateImage()` | Prompt check karke `HuggingFaceService.generateImage(prompt)` chalata hai aur `imageUrl` (`data:image/png;base64,...`) return karta hai. |
| `huggingfaceService.ts` | `HuggingFaceService.generateImage()` | Pehle Hugging Face (`stabilityai/stable-diffusion-xl-base-1.0`) try karta hai. Agar HF billing/card/provider error de, toh automatically free **`image.pollinations.ai`** se image laakar Base64 mein return karta hai. |

---

### B. Frontend Chat Mode (`frontend/app/dashboard/page.tsx`)

- **Text Chat**: `POST http://localhost:5001/api/chat` call karke response dikhata hai aur MongoDB (`/api/chats/[id]`) mein save karta hai.
- **Image Generation**: Prompt mein image request hone par `POST http://localhost:5001/generate-image` call karta hai, `"[IMAGE]" + data.imageUrl` save karta hai, aur render karte time `<img>` tag + **Download image** button dikhata hai.
- **Extra UI Features**: Chat search, rename, pin, archive, delete, read-aloud, copy, regenerate, image paste/upload, aur **Live Quota Pill** (`triggerQuotaRefresh()` har reply ke baad call hota hai).

---

### C. Live API Quota Monitor (`frontend/app/api/quota/route.ts` + `ApiQuotaBadge.tsx`)

| Function / Component | Kaam |
|---|---|
| `GET /api/quota` | OpenRouter ke `/api/v1/key` endpoint se live `used`, `limit`, `remaining` (e.g. `47/50 used, 3 left`) laata hai. |
| `useApiQuota()` | React hook jo mount pe aur `indus:quota-refresh` event pe quota refresh karta hai. |
| `triggerQuotaRefresh()` | Har chat ya agent run ke baad global event fire karta hai taaki top bar ka number turant update ho. |
| `<ApiQuotaPill />` | Top bar mein compact badge dikhata hai: normal (`X/50 free left`), amber warning (`<= 10`), ya red (`Limit 0/50`). |
| `<ApiQuotaBanner />` | Limit low ya khatam hone par page ke top pe clear warning banner dikhata hai. |

---

### D. Centralized Supervisor Multi-Agent (`frontend/lib/agents/supervisor-graph.ts`)

Yeh **Boss Agent** hai jo `/dashboard/supervisor` pe chalta hai.

**Graph Flow**:  
`START → intent_router → (simple ? direct_answer : planner → executor → verifier → critic → [retry ya END])`

| Function / Node | Kya Kaam Karta Hai |
|---|---|
| `classifyGoalComplexity(goal)` | Goal ki complexity nikalta hai: chhota general sawal (`"What is binary search?"`) → `simple` (direct fast-bypass, kam time & API cost); bada multi-step goal → `complex`. |
| `callOpenRouter(opts)` | LangChain `ChatOpenAI` ke through OpenRouter call karta hai fallback models + `reasoning: { enabled: false }` + `AbortSignal` cancel support ke saath. |
| `intentRouterNode()` | `classifyGoalComplexity()` chala kar A2A bus pe message bhejta hai aur checkpoint save karta hai. |
| `directAnswerNode()` | Simple sawalon ka seedha fast reply deta hai bina 4 agents chalaye. |
| `plannerNode()` | LLM se goal ko **1–4 subtasks** mein todta hai aur har subtask ke liye `agent` aur `dependsOn` list banata hai. Agar LLM fail ho toh `fallbackPlan()` keywords se safe plan bana deta hai. |
| `executorNode()` | **Topological waves** mein kaam chalata hai — jin subtasks ka `dependsOn` poora hai woh **ek saath parallel (`Promise.all`)** chalte hain! Upstream agent ka output downstream agent ko `context` ke roop mein milta hai. Har step se pehle cancel signal check hota hai. |
| `buildToolInput()` | Har specialized agent (`research`, `code`, `tutor`, etc.) ke liye sahi input object banata hai. |
| `summarizeToolOutput()` | Agent ke output ka short readable summary banata hai (UI & downstream agents ke liye). |
| `verifierNode()` | Check karta hai ki saare subtasks pass hue ya nahi aur research draft empty toh nahi. Result A2A bus pe `critic` ko bhejta hai. |
| `criticNode()` | Overall score nikalta hai. Agar koi subtask fail hai aur `retries < 1`, toh wapas `executor` ko **bounded retry** pe bhejta hai. Warna sabhi agents ke outputs ko jod kar **Final Synthesized Markdown Report** banata hai. |
| `runSupervisorGraph(input)` | Poora LangGraph `MemorySaver` checkpointer ke saath execute karta hai, live SSE events emit karta hai, aur har node pe MongoDB checkpoint update karta hai. |

---

### E. Internal A2A Protocol (`frontend/lib/agents/a2a-protocol.ts` + `/api/a2a`)

| Item | Kaam |
|---|---|
| `AgentMessageSchema` | Zod schema jo har agent-to-agent message ko validate karta hai (`id`, `correlationId`, `fromAgent`, `toAgent`, `type`, `taskId`, `payload`, `priority`, `estimatedTokens`, `timestamp`). |
| `A2A_AGENT_CARDS` | Har agent ka "ID card" (capabilities, accepted message types, endpoint). `GET /api/a2a` se discover hota hai. |
| `AgentBus` | Internal message bus jo **infinite loop rokta hai** via `maxMessages` (32), `maxTokenBudget` (30,000), aur `timeoutMs` (180s). Limit cross hone pe `A2ABudgetError` throw karta hai. |
| `POST /api/a2a` | External/internal typed `AgentMessage` ko validate karke sahi specialized agent ko dispatch karta hai aur `task_result` ya `failure_report` wapas bhejta hai. |

---

### F. Cancellation Registry (`frontend/lib/agents/cancellation.ts` + `/api/supervisor/cancel`)

| Function | Kaam |
|---|---|
| `registerActiveRun(threadId)` | Running Supervisor workflow ke liye `AbortController` store karta hai. |
| `cancelActiveRun(threadId, reason)` | User **Cancel** dabaye toh signal abort karke workflow turant rokta hai. |
| `unregisterActiveRun(threadId)` | Run khatam hone par memory cleanup karta hai. |

---

### G. Research Agent — LangGraph.js (`frontend/lib/agent-tools/research-graph.ts`)

**Graph Flow**:  
`START → planner → researcher → (papers < 4 ? planner : writer) → critic → (issues ? writer : END)`

| Function / Node | Kya Kaam Karta Hai |
|---|---|
| `createLLM()` | LangChain `ChatOpenAI` banata hai OpenRouter pe, **`reasoning: { enabled: false }`** ke saath (taaki free reasoning models 200s hang na hon). |
| `invokeJson()` | Structured JSON maangta hai, `extractJson()` se parse karta hai, Zod se validate karta hai, aur fail hone par fallback models try karta hai. |
| `plannerNode()` | **First pass (0ms fast-path)**: topic se instant keywords nikalta hai. **Retry pass**: agar OpenAlex se `< 4` papers mile, toh LLM se broader queries banwata hai. |
| `researcherNode()` | Saari queries parallel mein `searchPapers()` tool pe chala kar duplicate papers hatata hai. |
| `writerNode()` | Verified papers ke `[S1]..[S8]` markers ke saath title, thesis, outline, draft, aur quality audit likhta hai. |
| `criticNode()` | Word count, thesis presence, invalid/hallucinated `[S#]` markers, aur missing citations check karta hai. Galti milne pe wapas `writer` ko bhejta hai (max 2 passes). |
| `runResearchGraph(input, onEvent)` | Native `researchGraph.stream(..., { streamMode: 'updates' })` se live SSE events bhejta hai, citations ko chosen style (`APA/MLA/IEEE/Harvard`) mein format karta hai, aur `agentTrace` + `graphMeta` return karta hai. |

---

### H. 8 Specialized Agent Tools & Helpers (`frontend/lib/agent-tools/server.ts`)

#### Helper Functions
| Function | Kaam |
|---|---|
| `callLLM()` | OpenRouter chat completion call with 3 retries & timeout. |
| `extractJson()` | LLM ke reply se `<think>` tags aur markdown fences hata kar JSON extract/repair karta hai. |
| `askJson()` | `callLLM()` + `extractJson()` + Zod validation + retry loop. |
| `parseFileBlocks()` | Code agent ke reply se `=== FILE: path ===` code blocks alag-alag files mein todta hai. |
| `searchPapers()` | **OpenAlex** API se real research papers laata hai; fail hone par **Crossref** fallback use karta hai. |
| `formatReference()` | Real paper metadata se `APA`, `MLA`, `IEEE`, ya `Harvard` reference list banata hai. |
| `inText()` | `[S1]` markers ko proper in-text citation (e.g., `(Smith et al., 2024)` ya `[1]`) mein badalta hai. |
| `autoSchedule()` | Deadlines, priority, free hours aur rest day ke hisaab se deterministic daily study blocks banata hai. |

#### 8 Tools (`runAgentTool(tool, input)`)
1. **`exam-prep`** → Syllabus se day-wise plan + active-recall notes + flashcards + MCQ quiz (2 parallel calls).
2. **`tutor`** → Socratic tutor: diagnosis, concepts, 3–5 progressive hints, 2 practice questions, full solution.
3. **`research`** → LangGraph `runResearchGraph()` ko call karta hai (cited report + live trace).
4. **`literature`** → OpenAlex se 5–20 papers + citation graph links + themes + open research gaps.
5. **`notes`** → Lecture/PDF text ko concise/detailed/exam-focused notes, concept map, aur flashcards mein badalta hai.
6. **`mock-exam`** → Timed MCQ exam + explanations + topic-wise revision.
7. **`code`** → **Build** (plan + multi-file code) ya **Debug** (root cause + fixed code).
8. **`schedule`** → `autoSchedule()` + LLM milestones & daily habits.

---

### I. Database Models (`frontend/lib/models/`)

| Model | Kya Save Karta Hai |
|---|---|
| `User` | `name`, `email`, `password` (bcrypt hashed), `profession`, `specialization`, `phone`, `country`, `profilePic`, `themeColor`. |
| `Chat` | `userId`, `name`, `messages[]` (`role`, `content`, `image`, `images`). |
| `AgentRun` | `userId`, `tool`, `title`, `input`, `output` (incl. `agentTrace`), `state` (checked tasks / quiz answers / revealed hints), `model`. |
| `SupervisorRun` | `threadId`, `correlationId`, `userId`, `goal`, `intent`, `complexity`, `status`, `plan`, `a2aMessages`, `agentResults`, `verification`, `critique`, `finalOutput`, `checkpoint`, `metrics`. |
| `ContactMessage` | Contact form submissions. |
| `Waitlist` | Waitlist signups. |

---

## 5B. Phase 2 Features (RAG, Long-Term Memory, Credibility, Knowledge Graph)

| Feature | Files | Kya Kaam Karta Hai |
|---|---|---|
| **RAG & Document Intelligence** | `lib/rag/rag-engine.ts`, `lib/models/KnowledgeDoc.ts`, `/api/knowledge`, `/api/knowledge/query`, `/dashboard/knowledge` | PDF (page-by-page), TXT, MD, CSV, JSON, code upload karke overlapping chunks + local hashed-ngram embeddings banata hai. **Hybrid keyword + vector search** se relevant passages nikal kar **page-level citations** ke saath answer deta hai. Prompt-injection safety ke liye `<untrusted_document_context>` wrapper lagta hai. |
| **Long-Term AI Memory** | `lib/memory/memory-store.ts`, `lib/models/Memory.ts`, `/api/memory`, `/dashboard/memory` | `semantic`, `episodic`, `preference`, `project` memories store/search/delete karta hai (ON/OFF toggle + optional expiry ke saath). **Secret blocker** passwords, `sk-`, `hf_`, tokens, aur MongoDB URIs ko save hone se rokta hai. |
| **Deep Research Credibility Upgrade** | `lib/agent-tools/credibility.ts`, `lib/agent-tools/research-graph.ts` | Har paper ko deterministic credibility score (`high`/`medium`/`low`: DOI, venue, citations, recency, abstract) deta hai aur contradictory evidence detect karta hai. |
| **AI Knowledge Graph** | `lib/knowledge-graph/graph-builder.ts`, `lib/models/GraphEntity.ts`, `/api/knowledge-graph`, `/dashboard/knowledge-graph` | User ke real Documents, Memories, Agent Runs, aur Supervisor Runs se entities aur relationships nikal kar interactive SVG graph mein dikhata hai (**Sync from My Data** button). |

---

## 5C. Phase 6 Features (Security Hardening + Real Evaluation Dashboard)

| Feature | Files | Kya Kaam Karta Hai |
|---|---|---|
| **Signed HTTP-Only Sessions** | `lib/security/security.ts`, `/api/auth/login`, `/api/auth/signup`, `/api/auth/logout` | HMAC-SHA256 signed `indus_session` cookie (`HttpOnly`, `SameSite=Lax`, `timingSafeEqual` verify), Zod validation, aur auth rate limiting. |
| **IDOR & Backend Security** | `/api/chats/[id]/route.ts`, `backend/src/index.ts`, `lib/models/AuditLog.ts` | Chat ownership check + `ObjectId` validation, Express security headers (`nosniff`, `DENY`, `Referrer-Policy`), configurable `CORS_ORIGIN`, 60 req/min AI rate limiter, SSRF URL guard, secret redactor, aur MongoDB `AuditLog`. |
| **Real Evaluation Dashboard** | `lib/eval/metrics.ts`, `/api/eval`, `/dashboard/eval` | Sidebar **Progress Tracker** se khulta hai. Real MongoDB data se Agent Runs, Supervisor Success/Retry %, **Avg/P50/P95 Latency**, Research Credibility Score, Critic Pass %, Recharts Tool Breakdown Chart, aur Security Audit Logs dikhata hai. |

---

## 5D. Phase 3 Features (MCP Registry, HITL Approvals, Data Analyst)

| Feature | Files | Kya Kaam Karta Hai |
|---|---|---|
| **MCP Tool Registry** | `lib/mcp/registry.ts`, `/api/mcp` | `read-only` aur `write` tools ko alag rakhta hai. External integrations ke missing credentials clearly `config needed` dikhata hai. |
| **Human-in-the-Loop Approvals** | `lib/models/Approval.ts`, `/api/approvals`, `/dashboard/approvals` | Sidebar **Assignments** se khulta hai. Write actions pehle MongoDB mein `pending` pause hoti hain; Approve/Reject `AuditLog` mein record hota hai. |
| **Data Analyst Workspace** | `lib/data/analyzer.ts`, `/api/data-analyze`, `/dashboard/data` | Sidebar **Study Hub** se khulta hai. Real CSV/JSON pe missing values, duplicate rows, `mean`/`median`/`stdDev`, **Pearson correlation**, Recharts chart, aur JSON export deta hai. |

---

## 6. Real Examples (Kya Daalne Pe Kya Milega?)

### Example 1: Chat Mode (Normal Question)
- **Input**: `"Explain recursion in 2 lines with a Python example"`
- **Result**: Syntax-highlighted code block + simple explanation, saved in MongoDB.

### Example 2: Chat Mode (Image Generation)
- **Input**: `"Create an image of cat"`
- **Result**: Express backend HF try karta hai → billing error hone pe Pollinations fallback se 768×768 image banata hai → chat mein proper photo + **Download image** button dikhta hai.

### Example 3: Agent Mode → Research Agent (Live SSE)
- **Input**: Topic: `"Impact of AI on healthcare"`, Type: `Essay`, Style: `APA 7`, Words: `500`
- **Live Console pe dikhega**:
  1. `1. planner` (`ok`, `0.0s`) — Fast-planned search queries
  2. `2. researcher` (`ok`, `1.x s`) — OpenAlex se real papers fetch
  3. `3. writer` (`ok`, `~9s`) — Cited draft ready
  4. `4. critic` (`ok`, `0.0s`) — Word count & citations verified
- **Output Tabs**: `Draft`, `Outline`, `Sources & references` (real DOI links), `Quality audit`, aur **`Agent trace`**.

### Example 4: Supervisor Mode (Multi-Agent Collaboration)
- **Simple Input**: `"What is binary search?"` → Intent Router `simple` bol kar seedha **fast bypass** reply deta hai (extra agents skip).
- **Complex Input**: `"Research the impact of AI in healthcare with APA citations and build a Python patient risk scorer script"`
  - `intent_router` → `complex`
  - `planner` → 2 subtasks banata hai: `t1 (research)` aur `t2 (code)`
  - `executor` → **dono ko parallel** chalata hai (`Promise.all`)
  - **A2A Message Bus** → live dikhta hai: `supervisor → research`, `supervisor → code`, `verifier → critic`
  - `verifier` + `critic` → completeness check → final combined Markdown report (downloadable `.md`).

---

## 7. Build & Automated Tests

```bash
# Backend build (TypeScript compile)
cd backend && npm run build

# Frontend production build (Webpack)
cd frontend && npm run build

# Phase 1 + Phase 2 + Phase 3 + Phase 6 automated unit tests (Node 22+)
cd frontend && node --test tests/phase1-supervisor.test.ts tests/phase2-intelligence.test.ts tests/phase3-mcp-data.test.ts tests/phase6-security-eval.test.ts
```

**Test file (`phase1-supervisor.test.ts`) kya test karti hai?**
1. A2A Agent Card registry check
2. `AgentBus` correlationId + Zod schema validation + token tracking
3. `maxMessages` infinite-loop guard (`A2ABudgetError`)
4. `maxTokenBudget` guard (`A2ABudgetError`)
5. Cancellation registry (`registerActiveRun` → `cancelActiveRun` → signal aborted)

---

## 8. Common Problems & Solutions

| Problem | Wajah | Solution |
|---|---|---|
| `EADDRINUSE :::5000` | Mac pe AirPlay port 5000 use karta hai | `backend/.env` mein `PORT=5001` aur `frontend/.env.local` mein `NEXT_PUBLIC_API_URL=http://localhost:5001` rakho. |
| `429 / API Limit Reached` | OpenRouter free key ki **50 requests/day** khatam ho gayi (Chat + Agent + Supervisor + RAG Q&A sab share karte hain; 1 Supervisor prompt = 4–7 calls!) | Top bar quota pill check karo. UTC midnight (~5:30 AM IST) pe reset hoti hai, ya fresh key lagao. MongoDB, OpenAlex, Pollinations, aur local RAG/Memory/Graph indexing unaffected rehte hain. |
| `503 Provider returned error` | Koi free provider busy hai | Already fixed — multi-model fallback automatically next model try karta hai. |
| `200s+ Timeout / Empty reply` | Free reasoning models thinking mein tokens khatam kar dete hain | Already fixed — `reasoning: { enabled: false }` + `nemotron-3.5-super-vl:free` default (~9.8s). |
| Image auth error (`fal-ai/fast-sdxl`) | HF free tier card verification maangta hai | Already fixed — automatic Pollinations free fallback chal jaata hai. |
| `[IMAGE]data:image/...` raw text dikha | Purane dashboard render bug | Already fixed — ab proper `<img>` + Download button render hota hai. |
| `env` change ke baad kaam nahi kiya | `nodemon` `.env` change pe restart nahi hota | Terminal mein `Ctrl+C` dabao aur `npm run dev` dobara chalao. |

---

## 9. Roadmap (Kya Ban Chuka Hai & Kya Aage Aayega)

- **Done (Existing + Phase 0 + Phase 1 + Phase 2 + Phase 3 + Phase 6)**: Chat Mode, Image Gen + Fallback, 8 Student Agents, LangGraph Research Agent + Live SSE + Credibility Scoring, Live Quota Monitor, Centralized Supervisor Multi-Agent, A2A Protocol + `/api/a2a`, Checkpointing & Cancellation, RAG & Document Intelligence, Long-Term AI Memory, AI Knowledge Graph, MCP Tool Registry + HITL Approvals, Real Data Analyst Workspace, Security Hardening, Real Evaluation Dashboard, **19/19 Automated Unit Tests**.
- **Next Phases**:
  - **Phase 4**: No-Code Agent Studio (React Flow → LangGraph), Redis/BullMQ Background Jobs, Dynamic Model Router.
  - **Phase 5**: Multi-format Artifacts (PDF/DOCX/PPTX/XLSX/ZIP), Voice/TTS, Advanced Chat.
  - **Phase 7**: Docker, GitHub Actions CI, OpenAPI/Swagger Docs, Full E2E Test Suite.

---

## 10. Security Reminder (Important!)
- `.env` aur `.env.local` files **kabhi GitHub pe push mat karna** (yeh `.gitignore` mein already protected hain).
- Agar kabhi koi password ya API key kisi chat ya screenshot mein share ho jaaye, toh demo ke baad use **rotate (delete + recreate)** zaroor kar lena.
