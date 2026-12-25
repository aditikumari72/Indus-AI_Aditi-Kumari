'use client'

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Zap } from 'lucide-react'

export type QuotaInfo = {
    status: 'ok' | 'low' | 'exhausted' | 'unconfigured' | 'error'
    isFreeTier: boolean
    freeDaily: { used: number; limit: number; remaining: number } | null
    creditsRemainingUsd: number | null
    exhausted: boolean
    message: string
}

export function triggerQuotaRefresh() {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('indus:quota-refresh'))
    }
}

export function useApiQuota() {
    const [quota, setQuota] = useState<QuotaInfo | null>(null)

    const refresh = useCallback(async () => {
        try {
            const res = await fetch('/api/quota', { cache: 'no-store' })
            if (!res.ok) return
            const data: QuotaInfo = await res.json()
            setQuota(data)
        } catch {
            // silent fail so quota polling never breaks UI
        }
    }, [])

    useEffect(() => {
        refresh()
        const onRefresh = () => { refresh() }
        window.addEventListener('indus:quota-refresh', onRefresh)
        return () => window.removeEventListener('indus:quota-refresh', onRefresh)
    }, [refresh])

    return { quota, refresh }
}

export function ApiQuotaPill({ quota }: { quota: QuotaInfo | null }) {
    if (!quota || quota.status === 'error') return null

    if (quota.exhausted) {
        return (
            <span
                title={quota.message}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300"
            >
                <AlertTriangle size={12} className="shrink-0" />
                {quota.freeDaily ? `Limit 0/${quota.freeDaily.limit}` : 'API Limit Reached'}
            </span>
        )
    }

    if (quota.isFreeTier && quota.freeDaily) {
        const isLow = quota.status === 'low'
        return (
            <span
                title={`OpenRouter free tier: ${quota.freeDaily.remaining} of ${quota.freeDaily.limit} daily requests remaining`}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                    isLow
                        ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200'
                        : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                }`}
            >
                <Zap size={11} className={isLow ? 'text-amber-500' : 'text-violet-500'} />
                {quota.freeDaily.remaining}/{quota.freeDaily.limit} free left
            </span>
        )
    }

    if (quota.creditsRemainingUsd !== null) {
        return (
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                <Zap size={11} className="text-emerald-500" />
                ${quota.creditsRemainingUsd.toFixed(2)} left
            </span>
        )
    }

    return null
}

export function ApiQuotaBanner({ quota }: { quota: QuotaInfo | null }) {
    if (!quota || (!quota.exhausted && quota.status !== 'low')) return null

    const isExhausted = quota.exhausted
    return (
        <div
            role="alert"
            className={`mt-4 flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-[13px] ${
                isExhausted
                    ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200'
                    : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200'
            }`}
        >
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <div>
                <span className="font-semibold">
                    {isExhausted ? 'API Limit Exhausted: ' : 'API Limit Warning: '}
                </span>
                <span>{quota.message}</span>
            </div>
        </div>
    )
}
