// Server-only LangGraph.js Centralized Supervisor Agent.
// Architecture:
// User Input -> Intent Router -> (Simple? Fast Direct Reply : Supervisor Planner -> Parallel Specialized Agents -> Verification Agent -> Critic Agent -> [Retry or Final Output])
import { StateGraph, Annotation, MemorySaver, START, END } from '@langchain/langgraph'
import { ChatOpenAI } from '@langchain/openai'
import { HumanMessage, SystemMessage } from '@langchain/core/messages'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { AGENT_TOOL_IDS, type AgentToolId } from '@/lib/agent-tools/config'
import { AgentError, extractJson, runAgentTool } from '@/lib/agent-tools/server'
import { AgentBus, type AgentMessage } from './a2a-protocol'

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1'
const DEFAULT_MODEL = process.env.AGENT_TOOLS_MODEL || 'nvidia/nemotron-3.5-super-vl:free'
const FALLBACK_MODELS = Array.from(new Set([
    DEFAULT_MODEL,
    'nvidia/nemotron-3.5-super-vl:free',
    'nvidia/nemotron-3.5-lightning:free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'openrouter/free',
]))

const MAX_RETRIES = 1
const MAX_SUBTASKS = 4

export type SubtaskStatus = 'pending' | 'running' | 'completed' | 'failed'

export type Subtask = {
    id: string
    agent: AgentToolId
    title: string
    instruction: string
    dependsOn: string[]
    status: SubtaskStatus
    durationMs?: number
    error?: string
}

export type SubtaskResult = {
    taskId: string
    agent: AgentToolId
    title: string
    ok: boolean
    summary: string
    output?: unknown
    model?: string
    durationMs: number
    error?: string
}

export type VerificationReport = {
    passed: boolean
    checkedTasks: number
    passedTasks: number
    issues: string[]
}

export type CritiqueReport = {
    approved: boolean
    score: number
    feedback: string
    retryNeeded: boolean
}

export type SupervisorStreamEvent =
    | { type: 'start'; threadId: string; correlationId: string; goal: string }
    | { type: 'intent'; intent: string; complexity: 'simple' | 'moderate' | 'complex'; reason: string }
    | { type: 'plan'; subtasks: Subtask[] }
    | { type: 'a2a'; message: AgentMessage }
    | { type: 'agent_start'; taskId: string; agent: AgentToolId; title: string }
    | { type: 'agent_done'; result: SubtaskResult }
    | { type: 'verification'; report: VerificationReport }
    | { type: 'critic'; report: CritiqueReport }
    | { type: 'checkpoint'; node: string; completedCount: number }
    | { type: 'complete'; result: SupervisorRunOutput }
    | { type: 'cancelled'; reason: string }

export type SupervisorRunInput = {
    goal: string
    userId: string
    threadId?: string
    signal?: AbortSignal
    onEvent?: (ev: SupervisorStreamEvent) => void
    onCheckpoint?: (snapshot: Record<string, any>) => Promise<void> | void
}

export type SupervisorRunOutput = {
    threadId: string
    correlationId: string
    goal: string
    intent: string
    complexity: 'simple' | 'moderate' | 'complex'
    status: 'completed' | 'cancelled'
    plan: Subtask[]
    agentResults: Record<string, SubtaskResult>
    a2aMessages: AgentMessage[]
    verification: VerificationReport | null
    critique: CritiqueReport | null
    finalOutput: string
    metrics: {
        durationMs: number
        stepsCount: number
        retries: number
        estimatedTokens: number
    }
}

/* ───────────────────────── LLM Helper ───────────────────────── */

async function callOpenRouter(opts: {
    system: string
    user: string
    maxTokens: number
    temperature?: number
    timeoutMs?: number
    signal?: AbortSignal
}): Promise<{ text: string; model: string }> {
    const apiKey = process.env.OPENROUTER_API_KEY?.trim()
    if (!apiKey || apiKey.startsWith('your_')) {
        throw new AgentError('AI is not configured: OPENROUTER_API_KEY is missing in frontend/.env.local.', 500)
    }

    let lastErr = 'No model responded'
    for (const model of FALLBACK_MODELS) {
        if (opts.signal?.aborted) throw new Error('Workflow cancelled by user')
        const disableReasoning = model !== 'openrouter/free' && !model.includes('flint')
        const llm = new ChatOpenAI({
            model,
            apiKey,
            temperature: opts.temperature ?? 0.3,
            maxTokens: opts.maxTokens,
            maxRetries: 0,
            timeout: opts.timeoutMs ?? 35_000,
            ...(disableReasoning ? { modelKwargs: { reasoning: { enabled: false } } } : {}),
            configuration: {
                baseURL: OPENROUTER_BASE_URL,
                defaultHeaders: {
                    'HTTP-Referer': 'https://indusai.app',
                    'X-Title': 'IndusAI Supervisor',
                },
            },
        })
        try {
            const res = await llm.invoke(
                [new SystemMessage(opts.system), new HumanMessage(opts.user)],
                opts.signal ? { signal: opts.signal } : undefined,
            )
            const text = typeof res.content === 'string'
                ? res.content
                : Array.isArray(res.content)
                    ? res.content.map(p => (typeof p === 'string' ? p : typeof (p as any)?.text === 'string' ? (p as any).text : '')).join('\n')
                    : String(res.content ?? '')
            if (!text.trim()) {
                lastErr = `${model} returned empty output`
                continue
            }
            return { text: text.trim(), model }
        } catch (e) {
            if (opts.signal?.aborted) throw new Error('Workflow cancelled by user')
            lastErr = (e as Error).message
        }
    }
    const isQuota = /429|402|limit|quota|credit|free-models-per-day|rate limit/i.test(lastErr)
    throw new AgentError(
        isQuota ? `API limit reached (${lastErr}).` : `Supervisor LLM failed (${lastErr}).`,
        isQuota ? 429 : 502,
    )
}

/* ───────────────────────── Intent Classification (Pure Helper) ───────────────────────── */

export function classifyGoalComplexity(goal: string): {
    intent: string
    complexity: 'simple' | 'moderate' | 'complex'
    reason: string
} {
    const g = goal.trim()
    const lower = g.toLowerCase()
    const words = g.split(/\s+/).filter(Boolean).length

    const multiSignals = [
        /\b(and|then|also|plus|with)\b.*\b(code|build|research|study|plan|schedule|quiz|exam|notes|paper|cite|debug)\b/i,
        /\b(deep research|literature review|research paper|full project|study plan|exam prep|mock test)\b/i,
        /\b(compare|synthesize|step by step|architecture)\b/i,
    ]

    const hits = multiSignals.filter(re => re.test(lower)).length
    if (words <= 10 && hits === 0 && !/(research|literature|study plan|exam|schedule|build|debug|essay|report|notes|quiz|mock)/i.test(lower)) {
        return {
            intent: 'general-qa',
            complexity: 'simple',
            reason: 'Short general question — bypassing multi-agent pipeline for minimum latency & token cost.',
        }
    }
    if (hits >= 1 || words >= 18) {
        return {
            intent: 'multi-agent-task',
            complexity: 'complex',
            reason: 'Multi-step or cross-domain goal — decomposing into parallel specialized agents.',
        }
    }
    return {
        intent: 'single-domain-task',
        complexity: 'moderate',
        reason: 'Focused domain goal — delegating to best specialized agent with verification.',
    }
}

/* ───────────────────────── Tool Input Builder ───────────────────────── */

export function buildToolInput(agent: AgentToolId, instruction: string, upstreamContext: string): Record<string, any> {
    const combined = upstreamContext
        ? `${instruction}\n\nContext from upstream agents:\n${upstreamContext.slice(0, 2000)}`
        : instruction
    switch (agent) {
        case 'research':
            return {
                topic: instruction.slice(0, 280),
                type: 'report',
                citationStyle: 'APA',
                words: 500,
                level: 'undergraduate',
                instructions: upstreamContext ? upstreamContext.slice(0, 1200) : '',
            }
        case 'literature':
            return { question: instruction.slice(0, 500), fromYear: 2018, toYear: 2026, count: 8 }
        case 'code':
            return { mode: /debug|fix|error|bug/i.test(instruction) ? 'debug' : 'build', stack: 'TypeScript / Python', requirements: combined.slice(0, 3000), code: '' }
        case 'tutor':
            return { subject: 'cs', level: 'undergraduate', problem: combined.slice(0, 3500) }
        case 'exam-prep':
            return { subject: instruction.slice(0, 150), syllabus: combined.slice(0, 4000), days: 5, hoursPerDay: 3, level: 'undergraduate' }
        case 'notes':
            return { title: instruction.slice(0, 120), material: combined.padEnd(260, ' '), style: 'detailed' }
        case 'mock-exam':
            return { subject: instruction.slice(0, 150), topics: combined.slice(0, 2000), count: 5, minutes: 10, difficulty: 'medium' }
        case 'schedule': {
            const d = new Date()
            d.setDate(d.getDate() + 5)
            return {
                startDate: new Date().toISOString().slice(0, 10),
                hoursPerDay: 3,
                restDay: 'none',
                deadlines: [{ title: instruction.slice(0, 100), date: d.toISOString().slice(0, 10), hours: 8, priority: 'high' }],
                goals: instruction,
            }
        }
    }
}

export function summarizeToolOutput(agent: AgentToolId, output: any): string {
    if (!output || typeof output !== 'object') return String(output ?? '')
    if (agent === 'research') {
        const wc = output.wordCount || 0
        const src = Array.isArray(output.sources) ? output.sources.length : 0
        return `${output.title || 'Research report'} (${wc} words, ${src} verified sources)`
    }
    if (agent === 'code') {
        const files = Array.isArray(output.files) ? output.files.length : 0
        return `${output.summary || 'Generated code'} (${files} file${files === 1 ? '' : 's'})`
    }
    if (agent === 'literature') {
        const papers = Array.isArray(output.papers) ? output.papers.length : 0
        return `${output.summary || 'Literature synthesis'} (${papers} papers)`
    }
    if (agent === 'exam-prep') {
        const days = Array.isArray(output.plan) ? output.plan.length : 0
        return `Built ${days}-day study plan + flashcards & quiz`
    }
    if (agent === 'tutor') return output.topic ? `Socratic guide for ${output.topic}` : 'Step-by-step tutoring guide'
    if (agent === 'notes') return output.summary || 'Structured study notes & flashcards'
    if (agent === 'mock-exam') return `${output.title || 'Mock exam'} (${(output.questions || []).length} questions)`
    if (agent === 'schedule') return `Scheduled ${(output.days || []).length} day(s) of study blocks`
    return 'Completed'
}

function fallbackPlan(goal: string): Subtask[] {
    const lower = goal.toLowerCase()
    const tasks: Subtask[] = []
    if (/research|paper|essay|literature|source|impact|study on/i.test(lower)) {
        tasks.push({ id: 't1', agent: 'research', title: 'Academic research & cited report', instruction: goal, dependsOn: [], status: 'pending' })
    }
    if (/code|app|api|build|script|python|react|typescript|debug|algorithm/i.test(lower)) {
        tasks.push({ id: `t${tasks.length + 1}`, agent: 'code', title: 'Software architecture & code', instruction: goal, dependsOn: [], status: 'pending' })
    }
    if (/plan|schedule|deadline|exam|prep|roadmap/i.test(lower)) {
        tasks.push({ id: `t${tasks.length + 1}`, agent: 'exam-prep', title: 'Structured prep & action plan', instruction: goal, dependsOn: tasks.length ? [tasks[0].id] : [], status: 'pending' })
    }
    if (/explain|tutor|teach|solve|how does/i.test(lower) && tasks.length === 0) {
        tasks.push({ id: 't1', agent: 'tutor', title: 'Step-by-step concept tutoring', instruction: goal, dependsOn: [], status: 'pending' })
    }
    if (tasks.length === 0) {
        tasks.push({ id: 't1', agent: 'research', title: 'Research & structured analysis', instruction: goal, dependsOn: [], status: 'pending' })
    }
    return tasks.slice(0, MAX_SUBTASKS)
}

/* ───────────────────────── LangGraph Supervisor State ───────────────────────── */

const PlanSchema = z.object({
    subtasks: z.array(z.object({
        id: z.string().min(1),
        agent: z.enum(AGENT_TOOL_IDS),
        title: z.string().min(1),
        instruction: z.string().min(1),
        dependsOn: z.array(z.string()).default([]),
    })).min(1).max(MAX_SUBTASKS),
})

const SupervisorState = Annotation.Root({
    goal: Annotation<string>(),
    threadId: Annotation<string>(),
    correlationId: Annotation<string>(),
    intent: Annotation<string>({ reducer: (_p, n) => n, default: () => 'unknown' }),
    complexity: Annotation<'simple' | 'moderate' | 'complex'>({ reducer: (_p, n) => n, default: () => 'moderate' }),
    plan: Annotation<Subtask[]>({ reducer: (_p, n) => n, default: () => [] }),
    agentResults: Annotation<Record<string, SubtaskResult>>({
        reducer: (p, n) => ({ ...p, ...n }),
        default: () => ({}),
    }),
    verification: Annotation<VerificationReport | null>({ reducer: (_p, n) => n, default: () => null }),
    critique: Annotation<CritiqueReport | null>({ reducer: (_p, n) => n, default: () => null }),
    retries: Annotation<number>({ reducer: (_p, n) => n, default: () => 0 }),
    finalOutput: Annotation<string>({ reducer: (_p, n) => n, default: () => '' }),
    stepsCount: Annotation<number>({ reducer: (p, n) => p + n, default: () => 0 }),
})

const checkpointer = new MemorySaver()

/* ───────────────────────── Runner ───────────────────────── */

export async function runSupervisorGraph(input: SupervisorRunInput): Promise<SupervisorRunOutput> {
    const startedAt = Date.now()
    const threadId = input.threadId || randomUUID()
    const correlationId = randomUUID()
    const emit = input.onEvent

    const bus = new AgentBus({
        correlationId,
        maxMessages: 32,
        maxTokenBudget: 30_000,
        timeoutMs: 180_000,
        onMessage: message => emit?.({ type: 'a2a', message }),
    })

    const checkCancelled = () => {
        if (input.signal?.aborted) {
            throw new Error('Workflow cancelled by user')
        }
    }

    const saveCheckpoint = async (node: string, state: typeof SupervisorState.State) => {
        const completedCount = Object.values(state.agentResults || {}).filter(r => r.ok).length
        emit?.({ type: 'checkpoint', node, completedCount })
        if (input.onCheckpoint) {
            await input.onCheckpoint({
                threadId,
                correlationId,
                intent: state.intent,
                complexity: state.complexity,
                plan: state.plan,
                agentResults: state.agentResults,
                a2aMessages: bus.getMessages(),
                verification: state.verification,
                critique: state.critique,
                finalOutput: state.finalOutput,
                checkpoint: { lastNode: node, updatedAt: new Date().toISOString() },
                metrics: {
                    durationMs: Date.now() - startedAt,
                    stepsCount: state.stepsCount,
                    retries: state.retries,
                    estimatedTokens: bus.getMetrics().tokensUsed,
                },
            })
        }
    }

    emit?.({ type: 'start', threadId, correlationId, goal: input.goal })

    /* ─── Nodes ─── */

    async function intentRouterNode(state: typeof SupervisorState.State) {
        checkCancelled()
        const cls = classifyGoalComplexity(state.goal)
        bus.send({
            fromAgent: 'intent-router',
            toAgent: 'supervisor',
            type: 'task_request',
            payload: cls,
            priority: cls.complexity === 'complex' ? 'high' : 'normal',
            estimatedTokens: 60,
        })
        emit?.({ type: 'intent', ...cls })
        const next = { intent: cls.intent, complexity: cls.complexity, stepsCount: 1 }
        await saveCheckpoint('intent_router', { ...state, ...next })
        return next
    }

    async function directAnswerNode(state: typeof SupervisorState.State) {
        checkCancelled()
        const res = await callOpenRouter({
            system: 'You are IndusAI, a concise, accurate AI assistant. Answer clearly and directly.',
            user: state.goal,
            maxTokens: 700,
            temperature: 0.4,
            timeoutMs: 25_000,
            signal: input.signal,
        })
        bus.send({
            fromAgent: 'supervisor',
            toAgent: 'intent-router',
            type: 'task_result',
            payload: { mode: 'fast-bypass', model: res.model },
            priority: 'normal',
            estimatedTokens: 250,
        })
        const next = {
            finalOutput: res.text,
            verification: { passed: true, checkedTasks: 0, passedTasks: 0, issues: [] },
            critique: { approved: true, score: 1, feedback: 'Direct fast-bypass response delivered.', retryNeeded: false },
            stepsCount: 1,
        }
        await saveCheckpoint('direct_answer', { ...state, ...next })
        return next
    }

    async function plannerNode(state: typeof SupervisorState.State) {
        checkCancelled()
        let subtasks: Subtask[] = []
        try {
            const { text } = await callOpenRouter({
                system: `You are the IndusAI Supervisor Task Planner. Decompose the user's goal into 1-${MAX_SUBTASKS} specialized subtasks.
Available specialized agents:
- "research": academic research & cited essays/reports (OpenAlex/Crossref)
- "literature": multi-paper citation mapping & research gaps
- "code": software architecture, implementation & debugging
- "tutor": step-by-step STEM teaching & hints
- "exam-prep": study plans, flashcards & quizzes
- "notes": structured study notes & concept maps
- "mock-exam": timed MCQ assessments
- "schedule": deadline-driven calendar blocks

Maximize parallel execution: keep "dependsOn": [] for independent tasks. Only add a dependency ID when one task strictly needs another task's output.`,
                user: `User goal: "${state.goal}"
Return ONE JSON object only:
{"subtasks":[{"id":"t1","agent":"research","title":"short title","instruction":"clear subtask prompt","dependsOn":[]}]}`,
                maxTokens: 700,
                temperature: 0.25,
                timeoutMs: 25_000,
                signal: input.signal,
            })
            const parsed = PlanSchema.safeParse(extractJson(text))
            if (parsed.success) {
                const validIds = new Set(parsed.data.subtasks.map(t => t.id))
                subtasks = parsed.data.subtasks.map(t => ({
                    ...t,
                    dependsOn: t.dependsOn.filter(d => d !== t.id && validIds.has(d)),
                    status: 'pending' as const,
                }))
            }
        } catch (e) {
            if (input.signal?.aborted) throw e
        }

        if (!subtasks.length) {
            subtasks = fallbackPlan(state.goal)
        }

        emit?.({ type: 'plan', subtasks })
        for (const t of subtasks) {
            bus.send({
                fromAgent: 'supervisor',
                toAgent: t.agent,
                type: 'task_request',
                taskId: t.id,
                payload: { title: t.title, dependsOn: t.dependsOn },
                priority: 'normal',
                estimatedTokens: 120,
            })
        }

        const next = { plan: subtasks, stepsCount: 1 }
        await saveCheckpoint('planner', { ...state, ...next })
        return next
    }

    async function executorNode(state: typeof SupervisorState.State) {
        checkCancelled()
        const plan = state.plan.map(t => ({ ...t }))
        const results: Record<string, SubtaskResult> = { ...state.agentResults }
        const isRetryWave = state.retries > 0

        // Execute in topological waves so independent subtasks run in parallel
        for (let wave = 0; wave < MAX_SUBTASKS + 1; wave++) {
            checkCancelled()
            const ready = plan.filter(t => {
                const alreadyOk = results[t.id]?.ok
                if (alreadyOk) return false
                if (!isRetryWave && t.status === 'failed') return false
                return t.dependsOn.every(dep => results[dep]?.ok)
            })
            if (!ready.length) break

            await Promise.all(ready.map(async task => {
                task.status = 'running'
                emit?.({ type: 'agent_start', taskId: task.id, agent: task.agent, title: task.title })
                const t0 = Date.now()

                const upstreamContext = task.dependsOn
                    .map(depId => results[depId])
                    .filter(Boolean)
                    .map(r => `[${r.agent}: ${r.title}]\n${r.summary}`)
                    .join('\n\n')

                if (upstreamContext) {
                    bus.send({
                        fromAgent: task.agent,
                        toAgent: 'supervisor',
                        type: 'assist_request',
                        taskId: task.id,
                        payload: { consumingDependencies: task.dependsOn },
                        priority: 'normal',
                        estimatedTokens: 80,
                    })
                }

                try {
                    const toolInput = buildToolInput(task.agent, task.instruction, upstreamContext)
                    const runRes = await runAgentTool(task.agent, toolInput)
                    const durationMs = Date.now() - t0
                    const summary = summarizeToolOutput(task.agent, runRes.output)
                    task.status = 'completed'
                    task.durationMs = durationMs

                    const result: SubtaskResult = {
                        taskId: task.id,
                        agent: task.agent,
                        title: task.title,
                        ok: true,
                        summary,
                        output: runRes.output,
                        model: runRes.model,
                        durationMs,
                    }
                    results[task.id] = result
                    bus.send({
                        fromAgent: task.agent,
                        toAgent: 'supervisor',
                        type: 'task_result',
                        taskId: task.id,
                        payload: { ok: true, summary, durationMs },
                        priority: 'normal',
                        estimatedTokens: 450,
                    })
                    emit?.({ type: 'agent_done', result })
                } catch (e) {
                    const durationMs = Date.now() - t0
                    const errMsg = (e as Error).message || 'Agent execution failed'
                    task.status = 'failed'
                    task.durationMs = durationMs
                    task.error = errMsg

                    const result: SubtaskResult = {
                        taskId: task.id,
                        agent: task.agent,
                        title: task.title,
                        ok: false,
                        summary: `Failed: ${errMsg}`,
                        durationMs,
                        error: errMsg,
                    }
                    results[task.id] = result
                    bus.send({
                        fromAgent: task.agent,
                        toAgent: 'supervisor',
                        type: 'failure_report',
                        taskId: task.id,
                        payload: { error: errMsg, durationMs },
                        priority: 'high',
                        estimatedTokens: 100,
                    })
                    emit?.({ type: 'agent_done', result })
                }
            }))
        }

        const next = { plan, agentResults: results, stepsCount: 1 }
        await saveCheckpoint('executor', { ...state, ...next })
        return next
    }

    async function verifierNode(state: typeof SupervisorState.State) {
        checkCancelled()
        const tasks = state.plan
        const issues: string[] = []
        let passedTasks = 0

        for (const t of tasks) {
            const res = state.agentResults[t.id]
            if (!res || !res.ok) {
                issues.push(`Subtask "${t.title}" (${t.agent}) did not succeed: ${res?.error || 'no output'}.`)
                continue
            }
            if (t.agent === 'research') {
                const out = res.output as Record<string, any> | undefined
                if (!out?.draft?.length) issues.push(`Research subtask "${t.title}" produced an empty draft.`)
            }
            passedTasks++
        }

        const report: VerificationReport = {
            passed: issues.length === 0 && passedTasks > 0,
            checkedTasks: tasks.length,
            passedTasks,
            issues,
        }

        bus.send({
            fromAgent: 'verifier',
            toAgent: 'critic',
            type: 'verification',
            payload: report,
            priority: report.passed ? 'normal' : 'high',
            estimatedTokens: 120,
        })
        emit?.({ type: 'verification', report })

        const next = { verification: report, stepsCount: 1 }
        await saveCheckpoint('verifier', { ...state, ...next })
        return next
    }

    async function criticNode(state: typeof SupervisorState.State) {
        checkCancelled()
        const ver = state.verification
        const total = Math.max(1, state.plan.length)
        const passed = ver?.passedTasks ?? 0
        const score = Math.round((passed / total) * 100) / 100
        const retryNeeded = Boolean(ver && !ver.passed && state.retries < MAX_RETRIES)

        const critique: CritiqueReport = {
            approved: Boolean(ver?.passed) || !retryNeeded,
            score,
            feedback: ver?.passed
                ? `All ${passed}/${total} subtasks verified and synthesized.`
                : retryNeeded
                    ? `Detected ${ver?.issues.length || 1} issue(s) — triggering bounded retry ${state.retries + 1}/${MAX_RETRIES}.`
                    : `Completed with ${passed}/${total} tasks succeeded after max retries.`,
            retryNeeded,
        }

        bus.send({
            fromAgent: 'critic',
            toAgent: 'supervisor',
            type: 'verification',
            payload: critique,
            priority: retryNeeded ? 'high' : 'normal',
            estimatedTokens: 100,
        })
        emit?.({ type: 'critic', report: critique })

        if (retryNeeded) {
            const next = {
                critique,
                retries: state.retries + 1,
                stepsCount: 1,
            }
            await saveCheckpoint('critic_retry', { ...state, ...next })
            return next
        }

        // Synthesize final verified output across all specialized agent results
        const sections = state.plan.map((t, i) => {
            const r = state.agentResults[t.id]
            if (!r) return `### ${i + 1}. ${t.title} (${t.agent})\n_No output produced._`
            if (!r.ok) return `### ${i + 1}. ${t.title} (${t.agent})\n⚠️ **Failed:** ${r.error}`

            const out = r.output as Record<string, any> | undefined
            if (t.agent === 'research' && out?.draft) {
                const body = (out.draft as Array<{ heading: string; content: string }>)
                    .map(s => `#### ${s.heading}\n${s.content}`)
                    .join('\n\n')
                const refs = Array.isArray(out.references) && out.references.length
                    ? `\n\n**References (${out.style}):**\n${out.references.map((ref: string) => `- ${ref}`).join('\n')}`
                    : ''
                return `### ${i + 1}. ${out.title || t.title} *(Research Agent)*\n> ${out.thesis || ''}\n\n${body}${refs}`
            }
            if (t.agent === 'code' && out?.files) {
                const filesMd = (out.files as Array<{ path: string; language: string; content: string }>)
                    .map(f => `**\`${f.path}\`**\n\`\`\`${f.language || ''}\n${f.content}\n\`\`\``)
                    .join('\n\n')
                return `### ${i + 1}. ${t.title} *(Code Agent)*\n${out.summary || ''}\n\n${filesMd}`
            }
            return `### ${i + 1}. ${t.title} *(${t.agent} Agent)*\n${r.summary}\n\n\`\`\`json\n${JSON.stringify(out, null, 2).slice(0, 1800)}\n\`\`\``
        })

        const finalOutput = [
            `# IndusAI Supervisor Report`,
            `**Goal:** ${state.goal}`,
            `**Verification:** ${passed}/${total} subtasks passed · **A2A Messages:** ${bus.getMetrics().messageCount}`,
            '',
            ...sections,
        ].join('\n\n')

        const next = { critique, finalOutput, stepsCount: 1 }
        await saveCheckpoint('critic_complete', { ...state, ...next })
        return next
    }

    /* ─── Routing Edges ─── */

    const routeByComplexity = (state: typeof SupervisorState.State) =>
        state.complexity === 'simple' ? 'direct_answer' : 'planner'

    const routeAfterCritic = (state: typeof SupervisorState.State) =>
        state.critique?.retryNeeded ? 'executor' : END

    const graph = new StateGraph(SupervisorState)
        .addNode('intent_router', intentRouterNode)
        .addNode('direct_answer', directAnswerNode)
        .addNode('planner', plannerNode)
        .addNode('executor', executorNode)
        .addNode('verifier', verifierNode)
        .addNode('critic', criticNode)
        .addEdge(START, 'intent_router')
        .addConditionalEdges('intent_router', routeByComplexity, {
            direct_answer: 'direct_answer',
            planner: 'planner',
        })
        .addEdge('direct_answer', END)
        .addEdge('planner', 'executor')
        .addEdge('executor', 'verifier')
        .addEdge('verifier', 'critic')
        .addConditionalEdges('critic', routeAfterCritic, {
            executor: 'executor',
            [END]: END,
        })
        .compile({ checkpointer })

    const finalState = await graph.invoke(
        { goal: input.goal, threadId, correlationId },
        { configurable: { thread_id: threadId } },
    )

    const busMetrics = bus.getMetrics()
    const output: SupervisorRunOutput = {
        threadId,
        correlationId,
        goal: input.goal,
        intent: finalState.intent,
        complexity: finalState.complexity,
        status: 'completed',
        plan: finalState.plan,
        agentResults: finalState.agentResults,
        a2aMessages: bus.getMessages(),
        verification: finalState.verification,
        critique: finalState.critique,
        finalOutput: finalState.finalOutput,
        metrics: {
            durationMs: Date.now() - startedAt,
            stepsCount: finalState.stepsCount,
            retries: finalState.retries,
            estimatedTokens: busMetrics.tokensUsed,
        },
    }

    emit?.({ type: 'complete', result: output })
    return output
}
