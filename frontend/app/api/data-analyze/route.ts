import { NextResponse } from 'next/server'
import { analyzeRows, parseCsv } from '@/lib/data/analyzer'

export const runtime = 'nodejs'

// POST multipart (file) OR JSON { csv?: string, rows?: object[] } → real deterministic EDA stats
export async function POST(req: Request) {
    try {
        const ct = req.headers.get('content-type') || ''
        let rows: Array<Record<string, unknown>> = []

        if (ct.includes('multipart/form-data')) {
            const form = await req.formData()
            const file = form.get('file')
            if (!(file instanceof File)) return NextResponse.json({ error: 'No file uploaded.' }, { status: 400 })
            if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: 'File exceeds 5 MB limit.' }, { status: 413 })
            const text = await file.text()
            if (file.name.toLowerCase().endsWith('.json')) {
                const parsed = JSON.parse(text)
                rows = Array.isArray(parsed) ? parsed : [parsed]
            } else {
                rows = parseCsv(text)
            }
        } else {
            const body = await req.json().catch(() => null)
            if (Array.isArray(body?.rows)) {
                rows = body.rows
            } else if (typeof body?.csv === 'string') {
                rows = parseCsv(body.csv)
            } else {
                return NextResponse.json({ error: 'Provide csv string, rows array, or upload a CSV/JSON file.' }, { status: 400 })
            }
        }

        if (!rows.length) {
            return NextResponse.json({ error: 'Dataset is empty or invalid CSV/JSON.' }, { status: 400 })
        }
        const capped = rows.slice(0, 5000)
        const analysis = analyzeRows(capped)
        return NextResponse.json({ analysis, truncated: rows.length > 5000 })
    } catch (e) {
        return NextResponse.json({ error: (e as Error).message || 'Could not analyze dataset.' }, { status: 400 })
    }
}
