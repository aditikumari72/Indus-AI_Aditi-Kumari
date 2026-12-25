// Pure evaluation metric calculations from REAL MongoDB execution records.

export function percentile(values: number[], p: number): number {
    if (!values.length) return 0
    const sorted = [...values].sort((a, b) => a - b)
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
    return Math.round(sorted[idx])
}

export type EvalSummary = {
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

export function computeEvaluationMetrics(input: {
    agentRuns: Array<{ tool: string; output?: any }>
    supervisorRuns: Array<{ status: string; metrics?: { durationMs?: number; retries?: number } }>
}): EvalSummary {
    const toolCounts = new Map<string, number>()
    const credScores: number[] = []
    let criticTotal = 0
    let criticPassed = 0

    for (const r of input.agentRuns) {
        toolCounts.set(r.tool, (toolCounts.get(r.tool) || 0) + 1)
        const cred = r.output?.credibilitySummary?.averageScore
        if (typeof cred === 'number' && cred > 0) credScores.push(cred)
        const gm = r.output?.graphMeta
        if (gm && typeof gm.critiquePassed === 'boolean') {
            criticTotal++
            if (gm.critiquePassed) criticPassed++
        }
    }

    const supRuns = input.supervisorRuns
    const latencies = supRuns
        .map(r => Number(r.metrics?.durationMs || 0))
        .filter(n => Number.isFinite(n) && n > 0)
    const succeeded = supRuns.filter(r => r.status === 'completed').length
    const retried = supRuns.filter(r => Number(r.metrics?.retries || 0) > 0).length

    const avgLatencyMs = latencies.length
        ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
        : 0
    const avgCredibilityScore = credScores.length
        ? Math.round(credScores.reduce((a, b) => a + b, 0) / credScores.length)
        : 0

    return {
        totalAgentRuns: input.agentRuns.length,
        totalSupervisorRuns: supRuns.length,
        supervisorSuccessRate: supRuns.length ? Math.round((succeeded / supRuns.length) * 100) : 0,
        supervisorRetryRate: supRuns.length ? Math.round((retried / supRuns.length) * 100) : 0,
        avgLatencyMs,
        p50LatencyMs: percentile(latencies, 50),
        p95LatencyMs: percentile(latencies, 95),
        avgCredibilityScore,
        criticPassRate: criticTotal ? Math.round((criticPassed / criticTotal) * 100) : 0,
        toolBreakdown: Array.from(toolCounts.entries())
            .map(([tool, runs]) => ({ tool, runs }))
            .sort((a, b) => b.runs - a.runs),
    }
}
