import { NextResponse } from 'next/server'
import dbConnect from '@/lib/mongodb'
import GraphEntity from '@/lib/models/GraphEntity'
import KnowledgeDoc from '@/lib/models/KnowledgeDoc'
import Memory from '@/lib/models/Memory'
import AgentRun from '@/lib/models/AgentRun'
import SupervisorRun from '@/lib/models/SupervisorRun'
import { extractGraphFromTexts, type EntityType } from '@/lib/knowledge-graph/graph-builder'

export const runtime = 'nodejs'

// GET /api/knowledge-graph?userId=&type=
export async function GET(req: Request) {
    const { searchParams } = new URL(req.url)
    const userId = searchParams.get('userId')?.trim()
    const type = searchParams.get('type')?.trim()
    if (!userId) return NextResponse.json({ error: 'userId is required' }, { status: 400 })

    try {
        await dbConnect()
        const filter: Record<string, any> = { userId }
        if (type) filter.type = type
        const entities = await GraphEntity.find(filter).sort({ weight: -1, updatedAt: -1 }).limit(120).lean()
        return NextResponse.json({ entities })
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message || 'Could not load graph.' }, { status: 503 })
    }
}

// POST /api/knowledge-graph { userId } → extract & sync entities/relationships from user's real data
export async function POST(req: Request) {
    const body = await req.json().catch(() => null)
    const userId = String(body?.userId ?? '').trim()
    if (!userId) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 })

    try {
        await dbConnect()
        const [docs, memories, agentRuns, supervisorRuns] = await Promise.all([
            KnowledgeDoc.find({ userId }).select('title summary').limit(30).lean(),
            Memory.find({ userId }).select('type content').limit(40).lean(),
            AgentRun.find({ userId }).select('tool title').limit(30).lean(),
            SupervisorRun.find({ userId }).select('goal').limit(20).lean(),
        ])

        const items: Array<{ label: string; type: EntityType; text: string; source: string }> = []
        for (const d of docs as any[]) {
            items.push({ label: d.title, type: 'document', text: `${d.title} ${d.summary || ''}`, source: 'knowledge' })
        }
        for (const m of memories as any[]) {
            const t: EntityType = m.type === 'project' ? 'project' : m.type === 'preference' ? 'goal' : 'topic'
            items.push({ label: String(m.content).slice(0, 36), type: t, text: String(m.content), source: 'memory' })
        }
        for (const r of agentRuns as any[]) {
            items.push({ label: r.title || r.tool, type: 'task', text: `${r.tool} ${r.title || ''}`, source: 'agent-run' })
        }
        for (const s of supervisorRuns as any[]) {
            items.push({ label: String(s.goal).slice(0, 36), type: 'goal', text: String(s.goal), source: 'supervisor' })
        }

        const extracted = extractGraphFromTexts(items)
        for (const e of extracted) {
            await GraphEntity.findOneAndUpdate(
                { userId, key: e.key },
                {
                    $set: {
                        userId,
                        key: e.key,
                        label: e.label,
                        type: e.type,
                        source: e.source,
                        relations: e.relations,
                        weight: Math.max(1, e.relations.length + 1),
                    },
                },
                { upsert: true, new: true },
            )
        }

        const entities = await GraphEntity.find({ userId }).sort({ weight: -1, updatedAt: -1 }).limit(120).lean()
        return NextResponse.json({ synced: extracted.length, entities })
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message || 'Graph sync failed.' }, { status: 500 })
    }
}
