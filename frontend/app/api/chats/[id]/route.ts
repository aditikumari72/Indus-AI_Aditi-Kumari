import { NextResponse } from 'next/server'
import mongoose from 'mongoose'
import dbConnect from '@/lib/mongodb'
import Chat from '@/lib/models/Chat'
import AuditLog from '@/lib/models/AuditLog'
import { getClientIp, getSessionFromRequest } from '@/lib/security/security'

function checkChatOwnership(req: Request, chatUserId: string): { ok: boolean; status: number } {
    const session = getSessionFromRequest(req)
    if (session) {
        return String(chatUserId) === session.userId ? { ok: true, status: 200 } : { ok: false, status: 403 }
    }
    // Backward-compatible transition: if an older login has no cookie yet, enforce explicit userId match if provided.
    const urlUserId = new URL(req.url).searchParams.get('userId')?.trim()
    if (urlUserId) {
        return String(chatUserId) === urlUserId ? { ok: true, status: 200 } : { ok: false, status: 403 }
    }
    return { ok: true, status: 200 }
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: 'Invalid chat id' }, { status: 400 })
    try {
        await dbConnect()
        const chat: any = await Chat.findById(id).lean()
        if (!chat) return NextResponse.json({ error: 'Chat not found' }, { status: 404 })

        const own = checkChatOwnership(req, String(chat.userId))
        if (!own.ok) {
            await AuditLog.create({ action: 'chat.read', resource: id, status: 'deny', ip: getClientIp(req), detail: 'idor_blocked' }).catch(() => {})
            return NextResponse.json({ error: 'Forbidden' }, { status: own.status })
        }
        return NextResponse.json({ chat }, { status: 200 })
    } catch (error) {
        console.error(`GET /api/chats/${id} error:`, (error as Error).message)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: 'Invalid chat id' }, { status: 400 })
    try {
        await dbConnect()
        const existing: any = await Chat.findById(id).select('userId').lean()
        if (!existing) return NextResponse.json({ error: 'Chat not found' }, { status: 404 })

        const own = checkChatOwnership(req, String(existing.userId))
        if (!own.ok) return NextResponse.json({ error: 'Forbidden' }, { status: own.status })

        const body = await req.json().catch(() => ({}))
        const updateData: Record<string, any> = {}
        if (body.messages !== undefined && Array.isArray(body.messages)) {
            updateData.messages = body.messages
        }
        if (body.name !== undefined && typeof body.name === 'string') {
            updateData.name = body.name.slice(0, 120)
        }

        const chat = await Chat.findByIdAndUpdate(id, updateData, { new: true, runValidators: true }).lean()
        return NextResponse.json({ chat }, { status: 200 })
    } catch (error) {
        console.error(`PUT /api/chats/${id} error:`, (error as Error).message)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: 'Invalid chat id' }, { status: 400 })
    try {
        await dbConnect()
        const existing: any = await Chat.findById(id).select('userId').lean()
        if (!existing) return NextResponse.json({ error: 'Chat not found' }, { status: 404 })

        const own = checkChatOwnership(req, String(existing.userId))
        if (!own.ok) {
            await AuditLog.create({ action: 'chat.delete', resource: id, status: 'deny', ip: getClientIp(req), detail: 'idor_blocked' }).catch(() => {})
            return NextResponse.json({ error: 'Forbidden' }, { status: own.status })
        }

        await Chat.findByIdAndDelete(id)
        return NextResponse.json({ success: true }, { status: 200 })
    } catch (error) {
        console.error(`DELETE /api/chats/${id} error:`, (error as Error).message)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
