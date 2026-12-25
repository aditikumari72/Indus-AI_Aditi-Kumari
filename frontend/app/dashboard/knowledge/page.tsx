'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ArrowLeft, BookOpen, FileText, Loader2, Search, Trash2, Upload, AlertCircle } from 'lucide-react'
import { Logo } from '@/components/brand/Logo'
import { ApiQuotaBanner, ApiQuotaPill, triggerQuotaRefresh, useApiQuota } from '@/components/ApiQuotaBadge'

type Doc = {
    _id: string
    title: string
    fileName: string
    fileType: string
    pageCount: number
    chunkCount: number
    summary: string
    createdAt: string
}

type Citation = {
    marker: string
    docTitle: string
    fileName: string
    page: number
    score: number
    keywordScore: number
    vectorScore: number
    excerpt: string
}

export default function KnowledgePage() {
    const router = useRouter()
    const { quota } = useApiQuota()
    const fileRef = useRef<HTMLInputElement>(null)

    const [user, setUser] = useState<{ id: string } | null>(null)
    const [docs, setDocs] = useState<Doc[]>([])
    const [uploading, setUploading] = useState(false)
    const [question, setQuestion] = useState('')
    const [asking, setAsking] = useState(false)
    const [answer, setAnswer] = useState('')
    const [citations, setCitations] = useState<Citation[]>([])
    const [error, setError] = useState('')

    const loadDocs = useCallback(async (uid: string) => {
        const r = await fetch(`/api/knowledge?userId=${encodeURIComponent(uid)}`)
        if (r.ok) {
            const j = await r.json()
            setDocs(j.docs || [])
        }
    }, [])

    useEffect(() => {
        try {
            const u = JSON.parse(localStorage.getItem('currentUser') || 'null')
            if (!u?.id) { router.replace('/login'); return }
            setUser(u)
            loadDocs(u.id)
        } catch {
            router.replace('/login')
        }
    }, [router, loadDocs])

    const handleUpload = async (file: File) => {
        if (!user) return
        setUploading(true)
        setError('')
        try {
            const fd = new FormData()
            fd.append('userId', user.id)
            fd.append('file', file)
            const r = await fetch('/api/knowledge', { method: 'POST', body: fd })
            const j = await r.json().catch(() => ({}))
            if (!r.ok) throw new Error(j.error || 'Upload failed')
            await loadDocs(user.id)
        } catch (e) {
            setError((e as Error).message)
        } finally {
            setUploading(false)
        }
    }

    const handleDelete = async (id: string) => {
        if (!user) return
        await fetch(`/api/knowledge?userId=${encodeURIComponent(user.id)}&id=${encodeURIComponent(id)}`, { method: 'DELETE' })
        setDocs(d => d.filter(x => x._id !== id))
    }

    const handleQuery = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!user || !question.trim()) return
        setAsking(true)
        setError('')
        setAnswer('')
        setCitations([])
        try {
            const r = await fetch('/api/knowledge/query', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId: user.id, question: question.trim(), topK: 5 }),
            })
            const j = await r.json().catch(() => ({}))
            if (!r.ok) throw new Error(j.error || 'Query failed')
            setAnswer(j.answer || '')
            setCitations(j.citations || [])
        } catch (e) {
            setError((e as Error).message)
        } finally {
            setAsking(false)
            triggerQuotaRefresh()
        }
    }

    return (
        <div className="min-h-screen bg-[#f6f6fb] text-slate-900 dark:bg-[#0b0a17] dark:text-white">
            <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl dark:border-white/10 dark:bg-[#0b0a17]/80">
                <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-3 px-4 sm:px-6">
                    <Link href="/dashboard?mode=agent" className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5">
                        <ArrowLeft size={16} /> Agent Hub
                    </Link>
                    <Logo size={26} />
                    <span className="hidden rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700 sm:inline dark:bg-violet-500/15 dark:text-violet-300">
                        RAG &amp; Knowledge Base
                    </span>
                    <div className="ml-auto"><ApiQuotaPill quota={quota} /></div>
                </div>
            </header>

            <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
                <div className="mb-4"><ApiQuotaBanner quota={quota} /></div>
                {error && (
                    <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                        <AlertCircle size={16} /> {error}
                    </div>
                )}

                <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
                    <aside className="space-y-4">
                        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                            <h1 className="flex items-center gap-2 text-lg font-bold"><BookOpen size={18} className="text-violet-500" /> Documents</h1>
                            <p className="mt-1 text-xs text-slate-500">Upload PDF, TXT, MD, CSV, JSON, or code (max 8 MB). Strictly isolated per user.</p>
                            <input
                                ref={fileRef}
                                type="file"
                                accept=".pdf,.txt,.md,.markdown,.csv,.json,.py,.js,.ts,.tsx,.jsx,.java,.cpp,.sql"
                                className="hidden"
                                onChange={e => { const f = e.target.files?.[0]; if (f) handleUpload(f); e.target.value = '' }}
                            />
                            <button
                                onClick={() => fileRef.current?.click()}
                                disabled={uploading}
                                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-60"
                            >
                                {uploading ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
                                {uploading ? 'Indexing chunks…' : 'Upload & Index'}
                            </button>

                            <ul className="mt-4 space-y-2">
                                {docs.length === 0 ? (
                                    <li className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-white/15">No documents indexed yet.</li>
                                ) : docs.map(d => (
                                    <li key={d._id} className="flex items-start gap-2 rounded-xl border border-slate-200 p-3 dark:border-white/10">
                                        <FileText size={16} className="mt-0.5 shrink-0 text-indigo-500" />
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-medium">{d.title}</p>
                                            <p className="text-[11px] text-slate-500">{d.fileType.toUpperCase()} · {d.pageCount}p · {d.chunkCount} chunks</p>
                                        </div>
                                        <button onClick={() => handleDelete(d._id)} className="rounded p-1 text-slate-400 hover:text-rose-500" aria-label="Delete document">
                                            <Trash2 size={14} />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    </aside>

                    <section className="space-y-4">
                        <form onSubmit={handleQuery} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                            <h2 className="text-base font-semibold">Ask Across Your Documents (Hybrid Keyword + Vector RAG)</h2>
                            <div className="mt-3 flex gap-2">
                                <input
                                    value={question}
                                    onChange={e => setQuestion(e.target.value)}
                                    placeholder="Ask a question grounded in your uploaded files..."
                                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-violet-400 dark:border-white/10 dark:bg-white/[0.05]"
                                />
                                <button type="submit" disabled={asking || !question.trim()} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
                                    {asking ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />} Ask
                                </button>
                            </div>
                        </form>

                        {answer && (
                            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                                <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-300">Grounded Answer</h3>
                                <div className="prose max-w-none text-sm leading-relaxed dark:prose-invert">
                                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{answer}</ReactMarkdown>
                                </div>
                            </div>
                        )}

                        {citations.length > 0 && (
                            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                                <h3 className="mb-3 text-sm font-semibold">Retrieved Page Citations ({citations.length})</h3>
                                <div className="space-y-2.5">
                                    {citations.map(c => (
                                        <div key={c.marker} className="rounded-xl border border-slate-200 p-3 text-xs dark:border-white/10">
                                            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                                                <span>[{c.marker}] {c.docTitle} — Page {c.page}</span>
                                                <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-300">
                                                    score {c.score} (kw {c.keywordScore} / vec {c.vectorScore})
                                                </span>
                                            </div>
                                            <p className="mt-1.5 text-slate-600 dark:text-slate-300">{c.excerpt}…</p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </section>
                </div>
            </main>
        </div>
    )
}
