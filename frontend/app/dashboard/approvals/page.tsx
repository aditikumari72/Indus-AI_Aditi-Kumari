'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, CheckCircle2, Plug, ShieldAlert, XCircle, Clock } from 'lucide-react'
import { Logo } from '@/components/brand/Logo'

type McpTool = {
    name: string
    provider: string
    description: string
    access: 'read-only' | 'write'
    requiresApproval: boolean
    status: 'ready' | 'awaiting_configuration'
    missingKeys: string[]
}

type Approval = {
    _id: string
    toolName: string
    requestedByAgent: string
    summary: string
    payload: Record<string, unknown>
    status: 'pending' | 'approved' | 'rejected'
    decisionNote: string
    createdAt: string
}

export default function ApprovalsAndMcpPage() {
    const router = useRouter()
    const [user, setUser] = useState<{ id: string } | null>(null)
    const [tools, setTools] = useState<McpTool[]>([])
    const [approvals, setApprovals] = useState<Approval[]>([])

    const load = useCallback(async (uid: string) => {
        const [tr, ar] = await Promise.all([
            fetch('/api/mcp'),
            fetch(`/api/approvals?userId=${encodeURIComponent(uid)}`),
        ])
        if (tr.ok) {
            const j = await tr.json()
            setTools(j.tools || [])
        }
        if (ar.ok) {
            const j = await ar.json()
            setApprovals(j.approvals || [])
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

    const queueTestWrite = async (toolName: string) => {
        if (!user) return
        await fetch('/api/mcp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                userId: user.id,
                toolName,
                agent: 'supervisor',
                summary: `Test approval gate for write tool "${toolName}"`,
                payload: { previewOnly: true },
            }),
        })
        load(user.id)
    }

    const decide = async (id: string, decision: 'approved' | 'rejected') => {
        if (!user) return
        await fetch('/api/approvals', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: user.id, id, decision }),
        })
        load(user.id)
    }

    return (
        <div className="min-h-screen bg-[#f6f6fb] text-slate-900 dark:bg-[#0b0a17] dark:text-white">
            <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl dark:border-white/10 dark:bg-[#0b0a17]/80">
                <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-3 px-4 sm:px-6">
                    <Link href="/dashboard?mode=agent" className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5">
                        <ArrowLeft size={16} /> Agent Hub
                    </Link>
                    <Logo size={26} />
                    <span className="hidden rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 sm:inline dark:bg-indigo-500/15 dark:text-indigo-300">
                        MCP Registry &amp; HITL Approvals
                    </span>
                </div>
            </header>

            <main className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-2">
                {/* HITL Approvals */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                    <h1 className="flex items-center gap-2 text-lg font-bold"><ShieldAlert size={18} className="text-amber-500" /> Human-in-the-Loop Approvals</h1>
                    <p className="mt-1 text-xs text-slate-500">All write-capable MCP actions pause here until explicitly approved or rejected.</p>

                    <div className="mt-4 space-y-3">
                        {approvals.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-white/15">
                                No approval requests queued yet. Click &ldquo;Request Approval&rdquo; on any write tool to test the gate.
                            </p>
                        ) : approvals.map(a => (
                            <div key={a._id} className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-sm font-semibold">{a.toolName}</span>
                                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                        a.status === 'pending'
                                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                                            : a.status === 'approved'
                                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                                : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                                    }`}>
                                        {a.status === 'pending' && <Clock size={10} />}
                                        {a.status}
                                    </span>
                                </div>
                                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{a.summary}</p>
                                {a.status === 'pending' && (
                                    <div className="mt-3 flex gap-2">
                                        <button onClick={() => decide(a._id, 'approved')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500">
                                            <CheckCircle2 size={13} /> Approve
                                        </button>
                                        <button onClick={() => decide(a._id, 'rejected')} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500">
                                            <XCircle size={13} /> Reject
                                        </button>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </section>

                {/* MCP Tool Registry */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                    <h2 className="flex items-center gap-2 text-lg font-bold"><Plug size={18} className="text-indigo-500" /> MCP Tool Registry ({tools.length})</h2>
                    <p className="mt-1 text-xs text-slate-500">Read-only vs write-capable separation with honest live credential health status.</p>

                    <div className="mt-4 space-y-2.5">
                        {tools.map(t => (
                            <div key={t.name} className="rounded-xl border border-slate-200 p-3.5 text-xs dark:border-white/10">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-mono font-semibold text-slate-900 dark:text-white">{t.name}</span>
                                    <div className="flex gap-1.5">
                                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                            t.access === 'read-only' ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                                        }`}>{t.access}</span>
                                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                            t.status === 'ready' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                                        }`}>{t.status === 'ready' ? 'ready' : 'config needed'}</span>
                                    </div>
                                </div>
                                <p className="mt-1 text-slate-600 dark:text-slate-300">{t.description}</p>
                                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[11px] text-slate-400">
                                        {t.missingKeys.length ? `Needs: ${t.missingKeys.join(', ')}` : t.provider}
                                    </span>
                                    {t.access === 'write' && (
                                        <button onClick={() => queueTestWrite(t.name)} className="rounded-lg border border-indigo-200 px-2.5 py-1 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50 dark:border-indigo-500/40 dark:text-indigo-300">
                                            Request Approval
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            </main>
        </div>
    )
}
