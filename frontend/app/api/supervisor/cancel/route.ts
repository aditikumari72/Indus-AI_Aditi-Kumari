import { NextResponse } from 'next/server'
import dbConnect from '@/lib/mongodb'
import SupervisorRun from '@/lib/models/SupervisorRun'
import { cancelActiveRun } from '@/lib/agents/cancellation'

export const runtime = 'nodejs'

export async function POST(req: Request) {
    const body = await req.json().catch(() => null)
    const threadId = String(body?.threadId ?? '').trim()
    const userId = String(body?.userId ?? '').trim()

    if (!threadId || !userId) {
        return NextResponse.json({ error: 'threadId and userId are required.' }, { status: 400 })
    }

    const aborted = cancelActiveRun(threadId, 'Cancelled by user')

    try {
        await dbConnect()
        await SupervisorRun.updateOne(
            { threadId, userId, status: 'running' },
            { $set: { status: 'cancelled', error: 'Cancelled by user' } },
        )
    } catch {
        // non-fatal
    }

    return NextResponse.json({ ok: true, aborted, threadId })
}
