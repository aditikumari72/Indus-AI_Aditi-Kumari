import { NextResponse } from 'next/server'
import dbConnect from '@/lib/mongodb'
import SupervisorRun from '@/lib/models/SupervisorRun'

export const runtime = 'nodejs'

export async function GET(req: Request) {
    const { searchParams } = new URL(req.url)
    const userId = searchParams.get('userId')?.trim()
    const threadId = searchParams.get('threadId')?.trim()

    if (!userId) return NextResponse.json({ error: 'userId is required' }, { status: 400 })

    try {
        await dbConnect()
        if (threadId) {
            const run = await SupervisorRun.findOne({ threadId, userId }).lean()
            if (!run) return NextResponse.json({ error: 'Supervisor run not found' }, { status: 404 })
            return NextResponse.json({ run })
        }

        const runs = await SupervisorRun.find({ userId })
            .select('threadId goal intent complexity status metrics createdAt updatedAt')
            .sort({ createdAt: -1 })
            .limit(20)
            .lean()
        return NextResponse.json({ runs })
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message || 'Could not load runs' }, { status: 503 })
    }
}
