// Server-only LangGraph.js Research Agent.
// Graph: START -> planner -> researcher -> (enough papers? -> writer : planner) -> critic -> (passed? -> END : writer)
import { StateGraph, Annotation, START, END } from '@langchain/langgraph'
import { ChatOpenAI } from '@langchain/openai'
import { SystemMessage, HumanMessage } from '@langchain/core/messages'
import { z } from 'zod'
import {
    AgentError,
    extractJson,
    formatReference,
    inText,
    searchPapers,
    type Paper,
} from './server'
import { detectContradictionSignals, scorePaperCredibility } from './credibility'

export type AgentTraceStep = {
    node: 'planner' | 'researcher' | 'writer' | 'critic'
    status: 'ok' | 'retry' | 'warn'
    summary: string
    detail?: string
    durationMs: number
    timestamp: string
}

export type ResearchGraphInput = {
    topic: string
    type: string
    citationStyle: 'APA' | 'MLA' | 'IEEE' | 'Harvard'
    words: number
    level: string
    instructions?: string
}

type OutlineItem = { heading: string; points: string[] }
type DraftSection = { heading: string; content: string }
type AuditItem = { check: string; status: string; note: string }

const MAX_RESEARCH_ATTEMPTS = 2
const MAX_REVISION_ATTEMPTS = 2
const MIN_PAPERS_TARGET = 4

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1'
const DEFAULT_MODEL = process.env.AGENT_TOOLS_MODEL || 'nvidia/nemotron-3.5-super-vl:free'
const FALLBACK_MODELS = Array.from(new Set([
    DEFAULT_MODEL,
    'nvidia/nemotron-3.5-super-vl:free',
    'nvidia/nemotron-3.5-lightning:free',
    'openrouter/free',
]))

const LEVEL_TEXT: Record<string, string> = {
    school: 'a school student (Class 9-12)',
    undergraduate: 'an undergraduate student',
    postgraduate: 'a postgraduate student',
    competitive: 'a student preparing for a competitive exam in India',
}

const str = (d = '') => z.preprocess(v => (v == null ? d : typeof v === 'string' ? v : String(v)), z.string())
const arr = <T extends z.ZodTypeAny>(item: T) => z.preprocess(v => (Array.isArray(v) ? v : []), z.array(item))
const strArr = arr(str())

const PlannerSchema = z.object({
    queries: strArr,
    focus: str(),
})

const DraftSchema = z.object({
    title: str(),
    thesis: str(),
    outline: arr(z.object({ heading: str(), points: strArr })),
    draft: arr(z.object({ heading: str(), content: str() })),
    audit: arr(z.object({ check: str(), status: str('pass'), note: str() })),
})

const CriticSchema = z.object({
    passed: z.boolean().default(true),
    feedback: str(),
    issues: strArr,
})

/* ───────────────────────── LangGraph State ───────────────────────── */

const ResearchState = Annotation.Root({
    topic: Annotation<string>(),
    type: Annotation<string>(),
    citationStyle: Annotation<'APA' | 'MLA' | 'IEEE' | 'Harvard'>(),
    words: Annotation<number>(),
    level: Annotation<string>(),
    instructions: Annotation<string>(),

    queries: Annotation<string[]>({
        reducer: (_prev, next) => next,
        default: () => [],
    }),
    papers: Annotation<Paper[]>({
        reducer: (prev, next) => {
            const map = new Map<string, Paper>()
            for (const p of [...prev, ...next]) {
                const key = (p.doi || p.id || p.title).toLowerCase().trim()
                if (key && !map.has(key)) map.set(key, p)
            }
            return Array.from(map.values()).slice(0, 14)
        },
        default: () => [],
    }),
    researchAttempts: Annotation<number>({
        reducer: (_prev, next) => next,
        default: () => 0,
    }),

    title: Annotation<string>({ reducer: (_prev, next) => next, default: () => '' }),
    thesis: Annotation<string>({ reducer: (_prev, next) => next, default: () => '' }),
    outline: Annotation<OutlineItem[]>({ reducer: (_prev, next) => next, default: () => [] }),
    draft: Annotation<DraftSection[]>({ reducer: (_prev, next) => next, default: () => [] }),
    audit: Annotation<AuditItem[]>({ reducer: (_prev, next) => next, default: () => [] }),

    critiquePassed: Annotation<boolean>({ reducer: (_prev, next) => next, default: () => false }),
    critiqueFeedback: Annotation<string>({ reducer: (_prev, next) => next, default: () => '' }),
    revisionAttempts: Annotation<number>({ reducer: (_prev, next) => next, default: () => 0 }),

    model: Annotation<string>({ reducer: (_prev, next) => next, default: () => DEFAULT_MODEL }),
    trace: Annotation<AgentTraceStep[]>({
        reducer: (prev, next) => [...prev, ...next],
        default: () => [],
    }),
})

/* ───────────────────────── LLM Helper (LangChain ChatOpenAI via OpenRouter) ───────────────────────── */

function createLLM(model: string, maxTokens: number, temperature = 0.35, timeoutMs = 45_000) {
    const apiKey = process.env.OPENROUTER_API_KEY?.trim()
    if (!apiKey) {
        throw new AgentError('AI is not configured: OPENROUTER_API_KEY is missing in frontend/.env.local.', 500)
    }
    const disableReasoning = model !== 'openrouter/free' && !model.includes('flint')
    return new ChatOpenAI({
        model,
        apiKey,
        temperature,
        maxTokens,
        maxRetries: 0,
        timeout: timeoutMs,
        // Disable hidden chain-of-thought on OpenRouter reasoning models so they return
        // fast JSON instead of burning all max_tokens and 60s+ inside `reasoning`.
        ...(disableReasoning ? { modelKwargs: { reasoning: { enabled: false } } } : {}),
        configuration: {
            baseURL: OPENROUTER_BASE_URL,
            defaultHeaders: {
                'HTTP-Referer': 'https://indusai.app',
                'X-Title': 'IndusAI LangGraph Agents',
            },
        },
    })
}

function messageContentToText(content: unknown): string {
    if (typeof content === 'string') return content
    if (Array.isArray(content)) {
        return content
            .map(part => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : ''))
            .join('\n')
    }
    return String(content ?? '')
}

async function invokeJson<T>(opts: {
    system: string
    user: string
    schema: z.ZodType<T, any>
    maxTokens: number
    temperature?: number
    timeoutMs?: number
    attempts?: number
    isUsable?: (v: T) => boolean
}): Promise<{ value: T; model: string }> {
    const system = `${opts.system}\n\nRespond with ONE valid JSON object only. No markdown fences, no commentary before or after.`
    const candidates = FALLBACK_MODELS.slice(0, opts.attempts === 1 ? 2 : FALLBACK_MODELS.length)
    let lastErr = 'invalid output'

    for (let i = 0; i < candidates.length; i++) {
        const modelName = candidates[i]
        const llm = createLLM(modelName, opts.maxTokens, opts.temperature, opts.timeoutMs ?? 45_000)
        const prompt = i === 0
            ? opts.user
            : `${opts.user}\n\nIMPORTANT: Return only ONE valid JSON object matching the required shape (previous model failed: ${lastErr}).`
        try {
            const res = await llm.invoke([new SystemMessage(system), new HumanMessage(prompt)])
            const text = messageContentToText(res.content)
            const parsed = opts.schema.safeParse(extractJson(text))
            if (!parsed.success) {
                lastErr = parsed.error.issues[0]?.message || 'schema mismatch'
                continue
            }
            if (opts.isUsable && !opts.isUsable(parsed.data)) {
                lastErr = 'response was empty or incomplete'
                continue
            }
            const usedModel =
                (res.response_metadata as Record<string, any> | undefined)?.model_name ||
                (res.response_metadata as Record<string, any> | undefined)?.model ||
                modelName
            return { value: parsed.data, model: String(usedModel) }
        } catch (e) {
            if (e instanceof AgentError) throw e
            lastErr = (e as Error).message
            console.warn(`[LangGraph Research] model ${modelName} failed: ${lastErr}`)
        }
    }
    const isQuota = /429|402|limit|quota|credit|free-models-per-day|rate limit/i.test(lastErr)
    throw new AgentError(
        isQuota
            ? `API limit reached (${lastErr}). Check the quota badge at the top of the dashboard or switch OPENROUTER_API_KEY.`
            : `The LangGraph agent could not produce a valid step output (${lastErr}).`,
        isQuota ? 429 : 502,
    )
}

function nowIso() {
    return new Date().toISOString()
}

function countWords(sections: DraftSection[]) {
    return sections.reduce((sum, s) => sum + s.content.split(/\s+/).filter(Boolean).length, 0)
}

function getInvalidCitationMarkers(sections: DraftSection[], totalPapers: number): number[] {
    const bad = new Set<number>()
    for (const s of sections) {
        const matches = s.content.matchAll(/\[S(\d+)\]/g)
        for (const m of matches) {
            const n = Number(m[1])
            if (!Number.isFinite(n) || n < 1 || n > totalPapers) bad.add(n)
        }
    }
    return Array.from(bad)
}

/* ───────────────────────── Graph Nodes ───────────────────────── */

async function plannerNode(state: typeof ResearchState.State) {
    const t0 = Date.now()
    const isRetry = state.researchAttempts > 0

    // Fast path: on the first pass, derive clean academic queries instantaneously (0s LLM latency).
    // Only call the LLM Planner if the first search pass came back short and needs smart query expansion.
    if (!isRetry) {
        const cleanTopic = state.topic.trim().replace(/[?!.]+$/g, '')
        const stop = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'about', 'impact', 'effect', 'effects', 'role', 'study', 'essay', 'paper', 'how', 'what', 'why', 'its', 'their', 'over', 'on', 'of', 'in', 'to', 'a', 'an'])
        const keywords = cleanTopic.toLowerCase().split(/\s+/).filter(w => w.length > 2 && !stop.has(w)).slice(0, 5).join(' ')
        const queries = Array.from(new Set([cleanTopic, keywords].filter(q => q && q.length > 2))).slice(0, 2)
        return {
            queries: queries.length ? queries : [state.topic],
            model: state.model,
            trace: [{
                node: 'planner' as const,
                status: 'ok' as const,
                summary: `Fast-planned ${queries.length} search quer${queries.length === 1 ? 'y' : 'ies'}`,
                detail: queries.join(' • '),
                durationMs: Date.now() - t0,
                timestamp: nowIso(),
            }],
        }
    }

    const retryNote = `\nPrevious queries (${state.queries.join(' | ')}) only found ${state.papers.length} unique paper(s). Generate BROADER, shorter academic keywords (2-5 words each) to find more papers.`

    let queries: string[] = []
    let model = state.model
    try {
        const res = await invokeJson({
            system: 'You are a research planning agent. You turn a student topic into concise academic database search queries.',
            user: `Topic: "${state.topic}"${retryNote}

Return JSON:
{"queries": ["short search query 1", "short search query 2"], "focus": "one sentence angle"}
Give 2 distinct, concise queries suitable for OpenAlex / scholarly search.`,
            schema: PlannerSchema,
            maxTokens: 250,
            temperature: 0.3,
            timeoutMs: 15_000,
            attempts: 1,
            isUsable: v => v.queries.some(q => q.trim().length > 2),
        })
        queries = res.value.queries.map(q => q.trim()).filter(Boolean).slice(0, 2)
        model = res.model
    } catch {
        queries = [state.topic.split(/\s+/).slice(0, 4).join(' ')]
    }

    if (!queries.length) queries = [state.topic]

    return {
        queries,
        model,
        trace: [{
            node: 'planner' as const,
            status: 'retry' as const,
            summary: `Broadened search plan (${queries.length} new queries)`,
            detail: queries.join(' • '),
            durationMs: Date.now() - t0,
            timestamp: nowIso(),
        }],
    }
}

async function researcherNode(state: typeof ResearchState.State) {
    const t0 = Date.now()
    const attempt = state.researchAttempts + 1
    const settled = await Promise.allSettled(
        state.queries.map(q => searchPapers(q, 6)),
    )

    const found: Paper[] = []
    for (const r of settled) {
        if (r.status === 'fulfilled') found.push(...r.value.filter(p => p.title))
    }

    // Deduplicate against already stored papers to compute accurate count for trace
    const seen = new Set(state.papers.map(p => (p.doi || p.id || p.title).toLowerCase().trim()))
    let newlyAdded = 0
    for (const p of found) {
        const key = (p.doi || p.id || p.title).toLowerCase().trim()
        if (key && !seen.has(key)) {
            seen.add(key)
            newlyAdded++
        }
    }
    const totalAfter = Math.min(14, state.papers.length + newlyAdded)
    const needsRetry = totalAfter < MIN_PAPERS_TARGET && attempt < MAX_RESEARCH_ATTEMPTS

    return {
        papers: found,
        researchAttempts: attempt,
        trace: [{
            node: 'researcher' as const,
            status: needsRetry ? ('retry' as const) : totalAfter === 0 ? ('warn' as const) : ('ok' as const),
            summary: `Fetched ${found.length} results (${totalAfter} unique papers total)`,
            detail: needsRetry
                ? `Fewer than ${MIN_PAPERS_TARGET} unique papers — looping back to Planner`
                : `Attempt ${attempt}/${MAX_RESEARCH_ATTEMPTS} complete`,
            durationMs: Date.now() - t0,
            timestamp: nowIso(),
        }],
    }
}

async function writerNode(state: typeof ResearchState.State) {
    const t0 = Date.now()
    const attempt = state.revisionAttempts + 1
    const isRevision = state.revisionAttempts > 0 && Boolean(state.critiqueFeedback)

    const sourceList = state.papers
        .slice(0, 8)
        .map((p, i) => `[S${i + 1}] ${p.title} (${p.year ?? 'n.d.'}; ${p.authors.slice(0, 2).join(', ') || 'unknown'}). Abstract: ${p.abstract.slice(0, 260) || 'n/a'}`)
        .join('\n')

    const revisionBlock = isRevision
        ? `\nCRITICAL REVISION FEEDBACK (fix ALL of these in your new draft):\n${state.critiqueFeedback}\n`
        : ''

    const { value, model } = await invokeJson({
        system: `You are an academic writing agent for ${LEVEL_TEXT[state.level] || 'a student'}. Write original, well-structured prose and only cite the numbered sources provided using markers like [S1]. Never invent source numbers.`,
        user: `Write a ${state.type || 'essay'} of about ${state.words} words on: "${state.topic.slice(0, 300)}".
${state.instructions ? `Extra instructions: ${state.instructions.slice(0, 1500)}\n` : ''}${revisionBlock}
Available sources (cite ONLY these, with markers like [S1]..[S${Math.min(8, state.papers.length)}]):
${sourceList || '(no sources found — write without citations and note this in the audit)'}

Return JSON:
{"title": "...", "thesis": "one-sentence thesis",
 "outline": [{"heading": "Introduction", "points": ["..."]}],
 "draft": [{"heading": "Introduction", "content": "full paragraphs with [S1]-style citations"}],
 "audit": [{"check": "Clear thesis", "status": "pass|warn", "note": "short note"}]}
The draft sections together should be close to ${state.words} words. Include 5-7 audit checks (thesis, structure, evidence, citations, originality, word count, conclusion).`,
        schema: DraftSchema,
        maxTokens: Math.min(8000, 2500 + Math.round(state.words * 2.2)),
        temperature: isRevision ? 0.3 : 0.45,
        isUsable: v => v.draft.length > 0,
    })

    const wc = countWords(value.draft)

    return {
        title: value.title || state.topic.slice(0, 80),
        thesis: value.thesis,
        outline: value.outline,
        draft: value.draft,
        audit: value.audit,
        revisionAttempts: attempt,
        model,
        trace: [{
            node: 'writer' as const,
            status: isRevision ? ('retry' as const) : ('ok' as const),
            summary: isRevision
                ? `Revised draft based on critic feedback (${wc} words)`
                : `Drafted ${value.draft.length} sections (${wc} words)`,
            detail: `Revision pass ${attempt}/${MAX_REVISION_ATTEMPTS}`,
            durationMs: Date.now() - t0,
            timestamp: nowIso(),
        }],
    }
}

async function criticNode(state: typeof ResearchState.State) {
    const t0 = Date.now()
    const wc = countWords(state.draft)
    const minWords = Math.max(180, Math.round(state.words * 0.6))
    const issues: string[] = []

    if (!state.thesis.trim()) issues.push('Missing a clear one-sentence thesis statement.')
    if (wc < minWords) issues.push(`Draft is too short (${wc} words vs target ${state.words}). Expand the body paragraphs with deeper analysis.`)

    const invalidMarkers = getInvalidCitationMarkers(state.draft, state.papers.length)
    if (invalidMarkers.length > 0) {
        issues.push(`Found invalid citation markers (${invalidMarkers.map(n => `[S${n}]`).join(', ')}). Only use [S1]..[S${state.papers.length}].`)
    }

    const totalCitedMatches = state.draft
        .map(s => (s.content.match(/\[S\d+\]/g) || []).length)
        .reduce((a, b) => a + b, 0)
    if (state.papers.length >= 2 && totalCitedMatches === 0) {
        issues.push('No in-text citations were used even though real academic sources were provided. Cite relevant [S#] papers.')
    }

    // Optional LLM critic call: skip on openrouter/free by default to avoid 40-80s extra latency
    // and needless second full-draft rewrites. Set AGENT_ENABLE_LLM_CRITIC=true to turn it on.
    const useLlmCritic = process.env.AGENT_ENABLE_LLM_CRITIC === 'true' || !DEFAULT_MODEL.includes(':free') && DEFAULT_MODEL !== 'openrouter/free'
    if (useLlmCritic && issues.length === 0 && state.revisionAttempts < MAX_REVISION_ATTEMPTS) {
        try {
            const excerpt = state.draft
                .map(s => `## ${s.heading}\n${s.content.slice(0, 350)}`)
                .join('\n\n')
                .slice(0, 2600)
            const res = await invokeJson({
                system: 'You are a strict academic critic agent. Check if the draft has a coherent thesis, logical structure, and grounded claims.',
                user: `Topic: ${state.topic}
Target words: ${state.words} (actual: ${wc})
Thesis: ${state.thesis}
Sources available: ${state.papers.length}
Draft excerpt:
${excerpt}

Return JSON:
{"passed": true, "feedback": "short actionable summary", "issues": ["only include real, major issues"]}`,
                schema: CriticSchema,
                maxTokens: 350,
                temperature: 0.2,
                timeoutMs: 25_000,
                attempts: 1,
            })
            if (!res.value.passed && res.value.issues.length > 0) {
                issues.push(...res.value.issues.slice(0, 3))
            }
        } catch {
            // If critic LLM call fails, trust the deterministic checks
        }
    }

    const passed = issues.length === 0
    const willRetry = !passed && state.revisionAttempts < MAX_REVISION_ATTEMPTS
    const feedback = issues.map(i => `- ${i}`).join('\n')

    return {
        critiquePassed: passed,
        critiqueFeedback: feedback,
        trace: [{
            node: 'critic' as const,
            status: passed ? ('ok' as const) : willRetry ? ('retry' as const) : ('warn' as const),
            summary: passed
                ? `Approved draft (${wc} words, citations verified)`
                : willRetry
                    ? `Found ${issues.length} issue(s) — looping back to Writer`
                    : `Accepted draft after max revisions (${issues.length} warning(s))`,
            detail: passed ? undefined : issues.join(' | '),
            durationMs: Date.now() - t0,
            timestamp: nowIso(),
        }],
    }
}

/* ───────────────────────── Conditional Edges ───────────────────────── */

function afterResearch(state: typeof ResearchState.State): 'planner' | 'writer' {
    if (state.papers.length < MIN_PAPERS_TARGET && state.researchAttempts < MAX_RESEARCH_ATTEMPTS) {
        return 'planner'
    }
    return 'writer'
}

function afterCritic(state: typeof ResearchState.State): 'writer' | typeof END {
    if (!state.critiquePassed && state.revisionAttempts < MAX_REVISION_ATTEMPTS) {
        return 'writer'
    }
    return END
}

/* ───────────────────────── Compiled Graph ───────────────────────── */

const researchGraph = new StateGraph(ResearchState)
    .addNode('planner', plannerNode)
    .addNode('researcher', researcherNode)
    .addNode('writer', writerNode)
    .addNode('critic', criticNode)
    .addEdge(START, 'planner')
    .addEdge('planner', 'researcher')
    .addConditionalEdges('researcher', afterResearch, {
        planner: 'planner',
        writer: 'writer',
    })
    .addEdge('writer', 'critic')
    .addConditionalEdges('critic', afterCritic, {
        writer: 'writer',
        [END]: END,
    })
    .compile()

/* ───────────────────────── Runner (supports live LangGraph streaming) ───────────────────────── */

export type ResearchStreamEvent =
    | { type: 'start'; engine: 'langgraph'; nodes: string[] }
    | { type: 'step'; step: AgentTraceStep }

export async function runResearchGraph(
    input: ResearchGraphInput,
    onEvent?: (event: ResearchStreamEvent) => void,
) {
    const initialState = {
        topic: input.topic,
        type: input.type,
        citationStyle: input.citationStyle,
        words: input.words,
        level: input.level,
        instructions: input.instructions || '',
    }

    onEvent?.({
        type: 'start',
        engine: 'langgraph',
        nodes: ['planner', 'researcher', 'writer', 'critic'],
    })

    // Stream node-by-node updates directly from LangGraph so the UI shows real execution live.
    let finalState = {
        ...initialState,
        queries: [] as string[],
        papers: [] as Paper[],
        researchAttempts: 0,
        title: '',
        thesis: '',
        outline: [] as OutlineItem[],
        draft: [] as DraftSection[],
        audit: [] as AuditItem[],
        critiquePassed: false,
        critiqueFeedback: '',
        revisionAttempts: 0,
        model: DEFAULT_MODEL,
        trace: [] as AgentTraceStep[],
    }

    if (onEvent) {
        const stream = await researchGraph.stream(initialState, { streamMode: 'updates' })
        for await (const chunk of stream) {
            for (const update of Object.values(chunk) as Array<Partial<typeof finalState> | undefined>) {
                if (!update) continue
                if (update.papers?.length) {
                    const map = new Map<string, Paper>()
                    for (const p of [...finalState.papers, ...update.papers]) {
                        const key = (p.doi || p.id || p.title).toLowerCase().trim()
                        if (key && !map.has(key)) map.set(key, p)
                    }
                    finalState.papers = Array.from(map.values()).slice(0, 14)
                }
                if (update.queries) finalState.queries = update.queries
                if (typeof update.researchAttempts === 'number') finalState.researchAttempts = update.researchAttempts
                if (update.title !== undefined) finalState.title = update.title
                if (update.thesis !== undefined) finalState.thesis = update.thesis
                if (update.outline) finalState.outline = update.outline
                if (update.draft) finalState.draft = update.draft
                if (update.audit) finalState.audit = update.audit
                if (typeof update.critiquePassed === 'boolean') finalState.critiquePassed = update.critiquePassed
                if (update.critiqueFeedback !== undefined) finalState.critiqueFeedback = update.critiqueFeedback
                if (typeof update.revisionAttempts === 'number') finalState.revisionAttempts = update.revisionAttempts
                if (update.model) finalState.model = update.model
                if (update.trace?.length) {
                    for (const step of update.trace) {
                        finalState.trace.push(step)
                        onEvent({ type: 'step', step })
                    }
                }
            }
        }
    } else {
        finalState = await researchGraph.invoke(initialState)
    }

    const papers = finalState.papers
    const style = input.citationStyle

    // Convert [S#] markers to the chosen citation style using verified metadata
    const used: number[] = []
    const cite = (s: string) =>
        s.replace(/\[S(\d+)\]/g, (_m, d) => {
            const k = Number(d) - 1
            const p = papers[k]
            if (!p) return ''
            if (!used.includes(k)) used.push(k)
            return inText(p, style, style === 'IEEE' ? used.indexOf(k) + 1 : k + 1)
        })

    const draft = finalState.draft.map(s => ({ heading: s.heading, content: cite(s.content) }))
    const order = used.length ? used : papers.map((_, i) => i).slice(0, 6)
    const references = order.map((k, n) => formatReference(papers[k], style, n + 1))
    const refs = style === 'IEEE' ? references : [...references].sort((a, b) => a.localeCompare(b))
    const wordCount = draft.reduce((n, s) => n + s.content.split(/\s+/).filter(Boolean).length, 0)

    const enrichedSources = papers
        .map((p, i) => ({
            ...p,
            cited: used.includes(i),
            credibility: scorePaperCredibility(p),
        }))
    const highCredibilityCount = enrichedSources.filter(s => s.credibility.tier === 'high').length
    const avgCredibility = enrichedSources.length
        ? Math.round(enrichedSources.reduce((acc, s) => acc + s.credibility.score, 0) / enrichedSources.length)
        : 0
    const contradictions = detectContradictionSignals(papers)

    return {
        title: finalState.title || input.topic.slice(0, 80),
        model: finalState.model,
        output: {
            title: finalState.title || input.topic.slice(0, 80),
            thesis: finalState.thesis,
            outline: finalState.outline,
            draft,
            audit: finalState.audit,
            references: refs,
            style,
            wordCount,
            targetWords: input.words,
            sources: enrichedSources,
            credibilitySummary: {
                averageScore: avgCredibility,
                highCredibilityCount,
                totalSources: enrichedSources.length,
                contradictions,
            },
            agentTrace: finalState.trace,
            graphMeta: {
                engine: 'langgraph',
                queries: finalState.queries,
                researchAttempts: finalState.researchAttempts,
                revisionAttempts: finalState.revisionAttempts,
                critiquePassed: finalState.critiquePassed,
            },
        },
    }
}
