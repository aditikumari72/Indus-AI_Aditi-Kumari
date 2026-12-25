'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Loader2, Network, RefreshCw } from 'lucide-react'
import { Logo } from '@/components/brand/Logo'

type Entity = {
    key: string
    label: string
    type: string
    source: string
    weight: number
    relations: Array<{ targetKey: string; relation: string }>
}

const COLORS: Record<string, string> = {
    document: '#6366f1',
    project: '#8b5cf6',
    technology: '#06b6d4',
    topic: '#10b981',
    task: '#f59e0b',
    goal: '#ec4899',
}

export default function KnowledgeGraphPage() {
    const router = useRouter()
    const [user, setUser] = useState<{ id: string } | null>(null)
    const [entities, setEntities] = useState<Entity[]>([])
    const [filter, setFilter] = useState('')
    const [selected, setSelected] = useState<Entity | null>(null)
    const [syncing, setSyncing] = useState(false)

    const load = useCallback(async (uid: string) => {
        const r = await fetch(`/api/knowledge-graph?userId=${encodeURIComponent(uid)}`)
        if (r.ok) {
            const j = await r.json()
            setEntities(j.entities || [])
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

    const sync = async () => {
        if (!user) return
        setSyncing(true)
        try {
            const r = await fetch('/api/knowledge-graph', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId: user.id }),
            })
            if (r.ok) {
                const j = await r.json()
                setEntities(j.entities || [])
            }
        } finally {
            setSyncing(false)
        }
    }

    const visible = useMemo(
        () => entities.filter(e => !filter || `${e.label} ${e.type}`.toLowerCase().includes(filter.toLowerCase())),
        [entities, filter],
    )

    const positioned = useMemo(() => {
        const cx = 360, cy = 220, rx = 250, ry = 155
        return visible.slice(0, 28).map((e, i, arr) => {
            const angle = (i / Math.max(1, arr.length)) * Math.PI * 2
            return { ...e, x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry }
        })
    }, [visible])

    const byKey = useMemo(() => new Map(positioned.map(n => [n.key, n])), [positioned])

    return (
        <div className="min-h-screen bg-[#f6f6fb] text-slate-900 dark:bg-[#0b0a17] dark:text-white">
            <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl dark:border-white/10 dark:bg-[#0b0a17]/80">
                <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-3 px-4 sm:px-6">
                    <Link href="/dashboard?mode=agent" className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5">
                        <ArrowLeft size={16} /> Agent Hub
                    </Link>
                    <Logo size={26} />
                    <span className="hidden rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-700 sm:inline dark:bg-cyan-500/15 dark:text-cyan-300">
                        AI Knowledge Graph
                    </span>
                    <button
                        onClick={sync}
                        disabled={syncing}
                        className="ml-auto inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60"
                    >
                        {syncing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                        Sync from My Data
                    </button>
                </div>
            </header>

            <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
                <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
                    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                            <h1 className="flex items-center gap-2 text-lg font-bold"><Network size={18} className="text-cyan-500" /> Entity &amp; Relationship Map ({visible.length})</h1>
                            <input
                                value={filter}
                                onChange={e => setFilter(e.target.value)}
                                placeholder="Filter nodes..."
                                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm outline-none dark:border-white/10 dark:bg-white/[0.05]"
                            />
                        </div>

                        {positioned.length === 0 ? (
                            <div className="flex h-[420px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 text-center text-sm text-slate-500 dark:border-white/15">
                                <p>No entities extracted yet.</p>
                                <p className="mt-1 text-xs">Click &ldquo;Sync from My Data&rdquo; to extract technologies, documents, tasks, and memories.</p>
                            </div>
                        ) : (
                            <svg viewBox="0 0 720 440" className="h-[440px] w-full rounded-xl bg-slate-50 dark:bg-[#0f0d22]">
                                {positioned.flatMap(n =>
                                    n.relations.map((r, i) => {
                                        const tgt = byKey.get(r.targetKey)
                                        if (!tgt) return null
                                        return (
                                            <line
                                                key={`${n.key}-${r.targetKey}-${i}`}
                                                x1={n.x} y1={n.y} x2={tgt.x} y2={tgt.y}
                                                stroke="#94a3b8" strokeOpacity="0.45" strokeWidth="1.5"
                                            />
                                        )
                                    }),
                                )}
                                {positioned.map(n => (
                                    <g key={n.key} onClick={() => setSelected(n)} className="cursor-pointer">
                                        <circle cx={n.x} cy={n.y} r={Math.min(20, 10 + n.weight * 2)} fill={COLORS[n.type] || '#64748b'} opacity="0.9" />
                                        <text x={n.x} y={n.y + 24} textAnchor="middle" className="fill-slate-700 text-[10px] font-medium dark:fill-slate-200">
                                            {n.label.slice(0, 18)}
                                        </text>
                                    </g>
                                ))}
                            </svg>
                        )}
                    </section>

                    <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03] h-fit">
                        <h2 className="text-sm font-semibold">Entity Details</h2>
                        {!selected ? (
                            <p className="mt-2 text-xs text-slate-500">Click any node in the graph to inspect its relationships and source.</p>
                        ) : (
                            <div className="mt-3 space-y-2 text-sm">
                                <p className="font-bold">{selected.label}</p>
                                <p className="text-xs uppercase text-indigo-500">{selected.type} · from {selected.source}</p>
                                <div className="pt-2">
                                    <p className="text-xs font-semibold text-slate-500">Relations ({selected.relations.length})</p>
                                    <ul className="mt-1 space-y-1 text-xs">
                                        {selected.relations.map((r, i) => (
                                            <li key={i} className="rounded bg-slate-100 px-2 py-1 dark:bg-white/10">{r.relation} → {r.targetKey}</li>
                                        ))}
                                    </ul>
                                </div>
                            </div>
                        )}
                    </aside>
                </div>
            </main>
        </div>
    )
}
