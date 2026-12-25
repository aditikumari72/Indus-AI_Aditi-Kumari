import { z } from 'zod'
import { randomUUID } from 'node:crypto'

export const AGENT_IDS = [
    'supervisor',
    'intent-router',
    'research',
    'tutor',
    'exam-prep',
    'literature',
    'notes',
    'mock-exam',
    'code',
    'schedule',
    'verifier',
    'critic',
] as const

export type AgentId = (typeof AGENT_IDS)[number]

export const AgentMessageTypeSchema = z.enum([
    'task_request',
    'task_result',
    'assist_request',
    'failure_report',
    'verification',
])

export type AgentMessageType = z.infer<typeof AgentMessageTypeSchema>

export const AgentMessageSchema = z.object({
    id: z.string().min(1),
    correlationId: z.string().min(1),
    fromAgent: z.enum(AGENT_IDS),
    toAgent: z.enum(AGENT_IDS),
    type: AgentMessageTypeSchema,
    taskId: z.string().optional(),
    payload: z.record(z.string(), z.unknown()).default({}),
    priority: z.enum(['low', 'normal', 'high']).default('normal'),
    estimatedTokens: z.number().int().nonnegative().default(0),
    timestamp: z.string(),
})

export type AgentMessage = z.infer<typeof AgentMessageSchema>

export type AgentCard = {
    id: AgentId
    name: string
    description: string
    capabilities: string[]
    acceptsMessageTypes: AgentMessageType[]
    endpoint: string
}

export const A2A_AGENT_CARDS: AgentCard[] = [
    {
        id: 'supervisor',
        name: 'IndusAI Supervisor Agent',
        description: 'Decomposes complex multi-domain goals into dependency graphs and orchestrates specialized agents.',
        capabilities: ['intent-routing', 'task-decomposition', 'parallel-delegation', 'synthesis'],
        acceptsMessageTypes: ['task_request', 'task_result', 'failure_report', 'verification'],
        endpoint: '/api/supervisor/stream',
    },
    {
        id: 'research',
        name: 'Autonomous Deep Research Agent',
        description: 'Searches OpenAlex/Crossref scholarly literature and writes cited research reports with self-correction.',
        capabilities: ['scholarly-search', 'citation-formatting', 'literature-synthesis'],
        acceptsMessageTypes: ['task_request', 'assist_request'],
        endpoint: '/api/agent-tools/stream',
    },
    {
        id: 'code',
        name: 'Software Engineering Agent',
        description: 'Plans, generates, and debugs multi-file software projects.',
        capabilities: ['architecture', 'code-generation', 'debugging'],
        acceptsMessageTypes: ['task_request', 'assist_request'],
        endpoint: '/api/a2a',
    },
    {
        id: 'tutor',
        name: 'Step-by-Step Tutor Agent',
        description: 'Teaches STEM concepts using Socratic hints, practice problems, and explanations.',
        capabilities: ['pedagogy', 'progressive-hints', 'stem-solving'],
        acceptsMessageTypes: ['task_request', 'assist_request'],
        endpoint: '/api/a2a',
    },
    {
        id: 'exam-prep',
        name: 'Autonomous Exam Prep Agent',
        description: 'Generates structured study schedules, recall notes, flashcards, and quizzes.',
        capabilities: ['study-planning', 'flashcards', 'quiz-generation'],
        acceptsMessageTypes: ['task_request'],
        endpoint: '/api/a2a',
    },
    {
        id: 'notes',
        name: 'Adaptive Note-Taking Agent',
        description: 'Converts raw material into structured notes, concept maps, and recall prompts.',
        capabilities: ['summarization', 'concept-mapping', 'note-structuring'],
        acceptsMessageTypes: ['task_request', 'assist_request'],
        endpoint: '/api/a2a',
    },
    {
        id: 'literature',
        name: 'Deep Thesis & Literature Agent',
        description: 'Maps citation graphs and identifies open research gaps across academic papers.',
        capabilities: ['citation-mapping', 'gap-analysis'],
        acceptsMessageTypes: ['task_request'],
        endpoint: '/api/a2a',
    },
    {
        id: 'mock-exam',
        name: 'AI Mock & Assessment Agent',
        description: 'Creates timed syllabus-aligned mock assessments with scoring rubrics.',
        capabilities: ['assessment', 'mcq-generation'],
        acceptsMessageTypes: ['task_request'],
        endpoint: '/api/a2a',
    },
    {
        id: 'schedule',
        name: 'Schedule & Goal Planner Agent',
        description: 'Computes deterministic deadline schedules and daily study blocks.',
        capabilities: ['deadline-scheduling', 'milestone-planning'],
        acceptsMessageTypes: ['task_request'],
        endpoint: '/api/a2a',
    },
    {
        id: 'verifier',
        name: 'Verification Agent',
        description: 'Validates subtask completeness, citations, and cross-agent consistency.',
        capabilities: ['claim-verification', 'completeness-check'],
        acceptsMessageTypes: ['verification', 'task_request'],
        endpoint: '/api/a2a',
    },
    {
        id: 'critic',
        name: 'Critic Agent',
        description: 'Evaluates final output quality and triggers bounded retries when gaps remain.',
        capabilities: ['quality-audit', 'retry-decision'],
        acceptsMessageTypes: ['verification', 'task_request'],
        endpoint: '/api/a2a',
    },
]

export class A2ABudgetError extends Error {
    constructor(message: string) {
        super(message)
        this.name = 'A2ABudgetError'
    }
}

export type AgentBusOptions = {
    correlationId?: string
    maxMessages?: number
    maxTokenBudget?: number
    timeoutMs?: number
    onMessage?: (msg: AgentMessage) => void
}

/**
 * Bounded internal A2A communication bus.
 * Enforces correlation tracking, max message count, token budget, and wall-clock timeout
 * to prevent infinite agent-to-agent loops.
 */
export class AgentBus {
    public readonly correlationId: string
    private readonly maxMessages: number
    private readonly maxTokenBudget: number
    private readonly timeoutMs: number
    private readonly startedAt = Date.now()
    private readonly onMessage?: (msg: AgentMessage) => void
    private readonly log: AgentMessage[] = []
    private tokensUsed = 0

    constructor(opts: AgentBusOptions = {}) {
        this.correlationId = opts.correlationId || randomUUID()
        this.maxMessages = opts.maxMessages ?? 30
        this.maxTokenBudget = opts.maxTokenBudget ?? 24_000
        this.timeoutMs = opts.timeoutMs ?? 120_000
        this.onMessage = opts.onMessage
    }

    send(input: Omit<AgentMessage, 'id' | 'correlationId' | 'timestamp'>): AgentMessage {
        if (Date.now() - this.startedAt > this.timeoutMs) {
            throw new A2ABudgetError(`A2A execution exceeded timeout (${this.timeoutMs}ms).`)
        }
        if (this.log.length >= this.maxMessages) {
            throw new A2ABudgetError(`A2A message limit reached (${this.maxMessages} messages) — stopped to prevent infinite loop.`)
        }
        const est = Math.max(0, Math.round(input.estimatedTokens ?? 0))
        if (this.tokensUsed + est > this.maxTokenBudget) {
            throw new A2ABudgetError(`A2A token budget exceeded (${this.tokensUsed + est} > ${this.maxTokenBudget}).`)
        }

        const msg = AgentMessageSchema.parse({
            ...input,
            id: randomUUID(),
            correlationId: this.correlationId,
            estimatedTokens: est,
            timestamp: new Date().toISOString(),
        })

        this.tokensUsed += msg.estimatedTokens
        this.log.push(msg)
        this.onMessage?.(msg)
        return msg
    }

    getMessages(): AgentMessage[] {
        return [...this.log]
    }

    getMetrics() {
        return {
            messageCount: this.log.length,
            tokensUsed: this.tokensUsed,
            elapsedMs: Date.now() - this.startedAt,
        }
    }
}
