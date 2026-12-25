'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Brain, Plus, Search, Trash2, AlertCircle, Shield } from 'lucide-react'
import { Logo } from '@/components/brand/Logo'

type MemoryItem = {
    _id: string
    type: 'semantic' | 'episodic' | 'preference' | 'project'
    content: string
    tags: string[]
    importance: number
    relevance?: number
    createdAt: string
}

export default function MemoryPage() {
    const router = useRouter()
    const [user, setUser] = useState<{ id: string } | null>(null)
    const [memories, setMemories] = useState<MemoryItem[]>([])
    const [content, setContent] = useState('')
    const [type, setType] = useState<MemoryItem['type']>('semantic')
    const [tags, setTags] = useState('')
    const [importance, setImportance] = useState(3)
    const [query, setQuery] = useState('')
    const [enabled, setEnabled] = useState(true)
    const [error, setError] = useState('')

    const load = useCallback(async (uid: string, q = '') => {
        const url = `/api/memory?userId=${encodeURIComponent(uid)}${q ? `&q=${encodeURIComponent(q)}` : ''}`
        const r = await fetch(url)
        if (r.ok) {
            const j = await r.json()
            setMemories(j.memories || [])
        }
    }, [])

    useEffect(() => {
        try {
            const u = JSON.parse(localStorage.getItem('currentUser') || 'null')
            if (!u?.id) { router.replace('/login'); return }
            setUser(u)
            setEnabled(localStorage.getItem('indus:memory-enabled') !== 'false')
            load(u.id)
        } catch {
            router.replace('/login')
        }
    }, [router, load])

    const toggleEnabled = () => {
        const next = !enabled
        setEnabled(next)
        localStorage.setItem('indus:memory-enabled', String(next))
    }

    const addMemory = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!user || !content.trim()) return
        setError('')
        const r = await fetch('/api/memory', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                userId: user.id,
                type,
                content: content.trim(),
                tags: tags.split(',').map(t => t.trim()).filter(Boolean),
                importance,
            }),
        })
        const j = await r.json().catch(() => ({}))
        if (!r.ok) { setError(j.error || 'Could not save memory'); return }
        setContent('')
        setTags('')
        load(user.id, query)
    }

    const removeMemory = async (id: string) => {
        if (!user) return
        await fetch(`/api/memory?userId=${encodeURIComponent(user.id)}&id=${encodeURIComponent(id)}`, { method: 'DELETE' })
        setMemories(m => m.filter(x => x._id !== id))
    }

    return (
        <div className="min-h-screen bg-[#f6f6fb] text-slate-900 dark:bg-[#0b0a17] dark:text-white">
            <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl dark:border-white/10 dark:bg-[#0b0a17]/80">
                <div className="mx-auto flex h-16 max-w-[1300px] items-center gap-3 px-4 sm:px-6">
                    <Link href="/dashboard?mode=agent" className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5">
                        <ArrowLeft size={16} /> Agent Hub
                    </Link>
                    <Logo size={26} />
                    <span className="hidden rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 sm:inline dark:bg-emerald-500/15 dark:text-emerald-300">
                        Long-Term AI Memory
                    </span>
                    <button onClick={toggleEnabled} className={`ml-auto rounded-full px-3.5 py-1.5 text-xs font-semibold ${enabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300'}`}>
                        Memory: {enabled ? 'ON' : 'OFF'}
                    </button>
                </div>
            </header>

            <main className="mx-auto max-w-[1300px] px-4 py-6 sm:px-6">
                {error && (
                    <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                        <AlertCircle size={16} /> {error}
                    </div>
                )}

                <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
                    <form onSubmit={addMemory} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03] h-fit">
                        <h1 className="flex items-center gap-2 text-lg font-bold"><Brain size={18} className="text-emerald-500" /> Store Memory</h1>
                        <p className="flex items-start gap-1.5 text-xs text-slate-500">
                            <Shield size={13} className="mt-0.5 shrink-0 text-emerald-500" />
                            Passwords, API keys, tokens, and payment credentials are automatically blocked.
                        </p>
                        <select value={type} onChange={e => setType(e.target.value as MemoryItem['type'])} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/[0.05]">
                            <option value="semantic">Semantic (Facts &amp; Knowledge)</option>
                            <option value="preference">Preference (Style &amp; Defaults)</option>
                            <option value="project">Project Context</option>
                            <option value="episodic">Episodic (Past Events)</option>
                        </select>
                        <textarea
                            value={content}
                            onChange={e => setContent(e.target.value)}
                            rows={4}
                            placeholder="e.g. I am preparing for B.Tech placements in TypeScript, React, and LangGraph."
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none dark:border-white/10 dark:bg-white/[0.05]"
                        />
                        <div className="grid grid-cols-2 gap-2">
                            <input value={tags} onChange={e => setTags(e.target.value)} placeholder="Tags (comma sep)" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/[0.05]" />
                            <input type="number" min={1} max={5} value={importance} onChange={e => setImportance(Number(e.target.value))} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/[0.05]" title="Importance 1-5" />
                        </div>
                        <button type="submit" disabled={!content.trim()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">
                            <Plus size={16} /> Save Memory
                        </button>
                    </form>

                    <section className="space-y-4">
                        <div className="flex gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                            <Search size={18} className="ml-2 mt-2 text-slate-400" />
                            <input
                                value={query}
                                onChange={e => { setQuery(e.target.value); if (user) load(user.id, e.target.value) }}
                                placeholder="Semantic search across your memories..."
                                className="flex-1 bg-transparent px-2 py-1.5 text-sm outline-none"
                            />
                        </div>

                        <div className="space-y-2.5">
                            {memories.length === 0 ? (
                                <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-white/15">
                                    No memories stored yet.
                                </div>
                            ) : memories.map(m => (
                                <div key={m._id} className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase">
                                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">{m.type}</span>
                                            <span className="text-slate-400">Priority {m.importance}/5</span>
                                            {typeof m.relevance === 'number' && <span className="font-mono text-indigo-500">rel {m.relevance}</span>}
                                        </div>
                                        <p className="mt-1.5 text-sm text-slate-800 dark:text-slate-200">{m.content}</p>
                                        {m.tags?.length > 0 && (
                                            <div className="mt-2 flex flex-wrap gap-1.5">
                                                {m.tags.map(t => <span key={t} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-white/10 dark:text-slate-300">#{t}</span>)}
                                            </div>
                                        )}
                                    </div>
                                    <button onClick={() => removeMemory(m._id)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-500/10" aria-label="Delete memory">
                                        <Trash2 size={15} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </section>
                </div>
            </main>
        </div>
    )
}
