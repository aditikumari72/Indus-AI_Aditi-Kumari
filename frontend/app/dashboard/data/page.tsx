'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, BarChart3, Download, Loader2, Upload, AlertCircle } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { Logo } from '@/components/brand/Logo'

type Col = {
    name: string
    type: 'numeric' | 'categorical' | 'empty'
    missingCount: number
    missingPct: number
    uniqueCount: number
    min?: number
    max?: number
    mean?: number
    median?: number
    stdDev?: number
}

type Analysis = {
    rowCount: number
    columnCount: number
    duplicateRowCount: number
    columns: Col[]
    correlations: Array<{ colA: string; colB: string; r: number }>
}

const SAMPLE_CSV = `student,hours_studied,mock_score,final_score
Aarav,2,52,58
Diya,5,74,79
Kabir,7,88,92
Meera,4,68,71
Rohan,6,80,85
Ananya,3,60,64`

export default function DataAnalystPage() {
    const fileRef = useRef<HTMLInputElement>(null)
    const [csv, setCsv] = useState(SAMPLE_CSV)
    const [analysis, setAnalysis] = useState<Analysis | null>(null)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')

    const analyzeCsv = async () => {
        setLoading(true)
        setError('')
        try {
            const r = await fetch('/api/data-analyze', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ csv }),
            })
            const j = await r.json().catch(() => ({}))
            if (!r.ok) throw new Error(j.error || 'Analysis failed')
            setAnalysis(j.analysis)
        } catch (e) {
            setError((e as Error).message)
        } finally {
            setLoading(false)
        }
    }

    const uploadFile = async (file: File) => {
        setLoading(true)
        setError('')
        try {
            const fd = new FormData()
            fd.append('file', file)
            const r = await fetch('/api/data-analyze', { method: 'POST', body: fd })
            const j = await r.json().catch(() => ({}))
            if (!r.ok) throw new Error(j.error || 'File analysis failed')
            setAnalysis(j.analysis)
        } catch (e) {
            setError((e as Error).message)
        } finally {
            setLoading(false)
        }
    }

    const downloadJson = () => {
        if (!analysis) return
        const blob = new Blob([JSON.stringify(analysis, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'indusai-data-analysis.json'
        a.click()
        URL.revokeObjectURL(url)
    }

    const numericMeans = (analysis?.columns || [])
        .filter(c => c.type === 'numeric' && typeof c.mean === 'number')
        .map(c => ({ name: c.name, mean: c.mean }))

    return (
        <div className="min-h-screen bg-[#f6f6fb] text-slate-900 dark:bg-[#0b0a17] dark:text-white">
            <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl dark:border-white/10 dark:bg-[#0b0a17]/80">
                <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-3 px-4 sm:px-6">
                    <Link href="/dashboard?mode=agent" className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5">
                        <ArrowLeft size={16} /> Agent Hub
                    </Link>
                    <Logo size={26} />
                    <span className="hidden rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-700 sm:inline dark:bg-cyan-500/15 dark:text-cyan-300">
                        Data Analyst Workspace
                    </span>
                    {analysis && (
                        <button onClick={downloadJson} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-white/10">
                            <Download size={13} /> Export JSON
                        </button>
                    )}
                </div>
            </header>

            <main className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6">
                {error && (
                    <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                        <AlertCircle size={16} /> {error}
                    </div>
                )}

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h1 className="flex items-center gap-2 text-lg font-bold"><BarChart3 size={18} className="text-cyan-500" /> Dataset Profiler (CSV / JSON)</h1>
                        <div className="flex gap-2">
                            <input ref={fileRef} type="file" accept=".csv,.json" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) uploadFile(f); e.target.value = '' }} />
                            <button onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-white/10">
                                <Upload size={14} /> Upload CSV/JSON
                            </button>
                            <button onClick={analyzeCsv} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-60">
                                {loading ? <Loader2 size={14} className="animate-spin" /> : <BarChart3 size={14} />} Run Analysis
                            </button>
                        </div>
                    </div>
                    <textarea
                        value={csv}
                        onChange={e => setCsv(e.target.value)}
                        rows={7}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs outline-none dark:border-white/10 dark:bg-white/[0.04]"
                    />
                </section>

                {analysis && (
                    <>
                        <div className="grid gap-4 sm:grid-cols-3">
                            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/[0.03]">
                                <p className="text-xs text-slate-500">Rows</p>
                                <p className="text-2xl font-bold">{analysis.rowCount}</p>
                            </div>
                            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/[0.03]">
                                <p className="text-xs text-slate-500">Columns</p>
                                <p className="text-2xl font-bold">{analysis.columnCount}</p>
                            </div>
                            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/[0.03]">
                                <p className="text-xs text-slate-500">Duplicate Rows</p>
                                <p className="text-2xl font-bold">{analysis.duplicateRowCount}</p>
                            </div>
                        </div>

                        <div className="grid gap-6 lg:grid-cols-2">
                            <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-white/[0.03]">
                                <h2 className="mb-3 text-sm font-semibold">Column Descriptive Statistics</h2>
                                <table className="w-full text-left text-xs">
                                    <thead className="border-b border-slate-200 text-slate-500 dark:border-white/10">
                                        <tr><th className="py-2">Column</th><th>Type</th><th>Missing</th><th>Mean</th><th>Median</th><th>StdDev</th></tr>
                                    </thead>
                                    <tbody>
                                        {analysis.columns.map(c => (
                                            <tr key={c.name} className="border-b border-slate-100 dark:border-white/5">
                                                <td className="py-2 font-medium">{c.name}</td>
                                                <td>{c.type}</td>
                                                <td>{c.missingCount} ({c.missingPct}%)</td>
                                                <td>{c.mean ?? '—'}</td>
                                                <td>{c.median ?? '—'}</td>
                                                <td>{c.stdDev ?? '—'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </section>

                            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-white/[0.03]">
                                <h2 className="mb-3 text-sm font-semibold">Numeric Column Means &amp; Correlations</h2>
                                {numericMeans.length > 0 && (
                                    <div className="h-[200px] w-full">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart data={numericMeans}>
                                                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                                                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                                                <YAxis tick={{ fontSize: 11 }} />
                                                <Tooltip />
                                                <Bar dataKey="mean" fill="#06b6d4" radius={[6, 6, 0, 0]} />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                )}
                                {analysis.correlations.length > 0 && (
                                    <ul className="mt-3 space-y-1 text-xs">
                                        {analysis.correlations.map(corr => (
                                            <li key={`${corr.colA}-${corr.colB}`} className="flex justify-between rounded bg-slate-50 px-3 py-1.5 dark:bg-white/5">
                                                <span>{corr.colA} ↔ {corr.colB}</span>
                                                <span className="font-mono font-semibold text-cyan-600 dark:text-cyan-300">r = {corr.r}</span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        </div>
                    </>
                )}
            </main>
        </div>
    )
}
