import { NextResponse } from 'next/server'
import mongoose from 'mongoose'
import dbConnect from '@/lib/mongodb'
import Memory from '@/lib/models/Memory'
import { buildMemoryEmbedding, containsSensitiveSecret, rankMemories } from '@/lib/memory/memory-store'

export const runtime = 'nodejs'

// GET /api/memory?userId=&type=&q=
export async function GET(req: Request) {
    const { searchParams } = new URL(req.url)
    const userId = searchParams.get('userId')?.trim()
    const type = searchParams.get('type')?.trim()
    const q = searchParams.get('q')?.trim()

    if (!userId) return NextResponse.json({ error: 'userId is required' }, { status: 400 })

    try {
        await dbConnect()
        const filter: Record<string, any> = { userId }
        if (type && ['semantic', 'episodic', 'preference', 'project'].includes(type)) filter.type = type
        const memories = await Memory.find(filter)
            .sort({ updatedAt: -1 })
            .limit(100)
            .lean()

        if (q) {
            return NextResponse.json({ memories: rankMemories(q, memories as any[], 20) })
        }
        return NextResponse.json({ memories })
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message || 'Could not load memories.' }, { status: 503 })
    }
}

// POST /api/memory { userId, type, content, tags?, importance?, expiresInDays? }
export async function POST(req: Request) {
    const body = await req.json().catch(() => null)
    const userId = String(body?.userId ?? '').trim()
    const content = String(body?.content ?? '').trim().slice(0, 2000)
    const type = ['semantic', 'episodic', 'preference', 'project'].includes(body?.type) ? body.type : 'semantic'
    const tags = Array.isArray(body?.tags) ? body.tags.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 8) : []
    const importance = Math.min(5, Math.max(1, Math.round(Number(body?.importance) || 3)))
    const expiresInDays = Number(body?.expiresInDays)

    if (!userId) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 })
    if (!content) return NextResponse.json({ error: 'Memory content is required.' }, { status: 400 })
    if (containsSensitiveSecret(content)) {
        return NextResponse.json(
            { error: 'Blocked: do not store passwords, API keys, tokens, or payment credentials in AI memory.' },
            { status: 400 },
        )
    }

    try {
        await dbConnect()
        const expiresAt = Number.isFinite(expiresInDays) && expiresInDays > 0
            ? new Date(Date.now() + expiresInDays * 86_400_000)
            : null
        const memory = await Memory.create({
            userId,
            type,
            content,
            tags,
            importance,
            source: 'user',
            embedding: buildMemoryEmbedding(content, tags),
            expiresAt,
        })
        return NextResponse.json({ memory }, { status: 201 })
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message || 'Could not save memory.' }, { status: 500 })
    }
}

// PATCH /api/memory { userId, id, content?, type?, tags?, importance? }
export async function PATCH(req: Request) {
    const body = await req.json().catch(() => null)
    const userId = String(body?.userId ?? '').trim()
    const id = String(body?.id ?? '').trim()
    if (!userId || !id || !mongoose.isValidObjectId(id)) {
        return NextResponse.json({ error: 'Valid userId and id are required.' }, { status: 400 })
    }

    const update: Record<string, any> = {}
    if (typeof body?.content === 'string') {
        const clean = body.content.trim().slice(0, 2000)
        if (!clean) return NextResponse.json({ error: 'Content cannot be empty.' }, { status: 400 })
        if (containsSensitiveSecret(clean)) {
            return NextResponse.json({ error: 'Blocked: sensitive credentials cannot be stored in memory.' }, { status: 400 })
        }
        update.content = clean
        update.embedding = buildMemoryEmbedding(clean, Array.isArray(body?.tags) ? body.tags : [])
    }
    if (['semantic', 'episodic', 'preference', 'project'].includes(body?.type)) update.type = body.type
    if (Array.isArray(body?.tags)) update.tags = body.tags.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 8)
    if (body?.importance !== undefined) update.importance = Math.min(5, Math.max(1, Math.round(Number(body.importance) || 3)))

    try {
        await dbConnect()
        const memory = await Memory.findOneAndUpdate({ _id: id, userId }, { $set: update }, { new: true }).lean()
        if (!memory) return NextResponse.json({ error: 'Memory not found.' }, { status: 404 })
        return NextResponse.json({ memory })
    } catch {
        return NextResponse.json({ error: 'Could not update memory.' }, { status: 500 })
    }
}

// DELETE /api/memory?userId=&id=
export async function DELETE(req: Request) {
    const { searchParams } = new URL(req.url)
    const userId = searchParams.get('userId')?.trim()
    const id = searchParams.get('id')?.trim()
    if (!userId || !id || !mongoose.isValidObjectId(id)) {
        return NextResponse.json({ error: 'Valid userId and id are required.' }, { status: 400 })
    }
    try {
        await dbConnect()
        const deleted = await Memory.findOneAndDelete({ _id: id, userId })
        if (!deleted) return NextResponse.json({ error: 'Memory not found.' }, { status: 404 })
        return NextResponse.json({ ok: true })
    } catch {
        return NextResponse.json({ error: 'Could not delete memory.' }, { status: 503 })
    }
}
