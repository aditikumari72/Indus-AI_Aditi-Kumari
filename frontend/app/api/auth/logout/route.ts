import { NextResponse } from 'next/server'
import { buildClearSessionCookieHeader } from '@/lib/security/security'

export async function POST() {
    return NextResponse.json(
        { ok: true },
        { status: 200, headers: { 'Set-Cookie': buildClearSessionCookieHeader() } },
    )
}
