import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
    const apiKey = process.env.OPENROUTER_API_KEY?.trim()
    if (!apiKey || apiKey.startsWith('your_')) {
        return NextResponse.json({
            status: 'unconfigured',
            isFreeTier: true,
            freeDaily: null,
            creditsRemainingUsd: null,
            exhausted: true,
            message: 'OPENROUTER_API_KEY is not configured.',
        })
    }

    try {
        const res = await fetch('https://openrouter.ai/api/v1/key', {
            headers: { Authorization: `Bearer ${apiKey}` },
            cache: 'no-store',
            signal: AbortSignal.timeout(8_000),
        })

        if (res.status === 401 || res.status === 403) {
            return NextResponse.json({
                status: 'exhausted',
                isFreeTier: true,
                freeDaily: null,
                creditsRemainingUsd: 0,
                exhausted: true,
                message: 'OpenRouter API key is invalid or revoked.',
            })
        }

        if (!res.ok) {
            return NextResponse.json({
                status: 'error',
                isFreeTier: true,
                freeDaily: null,
                creditsRemainingUsd: null,
                exhausted: false,
                message: `Could not check quota (HTTP ${res.status}).`,
            })
        }

        const json = await res.json()
        const d = json?.data || {}
        const isFreeTier = Boolean(d.is_free_tier)
        const freeRaw = d.free_model_daily_requests
        const freeDaily = freeRaw && typeof freeRaw.limit === 'number'
            ? {
                used: Number(freeRaw.used ?? 0),
                limit: Number(freeRaw.limit),
                remaining: Math.max(0, Number(freeRaw.remaining ?? (freeRaw.limit - (freeRaw.used ?? 0)))),
            }
            : null

        const creditsRemainingUsd = typeof d.limit_remaining === 'number' ? Number(d.limit_remaining) : null

        const exhausted = isFreeTier
            ? Boolean(freeDaily && freeDaily.remaining <= 0)
            : Boolean(creditsRemainingUsd !== null && creditsRemainingUsd <= 0)

        const low = !exhausted && (
            (isFreeTier && freeDaily !== null && freeDaily.remaining <= 10) ||
            (!isFreeTier && creditsRemainingUsd !== null && creditsRemainingUsd < 0.5)
        )

        const status = exhausted ? 'exhausted' : low ? 'low' : 'ok'
        const message = exhausted
            ? isFreeTier && freeDaily
                ? `OpenRouter free daily limit reached (${freeDaily.used}/${freeDaily.limit} used). Add credits or switch OPENROUTER_API_KEY to continue.`
                : 'OpenRouter credit limit exhausted.'
            : low && freeDaily
                ? `Low free API quota: only ${freeDaily.remaining}/${freeDaily.limit} requests left today.`
                : ''

        return NextResponse.json({
            status,
            isFreeTier,
            freeDaily,
            creditsRemainingUsd,
            exhausted,
            message,
        })
    } catch {
        return NextResponse.json({
            status: 'error',
            isFreeTier: true,
            freeDaily: null,
            creditsRemainingUsd: null,
            exhausted: false,
            message: 'Quota check timed out.',
        })
    }
}
