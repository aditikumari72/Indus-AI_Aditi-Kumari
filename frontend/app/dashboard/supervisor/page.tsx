'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
    ArrowLeft, Bot, CheckCircle2, AlertCircle, Loader2, Play, Square, Sparkles,
    Network, ShieldCheck, MessageSquareCode, History, Copy, Check, Download, Wand2,
} from 'lucide-react'
import { Logo } from '@/components/brand/Logo'
import { ApiQuotaBanner, ApiQuotaPill, triggerQuotaRefresh, useApiQuota } from '@/components/ApiQuotaBadge'

type Subtask = {
    id: string
    agent: string
    title: string
    instruction: string
    dependsOn: string[]
    status: 'pending' | 'running' | 'completed' | 'failed'
    durationMs?: number
    error?: string
}

type A2AMessage = {
    id: string
    correlationId: string
    fromAgent: string
    toAgent: string
    type: string
    taskId?: string
    payload: Record<string, unknown>
    estimatedTokens?: number
    timestamp: string
}

type VerificationReport = { passed: boolean; checkedTasks: number; passedTasks: number; issues: string[] }
type CritiqueReport = { approved: boolean; score: number; feedback: string; retryNeeded: boolean }

type RunSummary = {
    threadId: string
    goal: string
    intent: string
    complexity: string
    status: string
    createdAt: string
}

const EXAMPLES = [
    'Research the impact of AI in healthcare with APA citations and build a Python patient risk scorer script',
    'Research transformer architectures in medical imaging and build a structured 5-day study plan',
    'What is binary search?',
]

function SupervisorWorkspaceInner() {
    const router = useRouter()
    const params = useSearchParams()
    const { quota } = useApiQuota()

    const [user, setUser] = useState<{ id: string; name?: string } | null>(null)
    const [goal, setGoal] = useState('')
    const [status, setStatus] = useState<'idle' | 'running' | 'completed' | 'cancelled' | 'error'>('idle')
    const [error, setError] = useState('')
    const [threadId, setThreadId] = useState<string | null>(null)
    const [correlationId, setCorrelationId] = useState<string | null>(null)
    const [intentInfo, setIntentInfo] = useState<{ intent: string; complexity: string; reason: string } | null>(null)
    const [plan, setPlan] = useState<Subtask[]>([])
    const [a2aMessages, setA2aMessages] = useState<A2AMessage[]>([])
    const [verification, setVerification] = useState<VerificationReport | null>(null)
    const [critique, setCritique] = useState<CritiqueReport | null>(null)
    const [finalOutput, setFinalOutput] = useState('')
    const [metrics, setMetrics] = useState<{ durationMs?: number; stepsCount?: number; retries?: number; estimatedTokens?: number } | null>(null)
    const [history, setHistory] = useState<RunSummary[]>([])
    const [copied, setCopied] = useState(false)

    const autoStarted = useRef(false)

    const loadHistory = useCallback(async (uid: string) => {
        try {
            const r = await fetch(`/api/supervisor/runs?userId=${encodeURIComponent(uid)}`)
            if (!r.ok) return
            const j = await r.json()
            setHistory(j.runs || [])
        } catch {}
    }, [])

    const loadRun = useCallback(async (tid: string, uid: string) => {
        try {
            const r = await fetch(`/api/supervisor/runs?userId=${encodeURIComponent(uid)}&threadId=${encodeURIComponent(tid)}`)
            if (!r.ok) return
            const { run } = await r.json()
            if (!run) return
            setThreadId(run.threadId)
            setCorrelationId(run.correlationId)
            setGoal(run.goal || '')
            setIntentInfo({ intent: run.intent || 'unknown', complexity: run.complexity || 'moderate', reason: '' })
            setPlan(run.plan || [])
            setA2aMessages(run.a2aMessages || [])
            setVerification(run.verification || null)
            setCritique(run.critique || null)
            setFinalOutput(run.finalOutput || '')
            setMetrics(run.metrics || null)
            setStatus(run.status === 'running' ? 'running' : run.status === 'cancelled' ? 'cancelled' : run.status === 'failed' ? 'error' : 'completed')
            setError(run.error || '')
        } catch {}
    }, [])

    useEffect(() => {
        try {
            const u = JSON.parse(localStorage.getItem('currentUser') || 'null')
            if (!u?.id) { router.replace('/login'); return }
            setUser(u)
            loadHistory(u.id)
            const tid = params.get('threadId')
            if (tid) loadRun(tid, u.id)
        } catch {
            router.replace('/login')
        }
    }, [router, params, loadHistory, loadRun])

    const startOrchestration = useCallback(async (goalOverride?: string) => {
        if (!user) return
        const targetGoal = (goalOverride ?? goal).trim()
        if (!targetGoal) return

        setStatus('running')
        setError('')
        setIntentInfo(null)
        setPlan([])
        setA2aMessages([])
        setVerification(null)
        setCritique(null)
        setFinalOutput('')
        setMetrics(null)

        try {
            const res = await fetch('/api/supervisor/stream', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId: user.id, goal: targetGoal }),
            })
            if (!res.ok || !res.body) {
                const j = await res.json().catch(() => ({}))
                throw new Error(j.error || 'Could not start Supervisor Agent.')
            }

            const reader = res.body.getReader()
            const decoder = new TextDecoder()
            let buffer = ''

            while (true) {
                const { value, done } = await reader.read()
                if (done) break
                buffer += decoder.decode(value, { stream: true })
                const blocks = buffer.split('\n\n')
                buffer = blocks.pop() || ''

                for (const block of blocks) {
                    const evLine = block.split('\n').find(l => l.startsWith('event:'))
                    const dataLine = block.split('\n').find(l => l.startsWith('data:'))
                    if (!evLine || !dataLine) continue
                    const ev = evLine.slice(6).trim()
                    const data = JSON.parse(dataLine.slice(5).trim())

                    if (ev === 'start') {
                        setThreadId(data.threadId)
                        setCorrelationId(data.correlationId)
                        window.history.replaceState(null, '', `?threadId=${encodeURIComponent(data.threadId)}`)
                    } else if (ev === 'intent') {
                        setIntentInfo({ intent: data.intent, complexity: data.complexity, reason: data.reason })
                    } else if (ev === 'plan') {
                        setPlan(data.subtasks || [])
                    } else if (ev === 'a2a') {
                        setA2aMessages(prev => [...prev, data.message])
                    } else if (ev === 'agent_start') {
                        setPlan(prev => prev.map(t => (t.id === data.taskId ? { ...t, status: 'running' } : t)))
                    } else if (ev === 'agent_done') {
                        const r = data.result
                        setPlan(prev => prev.map(t => (
                            t.id === r.taskId
                                ? { ...t, status: r.ok ? 'completed' : 'failed', durationMs: r.durationMs, error: r.error }
                                : t
                        )))
                    } else if (ev === 'verification') {
                        setVerification(data.report)
                    } else if (ev === 'critic') {
                        setCritique(data.report)
                    } else if (ev === 'complete') {
                        const r = data.result
                        setFinalOutput(r.finalOutput || '')
                        setMetrics(r.metrics || null)
                        setPlan(r.plan || [])
                        setStatus('completed')
                        loadHistory(user.id)
                    } else if (ev === 'cancelled') {
                        setStatus('cancelled')
                        setError(data.reason || 'Workflow cancelled by user.')
                        loadHistory(user.id)
                    } else if (ev === 'error') {
                        setStatus('error')
                        setError(data.error || 'Supervisor execution failed.')
                    }
                }
            }
        } catch (e) {
            setStatus('error')
            setError((e as Error).message)
        } finally {
            triggerQuotaRefresh()
        }
    }, [goal, user, loadHistory])

    useEffect(() => {
        const g = params.get('goal')
        if (g && user && !autoStarted.current && !params.get('threadId')) {
            autoStarted.current = true
            setGoal(g)
            startOrchestration(g)
        }
    }, [params, user, startOrchestration])

    const handleCancel = async () => {
        if (!user || !threadId) return
        await fetch('/api/supervisor/cancel', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ threadId, userId: user.id }),
        }).catch(() => {})
    }

    const copyReport = async () => {
        await navigator.clipboard.writeText(finalOutput)
        setCopied(true)
        setTimeout(() => setCopied(false), 1800)
    }

    const downloadReport = () => {
        const blob = new Blob([finalOutput], { type: 'text/markdown;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'indusai-supervisor-report.md'
        a.click()
        URL.revokeObjectURL(url)
    }

    return (
        <div className="min-h-screen bg-[#f6f6fb] text-slate-900 dark:bg-[#0b0a17] dark:text-white">
            <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl dark:border-white/10 dark:bg-[#0b0a17]/80">
                <div className="mx-auto flex h-16 max-w-[1500px] items-center gap-3 px-4 sm:px-6">
                    <Link href="/dashboard?mode=agent" className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5">
                        <ArrowLeft size={16} /><span className="hidden sm:inline">Agent Hub</span>
                    </Link>
                    <Logo size={28} />
                    <span className="hidden rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 sm:inline dark:bg-indigo-500/15 dark:text-indigo-300">
                        Supervisor Multi-Agent Orchestrator
                    </span>
                    <div className="ml-auto flex items-center gap-2.5">
                        <ApiQuotaPill quota={quota} />
                    </div>
                </div>
            </header>

            <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6">
                <div className="mb-4"><ApiQuotaBanner quota={quota} /></div>

                {/* Hero / Input */}
                <section className="mb-6 rounded-3xl bg-gradient-to-br from-[#130b3b] via-[#1f1359] to-[#2e1670] p-6 text-white shadow-xl sm:p-8">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-200">
                                <Network size={14} /> LangGraph Supervisor + A2A Protocol
                            </p>
                            <h1 className="mt-1.5 text-2xl font-bold sm:text-3xl">Beyond Chat. Think, Plan, Research &amp; Execute.</h1>
                        </div>
                        {correlationId && (
                            <span className="rounded-lg bg-white/10 px-3 py-1.5 font-mono text-xs text-indigo-100">
                                correlationId: {correlationId.slice(0, 8)}…
                            </span>
                        )}
                    </div>

                    <form
                        onSubmit={e => { e.preventDefault(); startOrchestration() }}
                        className="mt-5 flex flex-col gap-3 sm:flex-row"
                    >
                        <input
                            value={goal}
                            onChange={e => setGoal(e.target.value)}
                            placeholder="Give the Supervisor a complex multi-step goal (or a simple question to see fast-bypass)..."
                            className="flex-1 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-sm text-white placeholder:text-indigo-200/70 outline-none focus:border-cyan-300 focus:bg-white/15"
                        />
                        {status === 'running' ? (
                            <button
                                type="button"
                                onClick={handleCancel}
                                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-3 text-sm font-semibold text-white hover:bg-rose-500"
                            >
                                <Square size={15} fill="currentColor" /> Cancel
                            </button>
                        ) : (
                            <button
                                type="submit"
                                disabled={!goal.trim()}
                                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-indigo-500 px-6 py-3 text-sm font-semibold text-slate-950 hover:brightness-110 disabled:opacity-50"
                            >
                                <Play size={15} fill="currentColor" /> Orchestrate
                            </button>
                        )}
                    </form>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="flex items-center gap-1 text-xs text-indigo-200"><Wand2 size={12} /> Try:</span>
                        {EXAMPLES.map((ex, i) => (
                            <button
                                key={i}
                                type="button"
                                onClick={() => setGoal(ex)}
                                className="rounded-full bg-white/10 px-3 py-1 text-xs text-indigo-100 hover:bg-white/20 text-left truncate max-w-xs"
                            >
                                {ex}
                            </button>
                        ))}
                    </div>
                </section>

                <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
                    {/* Left: History + A2A Message Bus */}
                    <aside className="space-y-5">
                        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                                <MessageSquareCode size={16} className="text-indigo-500" />
                                A2A Message Bus ({a2aMessages.length})
                            </h2>
                            {a2aMessages.length === 0 ? (
                                <p className="text-xs text-slate-500 dark:text-slate-400">Agent-to-agent messages will stream here live.</p>
                            ) : (
                                <ol className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                                    {a2aMessages.map(m => (
                                        <li key={m.id} className="rounded-xl border border-slate-200 p-2.5 text-xs dark:border-white/10">
                                            <div className="flex items-center justify-between gap-1 font-semibold">
                                                <span className="text-indigo-600 dark:text-indigo-300">{m.fromAgent} → {m.toAgent}</span>
                                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase dark:bg-white/10">{m.type}</span>
                                            </div>
                                            {m.taskId && <p className="mt-1 text-[11px] text-slate-500">Task: {m.taskId}</p>}
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </section>

                        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                                <History size={16} className="text-violet-500" /> Recent Supervisor Runs
                            </h2>
                            {history.length === 0 ? (
                                <p className="text-xs text-slate-500 dark:text-slate-400">No runs saved yet.</p>
                            ) : (
                                <ul className="space-y-1.5">
                                    {history.map(h => (
                                        <li key={h.threadId}>
                                            <button
                                                onClick={() => user && loadRun(h.threadId, user.id)}
                                                className={`w-full rounded-xl px-3 py-2 text-left text-xs transition ${threadId === h.threadId ? 'bg-indigo-50 dark:bg-indigo-500/15' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}
                                            >
                                                <span className="block truncate font-medium">{h.goal}</span>
                                                <span className="mt-0.5 block text-[11px] text-slate-400">{h.complexity} · {h.status}</span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    </aside>

                    {/* Right: Live Execution & Report */}
                    <main className="space-y-5 min-w-0">
                        {error && (
                            <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                                <AlertCircle size={18} className="mt-0.5 shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        {intentInfo && (
                            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <Bot size={18} className="text-indigo-500" />
                                        <span className="text-sm font-semibold">Intent Router: {intentInfo.intent}</span>
                                    </div>
                                    <span className={`rounded-full px-3 py-1 text-xs font-semibold uppercase ${
                                        intentInfo.complexity === 'simple'
                                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                            : intentInfo.complexity === 'complex'
                                                ? 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300'
                                                : 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                                    }`}>
                                        {intentInfo.complexity}
                                    </span>
                                </div>
                                {intentInfo.reason && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{intentInfo.reason}</p>}
                            </section>
                        )}

                        {plan.length > 0 && (
                            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                                    <Sparkles size={16} className="text-violet-500" /> Task Dependency Plan ({plan.length} Subtasks)
                                </h2>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    {plan.map(t => (
                                        <div key={t.id} className="rounded-xl border border-slate-200 p-3.5 dark:border-white/10">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                                                    {t.id} · {t.agent}
                                                </span>
                                                <span className="flex items-center gap-1 text-xs font-medium">
                                                    {t.status === 'running' && <Loader2 size={14} className="animate-spin text-violet-500" />}
                                                    {t.status === 'completed' && <CheckCircle2 size={14} className="text-emerald-500" />}
                                                    {t.status === 'failed' && <AlertCircle size={14} className="text-rose-500" />}
                                                    {t.status}
                                                    {t.durationMs ? ` (${(t.durationMs / 1000).toFixed(1)}s)` : ''}
                                                </span>
                                            </div>
                                            <p className="mt-1 text-sm font-semibold">{t.title}</p>
                                            {t.dependsOn.length > 0 && (
                                                <p className="mt-1 text-[11px] text-slate-500">Depends on: {t.dependsOn.join(', ')}</p>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </section>
                        )}

                        {(verification || critique) && (
                            <section className="grid gap-4 sm:grid-cols-2">
                                {verification && (
                                    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                                        <p className="flex items-center gap-2 text-sm font-semibold">
                                            <ShieldCheck size={16} className={verification.passed ? 'text-emerald-500' : 'text-amber-500'} />
                                            Verification Agent
                                        </p>
                                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                                            Passed {verification.passedTasks}/{verification.checkedTasks} subtasks
                                        </p>
                                    </div>
                                )}
                                {critique && (
                                    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                                        <p className="flex items-center gap-2 text-sm font-semibold">
                                            <CheckCircle2 size={16} className={critique.approved ? 'text-emerald-500' : 'text-amber-500'} />
                                            Critic Agent (Score: {Math.round(critique.score * 100)}%)
                                        </p>
                                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{critique.feedback}</p>
                                    </div>
                                )}
                            </section>
                        )}

                        {finalOutput && (
                            <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
                                    <div>
                                        <h2 className="text-base font-semibold">Final Synthesized Output</h2>
                                        {metrics && (
                                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                                {((metrics.durationMs || 0) / 1000).toFixed(1)}s · {metrics.stepsCount || 0} graph steps · {metrics.retries || 0} retries · ~{metrics.estimatedTokens || 0} est. tokens
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex gap-2">
                                        <button onClick={copyReport} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5">
                                            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
                                        </button>
                                        <button onClick={downloadReport} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5">
                                            <Download size={13} /> Download .md
                                        </button>
                                    </div>
                                </div>
                                <div className="prose max-w-none text-sm leading-relaxed dark:prose-invert">
                                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{finalOutput}</ReactMarkdown>
                                </div>
                            </section>
                        )}
                    </main>
                </div>
            </div>
        </div>
    )
}

export default function SupervisorPage() {
    return (
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><Loader2 className="animate-spin" /></div>}>
            <SupervisorWorkspaceInner />
        </Suspense>
    )
}
