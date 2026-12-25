import { NextResponse } from 'next/server'
import mongoose from 'mongoose'
import dbConnect from '@/lib/mongodb'
import KnowledgeDoc from '@/lib/models/KnowledgeDoc'
import { chunkPages } from '@/lib/rag/rag-engine'

export const runtime = 'nodejs'

// GET /api/knowledge?userId=&knowledgeBase= → list user's indexed documents (strict user isolation)
export async function GET(req: Request) {
    const { searchParams } = new URL(req.url)
    const userId = searchParams.get('userId')?.trim()
    const kb = searchParams.get('knowledgeBase')?.trim()
    if (!userId) return NextResponse.json({ error: 'userId is required' }, { status: 400 })

    try {
        await dbConnect()
        const docs = await KnowledgeDoc.find({ userId, ...(kb ? { knowledgeBase: kb } : {}) })
            .select('title fileName fileType sizeBytes pageCount chunkCount knowledgeBase summary indexedAt createdAt')
            .sort({ createdAt: -1 })
            .limit(50)
            .lean()
        return NextResponse.json({ docs })
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message || 'Could not load documents.' }, { status: 503 })
    }
}

// POST /api/knowledge (multipart: userId, file, knowledgeBase?, title?) → extract, chunk, embed, save
export async function POST(req: Request) {
    try {
        const form = await req.formData()
        const userId = String(form.get('userId') ?? '').trim()
        const kb = String(form.get('knowledgeBase') ?? 'default').trim().slice(0, 60) || 'default'
        const file = form.get('file')

        if (!userId) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 })
        if (!(file instanceof File)) return NextResponse.json({ error: 'No file uploaded.' }, { status: 400 })
        if (file.size > 8 * 1024 * 1024) return NextResponse.json({ error: 'File exceeds 8 MB limit.' }, { status: 413 })

        const fileName = file.name || 'document.txt'
        const lower = fileName.toLowerCase()
        let pages: Array<{ page: number; text: string }> = []
        let fileType = 'txt'

        if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
            fileType = 'pdf'
            const { extractText, getDocumentProxy } = await import('unpdf')
            const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()))
            const out = await extractText(pdf, { mergePages: false })
            const arr = Array.isArray(out.text) ? out.text : [out.text]
            pages = arr.map((t, i) => ({ page: i + 1, text: String(t || '') }))
        } else if (/\.(txt|md|markdown|csv|json|py|js|ts|tsx|jsx|java|cpp|sql)$/.test(lower) || file.type.startsWith('text/')) {
            fileType = lower.split('.').pop() || 'txt'
            const text = await file.text()
            pages = [{ page: 1, text }]
        } else {
            return NextResponse.json({ error: 'Unsupported format. Upload PDF, TXT, MD, CSV, JSON, or code files.' }, { status: 415 })
        }

        const chunks = chunkPages(pages)
        if (!chunks.length) {
            return NextResponse.json({ error: 'No readable text found (scanned image PDFs need OCR).' }, { status: 422 })
        }

        const title = String(form.get('title') ?? '').trim().slice(0, 180) || fileName.replace(/\.[^.]+$/, '')
        const summary = chunks[0].text.slice(0, 220) + (chunks[0].text.length > 220 ? '…' : '')

        await dbConnect()
        const doc = await KnowledgeDoc.create({
            userId,
            knowledgeBase: kb,
            title,
            fileName,
            fileType,
            sizeBytes: file.size,
            pageCount: pages.length,
            summary,
            chunks,
            chunkCount: chunks.length,
            indexedAt: new Date(),
        })

        return NextResponse.json({
            doc: {
                _id: doc._id,
                title: doc.title,
                fileName: doc.fileName,
                fileType: doc.fileType,
                sizeBytes: doc.sizeBytes,
                pageCount: doc.pageCount,
                chunkCount: doc.chunkCount,
                knowledgeBase: doc.knowledgeBase,
                summary: doc.summary,
                indexedAt: doc.indexedAt,
            },
        }, { status: 201 })
    } catch (e) {
        console.error('Knowledge ingest error:', (e as Error).message)
        return NextResponse.json({ error: 'Could not index this document.' }, { status: 500 })
    }
}

// DELETE /api/knowledge?userId=&id=
export async function DELETE(req: Request) {
    const { searchParams } = new URL(req.url)
    const userId = searchParams.get('userId')?.trim()
    const id = searchParams.get('id')?.trim()
    if (!userId || !id || !mongoose.isValidObjectId(id)) {
        return NextResponse.json({ error: 'Valid userId and id are required' }, { status: 400 })
    }
    try {
        await dbConnect()
        const deleted = await KnowledgeDoc.findOneAndDelete({ _id: id, userId })
        if (!deleted) return NextResponse.json({ error: 'Document not found' }, { status: 404 })
        return NextResponse.json({ ok: true })
    } catch {
        return NextResponse.json({ error: 'Could not delete document.' }, { status: 503 })
    }
}
