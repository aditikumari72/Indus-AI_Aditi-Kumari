'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Activity, ShieldCheck, RefreshCw, Loader2 } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { Logo } from '@/components/brand/Logo'
import { ApiQuotaPill, useApiQuota } from '@/components/ApiQuotaBadge'

type EvalData = {
    metrics: {
        totalAgentRuns: number
        totalSupervisorRuns: number
        supervisorSuccessRate: number
        supervisorRetryRate: number
        avgLatencyMs: number
        p50LatencyMs: number
        p95LatencyMs: number
        avgCredibilityScore: number
        criticPassRate: number
        toolBreakdown: Array<{ tool: string; runs: number }>
    }
    counts: { docsCount: number; memoriesCount: number; entitiesCount: number }
    auditLogs: Array<{ action: string; resource: string; status: string; ip: string; detail: string; createdAt: string }>
    generatedAt: string
}

export default function EvalDashboardPage() {
    const router = useRouter()
    const { quota } = useApiQuota()
    const [user, setUser] = useState<{ id: string } | null>(null)
    const [data, setData] = useState<EvalData | null>(null)
    const [loading, setLoading] = useState(false)

    const load = useCallback(async (uid: string) => {
        setLoading(true)
        try {
            const r = await fetch(`/api/eval?userId=${encodeURIComponent(uid)}`, { cache: 'no-store' })
            if (r.ok) setData(await r.json())
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        try {
            const u = JSON.parse(localStorage.getItem('currentUser') || 'null')
            if (!u?.id) { router.replace('/login'); return }
            setUser(u)
            load(u.id)
        } catch {
            router.replace('/login')
        }
    }, [router, load])

    const m = data?.metrics

    return (
        <div className="min-h-screen bg-[#f6f6fb] text-slate-900 dark:bg-[#0b0a17] dark:text-white">
            <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl dark:border-white/10 dark:bg-[#0b0a17]/80">
                <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-3 px-4 sm:px-6">
                    <Link href="/dashboard?mode=agent" className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5">
                        <ArrowLeft size={16} /> Agent Hub
                    </Link>
                    <Logo size={26} />
                    <span className="hidden rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 sm:inline dark:bg-amber-500/15 dark:text-amber-300">
                        Evaluation &amp; Security Audit
                    </span>
                    <div className="ml-auto flex items-center gap-2.5">
                        <ApiQuotaPill quota={quota} />
                        <button
                            onClick={() => user && load(user.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5"
                        >
                            {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Refresh
                        </button>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6">
                <div>
                    <h1 className="flex items-center gap-2 text-2xl font-bold"><Activity size={22} className="text-indigo-500" /> Real Execution Metrics</h1>
                    <p className="mt-1 text-sm text-slate-500">All numbers are aggregated live from your MongoDB records (zero fabricated benchmarks).</p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <MetricCard label="Agent Runs" value={String(m?.totalAgentRuns ?? 0)} />
                    <MetricCard label="Supervisor Runs" value={String(m?.totalSupervisorRuns ?? 0)} sub={`${m?.supervisorSuccessRate ?? 0}% success`} />
                    <MetricCard label="Latency (P50 / P95)" value={`${((m?.p50LatencyMs ?? 0) / 1000).toFixed(1)}s / ${((m?.p95LatencyMs ?? 0) / 1000).toFixed(1)}s`} sub={`Avg ${((m?.avgLatencyMs ?? 0) / 1000).toFixed(1)}s`} />
                    <MetricCard label="Research Credibility" value={`${m?.avgCredibilityScore ?? 0}/100`} sub={`Critic pass ${m?.criticPassRate ?? 0}%`} />
                </div>

                <div className="grid gap-6 lg:grid-cols-2">
                    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                        <h2 className="mb-4 text-sm font-semibold">Agent Tool Usage Breakdown</h2>
                        {m && m.toolBreakdown.length > 0 ? (
                            <div className="h-[260px] w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={m.toolBreakdown}>
                                        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                                        <XAxis dataKey="tool" tick={{ fontSize: 12 }} />
                                        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                                        <Tooltip />
                                        <Bar dataKey="runs" fill="#6366f1" radius={[6, 6, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        ) : (
                            <p className="py-16 text-center text-sm text-slate-500">Run an agent tool to populate real usage analytics.</p>
                        )}
                    </section>

                    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold"><ShieldCheck size={16} className="text-emerald-500" /> Recent Security Audit Logs</h2>
                        {data && data.auditLogs.length > 0 ? (
                            <ul className="max-h-[260px] space-y-2 overflow-y-auto text-xs">
                                {data.auditLogs.map((l, i) => (
                                    <li key={i} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-white/10">
                                        <div>
                                            <span className="font-semibold">{l.action}</span>
                                            {l.resource && <span className="ml-2 text-slate-500">{l.resource}</span>}
                                        </div>
                                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                            l.status === 'allow' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                                        }`}>{l.status}</span>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="py-16 text-center text-sm text-slate-500">No audit events recorded yet for this account.</p>
                        )}
                    </section>
                </div>

                {data && (
                    <div className="grid gap-4 sm:grid-cols-3">
                        <MetricCard label="Indexed RAG Documents" value={String(data.counts.docsCount)} />
                        <MetricCard label="Stored Long-Term Memories" value={String(data.counts.memoriesCount)} />
                        <MetricCard label="Knowledge Graph Entities" value={String(data.counts.entitiesCount)} />
                    </div>
                )}
            </main>
        </div>
    )
}

function MetricCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
    return (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
            <p className="mt-1.5 text-2xl font-bold">{value}</p>
            {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
        </div>
    )
}
