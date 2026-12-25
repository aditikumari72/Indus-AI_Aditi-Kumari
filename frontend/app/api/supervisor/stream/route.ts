import { randomUUID } from 'node:crypto'
import dbConnect from '@/lib/mongodb'
import SupervisorRun from '@/lib/models/SupervisorRun'
import { registerActiveRun, unregisterActiveRun } from '@/lib/agents/cancellation'
import { runSupervisorGraph } from '@/lib/agents/supervisor-graph'
import { AgentError } from '@/lib/agent-tools/server'

export const runtime = 'nodejs'
export const maxDuration = 300

// POST { userId, goal, threadId? } → SSE stream of Supervisor LangGraph orchestration
export async function POST(req: Request) {
    const body = await req.json().catch(() => null)
    const userId = String(body?.userId ?? '').trim()
    const goal = String(body?.goal ?? '').trim().slice(0, 4000)
    const threadId = String(body?.threadId ?? '').trim() || randomUUID()

    if (!userId) return Response.json({ error: 'Please log in again.' }, { status: 401 })
    if (!goal) return Response.json({ error: 'Please enter a goal for the Supervisor Agent.' }, { status: 400 })

    const controller = registerActiveRun(threadId)
    const encoder = new TextEncoder()

    const stream = new ReadableStream({
        async start(ctrl) {
            const send = (event: string, data: unknown) => {
                try {
                    ctrl.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
                } catch {
                    // client disconnected
                }
            }

            let dbReady = false
            try {
                await dbConnect()
                await SupervisorRun.findOneAndUpdate(
                    { threadId },
                    {
                        $set: {
                            threadId,
                            correlationId: threadId,
                            userId,
                            goal,
                            status: 'running',
                            error: '',
                        },
                    },
                    { upsert: true, new: true },
                )
                dbReady = true
            } catch (e) {
                console.warn('SupervisorRun initial save skipped:', (e as Error).message)
            }

            try {
                const result = await runSupervisorGraph({
                    goal,
                    userId,
                    threadId,
                    signal: controller.signal,
                    onEvent: ev => send(ev.type, ev),
                    onCheckpoint: async snapshot => {
                        if (!dbReady) return
                        try {
                            await SupervisorRun.updateOne({ threadId, userId }, { $set: snapshot })
                        } catch {
                            // non-fatal checkpoint failure
                        }
                    },
                })

                if (dbReady) {
                    await SupervisorRun.updateOne(
                        { threadId, userId },
                        {
                            $set: {
                                ...result,
                                status: 'completed',
                            },
                        },
                    ).catch(() => {})
                }
                send('done', { threadId })
            } catch (e) {
                const err = e as Error
                const cancelled = controller.signal.aborted || /cancelled/i.test(err.message)
                if (dbReady) {
                    await SupervisorRun.updateOne(
                        { threadId, userId },
                        {
                            $set: {
                                status: cancelled ? 'cancelled' : 'failed',
                                error: cancelled ? 'Cancelled by user' : err.message,
                            },
                        },
                    ).catch(() => {})
                }
                if (cancelled) {
                    send('cancelled', { threadId, reason: 'Workflow cancelled by user.' })
                } else {
                    const status = e instanceof AgentError ? e.status : 500
                    send('error', {
                        error: status === 500 ? 'Supervisor execution failed. Please try again.' : err.message,
                    })
                }
            } finally {
                unregisterActiveRun(threadId)
                try { ctrl.close() } catch {}
            }
        },
        cancel() {
            controller.abort('Client disconnected')
            unregisterActiveRun(threadId)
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
