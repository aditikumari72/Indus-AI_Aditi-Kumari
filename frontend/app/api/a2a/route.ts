import { NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { A2A_AGENT_CARDS, AgentMessageSchema } from '@/lib/agents/a2a-protocol'
import { isAgentToolId } from '@/lib/agent-tools/config'
import { runAgentTool } from '@/lib/agent-tools/server'
import { buildToolInput, summarizeToolOutput } from '@/lib/agents/supervisor-graph'

export const runtime = 'nodejs'
export const maxDuration = 300

// GET /api/a2a → A2A Agent Card discovery registry
export async function GET() {
    return NextResponse.json({
        protocol: 'indusai-a2a/1.0',
        agents: A2A_AGENT_CARDS,
    })
}

// POST /api/a2a → Typed Agent-to-Agent message dispatch
export async function POST(req: Request) {
    const raw = await req.json().catch(() => null)
    const parsed = AgentMessageSchema.safeParse({
        id: raw?.id || randomUUID(),
        correlationId: raw?.correlationId || randomUUID(),
        fromAgent: raw?.fromAgent || 'supervisor',
        toAgent: raw?.toAgent,
        type: raw?.type || 'task_request',
        taskId: raw?.taskId,
        payload: raw?.payload || {},
        priority: raw?.priority || 'normal',
        estimatedTokens: raw?.estimatedTokens ?? 0,
        timestamp: raw?.timestamp || new Date().toISOString(),
    })

    if (!parsed.success) {
        return NextResponse.json(
            { error: 'Invalid A2A message schema', issues: parsed.error.issues },
            { status: 400 },
        )
    }

    const msg = parsed.data
    if (!isAgentToolId(msg.toAgent)) {
        return NextResponse.json(
            {
                accepted: true,
                correlationId: msg.correlationId,
                reply: {
                    id: randomUUID(),
                    correlationId: msg.correlationId,
                    fromAgent: msg.toAgent,
                    toAgent: msg.fromAgent,
                    type: 'task_result',
                    payload: { note: `Agent "${msg.toAgent}" acknowledged message.` },
                    timestamp: new Date().toISOString(),
                },
            },
            { status: 200 },
        )
    }

    const instruction = String(msg.payload?.instruction || msg.payload?.topic || msg.payload?.goal || '').trim()
    if (!instruction) {
        return NextResponse.json({ error: 'payload.instruction is required for tool agents.' }, { status: 400 })
    }

    try {
        const input = msg.payload?.input && typeof msg.payload.input === 'object'
            ? (msg.payload.input as Record<string, any>)
            : buildToolInput(msg.toAgent, instruction, String(msg.payload?.context || ''))

        const res = await runAgentTool(msg.toAgent, input)
        return NextResponse.json({
            accepted: true,
            correlationId: msg.correlationId,
            reply: AgentMessageSchema.parse({
                id: randomUUID(),
                correlationId: msg.correlationId,
                fromAgent: msg.toAgent,
                toAgent: msg.fromAgent,
                type: 'task_result',
                taskId: msg.taskId,
                payload: {
                    summary: summarizeToolOutput(msg.toAgent, res.output),
                    model: res.model,
                    output: res.output,
                },
                priority: msg.priority,
                estimatedTokens: 350,
                timestamp: new Date().toISOString(),
            }),
        })
    } catch (e) {
        return NextResponse.json(
            {
                accepted: false,
                correlationId: msg.correlationId,
                reply: AgentMessageSchema.parse({
                    id: randomUUID(),
                    correlationId: msg.correlationId,
                    fromAgent: msg.toAgent,
                    toAgent: msg.fromAgent,
                    type: 'failure_report',
                    taskId: msg.taskId,
                    payload: { error: (e as Error).message },
                    priority: 'high',
                    estimatedTokens: 50,
                    timestamp: new Date().toISOString(),
                }),
            },
            { status: 502 },
        )
    }
}
