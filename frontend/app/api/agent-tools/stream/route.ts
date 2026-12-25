import dbConnect from '@/lib/mongodb'
import AgentRun from '@/lib/models/AgentRun'
import { AgentError } from '@/lib/agent-tools/server'
import { runResearchGraph } from '@/lib/agent-tools/research-graph'

export const runtime = 'nodejs'
export const maxDuration = 300

const clip = (s: unknown, n: number) => String(s ?? '').slice(0, n)
const intIn = (v: unknown, lo: number, hi: number, d: number) => {
    const n = Math.round(Number(v))
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d
}

// POST { userId, tool: 'research', input } → SSE stream of live LangGraph node updates + final saved run
export async function POST(req: Request) {
    const body = await req.json().catch(() => null)
    const userId = String(body?.userId ?? '').trim()
    const tool = body?.tool
    const input = body?.input && typeof body.input === 'object' ? body.input : null

    if (!userId) return Response.json({ error: 'Please log in again.' }, { status: 401 })
    if (tool !== 'research') return Response.json({ error: 'Streaming is currently enabled for the research agent.' }, { status: 400 })
    if (!input || !String(input.topic ?? '').trim()) return Response.json({ error: 'Please fill in "topic".' }, { status: 400 })

    const encoder = new TextEncoder()
    const stream = new ReadableStream({
        async start(controller) {
            const send = (event: string, data: unknown) => {
                controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
            }
            try {
                const style = (['APA', 'MLA', 'IEEE', 'Harvard'].includes(input.citationStyle)
                    ? input.citationStyle
                    : 'APA') as 'APA' | 'MLA' | 'IEEE' | 'Harvard'
                const words = intIn(input.words, 300, 3000, 1000)

                const result = await runResearchGraph(
                    {
                        topic: clip(input.topic, 300),
                        type: clip(input.type || 'essay', 40),
                        citationStyle: style,
                        words,
                        level: clip(input.level || 'undergraduate', 40),
                        instructions: input.instructions ? clip(input.instructions, 1500) : '',
                    },
                    ev => {
                        if (ev.type === 'start') send('start', ev)
                        if (ev.type === 'step') send('step', ev.step)
                    },
                )

                let run: any = {
                    _id: null,
                    userId,
                    tool: 'research',
                    title: result.title,
                    input,
                    output: result.output,
                    state: {},
                    model: result.model,
                    createdAt: new Date().toISOString(),
                }
                try {
                    await dbConnect()
                    run = (await AgentRun.create({
                        userId,
                        tool: 'research',
                        title: result.title,
                        input,
                        output: result.output,
                        model: result.model,
                    })).toObject()
                } catch (e) {
                    console.error('Saving streamed agent run failed:', (e as Error).message)
                    run.unsaved = true
                }

                send('result', { run })
            } catch (e) {
                const err = e as Error
                const status = e instanceof AgentError ? e.status : 500
                console.error('Streamed agent run failed:', err.message)
                send('error', {
                    error: status === 500 ? 'Something went wrong while running the agent. Please try again.' : err.message,
                })
            } finally {
                controller.close()
            }
        },
    })

    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
        },
    })
}
