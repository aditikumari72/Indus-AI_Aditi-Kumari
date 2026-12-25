import { NextResponse } from 'next/server'
import mongoose from 'mongoose'
import dbConnect from '@/lib/mongodb'
import Approval from '@/lib/models/Approval'
import AuditLog from '@/lib/models/AuditLog'

export const runtime = 'nodejs'

// GET /api/approvals?userId=&status=
export async function GET(req: Request) {
    const { searchParams } = new URL(req.url)
    const userId = searchParams.get('userId')?.trim()
    const status = searchParams.get('status')?.trim()
    if (!userId) return NextResponse.json({ error: 'userId is required' }, { status: 400 })

    try {
        await dbConnect()
        const filter: Record<string, any> = { userId }
        if (status && ['pending', 'approved', 'rejected'].includes(status)) filter.status = status
        const approvals = await Approval.find(filter).sort({ createdAt: -1 }).limit(50).lean()
        return NextResponse.json({ approvals })
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message || 'Could not load approvals.' }, { status: 503 })
    }
}

// PATCH /api/approvals { userId, id, decision: 'approved' | 'rejected', note? }
export async function PATCH(req: Request) {
    const body = await req.json().catch(() => null)
    const userId = String(body?.userId ?? '').trim()
    const id = String(body?.id ?? '').trim()
    const decision = body?.decision
    const note = String(body?.note ?? '').trim().slice(0, 400)

    if (!userId || !id || !mongoose.isValidObjectId(id)) {
        return NextResponse.json({ error: 'Valid userId and id are required.' }, { status: 400 })
    }
    if (decision !== 'approved' && decision !== 'rejected') {
        return NextResponse.json({ error: 'decision must be "approved" or "rejected".' }, { status: 400 })
    }

    try {
        await dbConnect()
        const approval = await Approval.findOneAndUpdate(
            { _id: id, userId },
            { $set: { status: decision, decisionNote: note, decidedAt: new Date() } },
            { new: true },
        ).lean()
        if (!approval) return NextResponse.json({ error: 'Approval request not found.' }, { status: 404 })

        await AuditLog.create({
            userId,
            action: `hitl.${decision}`,
            resource: (approval as any).toolName,
            status: decision === 'approved' ? 'allow' : 'deny',
            detail: note || `Decision on approval ${id}`,
        }).catch(() => {})

        return NextResponse.json({ approval })
    } catch {
        return NextResponse.json({ error: 'Could not update approval.' }, { status: 500 })
    }
}
