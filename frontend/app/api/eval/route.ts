import { NextResponse } from 'next/server'
import dbConnect from '@/lib/mongodb'
import AgentRun from '@/lib/models/AgentRun'
import SupervisorRun from '@/lib/models/SupervisorRun'
import KnowledgeDoc from '@/lib/models/KnowledgeDoc'
import Memory from '@/lib/models/Memory'
import GraphEntity from '@/lib/models/GraphEntity'
import AuditLog from '@/lib/models/AuditLog'
import { computeEvaluationMetrics } from '@/lib/eval/metrics'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET /api/eval?userId= → 100% real aggregated metrics from MongoDB records
export async function GET(req: Request) {
    const userId = new URL(req.url).searchParams.get('userId')?.trim()
    if (!userId) return NextResponse.json({ error: 'userId is required' }, { status: 400 })

    try {
        await dbConnect()
        const [agentRuns, supervisorRuns, docsCount, memoriesCount, entitiesCount, auditLogs] = await Promise.all([
            AgentRun.find({ userId }).select('tool output createdAt').sort({ createdAt: -1 }).limit(200).lean(),
            SupervisorRun.find({ userId }).select('status metrics createdAt').sort({ createdAt: -1 }).limit(200).lean(),
            KnowledgeDoc.countDocuments({ userId }),
            Memory.countDocuments({ userId }),
            GraphEntity.countDocuments({ userId }),
            AuditLog.find({ userId }).select('action resource status ip detail createdAt').sort({ createdAt: -1 }).limit(20).lean(),
        ])

        const metrics = computeEvaluationMetrics({
            agentRuns: agentRuns as any[],
            supervisorRuns: supervisorRuns as any[],
        })

        return NextResponse.json({
            metrics,
            counts: { docsCount, memoriesCount, entitiesCount },
            auditLogs,
            generatedAt: new Date().toISOString(),
        })
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message || 'Could not compute evaluation metrics.' }, { status: 503 })
    }
}
