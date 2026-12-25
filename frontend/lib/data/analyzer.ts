// Deterministic real-data CSV/JSON profiler: descriptive stats, missing values,
// duplicate row detection, and Pearson correlation matrix (zero fabricated numbers).

export type ColumnProfile = {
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

export type DatasetAnalysis = {
    rowCount: number
    columnCount: number
    duplicateRowCount: number
    columns: ColumnProfile[]
    correlations: Array<{ colA: string; colB: string; r: number }>
    preview: Array<Record<string, unknown>>
}

function round(n: number, d = 3) {
    const f = 10 ** d
    return Math.round(n * f) / f
}

export function parseCsv(text: string): Array<Record<string, string>> {
    const lines = text.replace(/\r\n/g, '\n').split('\n').filter(l => l.trim().length > 0)
    if (lines.length < 2) return []

    const splitRow = (line: string): string[] => {
        const out: string[] = []
        let cur = ''
        let inQuotes = false
        for (let i = 0; i < line.length; i++) {
            const ch = line[i]
            if (ch === '"') {
                if (inQuotes && line[i + 1] === '"') { cur += '"'; i++ }
                else inQuotes = !inQuotes
            } else if (ch === ',' && !inQuotes) {
                out.push(cur.trim())
                cur = ''
            } else {
                cur += ch
            }
        }
        out.push(cur.trim())
        return out
    }

    const headers = splitRow(lines[0])
    return lines.slice(1).map(line => {
        const vals = splitRow(line)
        const obj: Record<string, string> = {}
        headers.forEach((h, i) => { obj[h || `col_${i + 1}`] = vals[i] ?? '' })
        return obj
    })
}

export function pearsonCorrelation(xs: number[], ys: number[]): number {
    const n = Math.min(xs.length, ys.length)
    if (n < 2) return 0
    const mx = xs.reduce((a, b) => a + b, 0) / n
    const my = ys.reduce((a, b) => a + b, 0) / n
    let num = 0, dx = 0, dy = 0
    for (let i = 0; i < n; i++) {
        const a = xs[i] - mx
        const b = ys[i] - my
        num += a * b
        dx += a * a
        dy += b * b
    }
    const denom = Math.sqrt(dx * dy)
    return denom === 0 ? 0 : round(num / denom)
}

export function analyzeRows(rows: Array<Record<string, unknown>>): DatasetAnalysis {
    if (!rows.length) {
        return { rowCount: 0, columnCount: 0, duplicateRowCount: 0, columns: [], correlations: [], preview: [] }
    }

    const colSet = new Set<string>()
    for (const r of rows) for (const k of Object.keys(r)) colSet.add(k)
    const cols = Array.from(colSet)

    const seenRows = new Set<string>()
    let duplicateRowCount = 0
    for (const r of rows) {
        const key = JSON.stringify(r)
        if (seenRows.has(key)) duplicateRowCount++
        else seenRows.add(key)
    }

    const numericSeries = new Map<string, number[]>()
    const columns: ColumnProfile[] = cols.map(name => {
        let missingCount = 0
        const unique = new Set<string>()
        const nums: number[] = []

        for (const r of rows) {
            const raw = r[name]
            const str = raw == null ? '' : String(raw).trim()
            if (str === '' || str.toLowerCase() === 'null' || str.toLowerCase() === 'na') {
                missingCount++
                continue
            }
            unique.add(str)
            const n = Number(str)
            if (Number.isFinite(n)) nums.push(n)
        }

        const nonMissing = rows.length - missingCount
        const missingPct = round((missingCount / rows.length) * 100, 1)

        if (nonMissing === 0) {
            return { name, type: 'empty', missingCount, missingPct, uniqueCount: 0 }
        }
        if (nums.length === nonMissing) {
            numericSeries.set(name, nums)
            const sorted = [...nums].sort((a, b) => a - b)
            const mean = nums.reduce((a, b) => a + b, 0) / nums.length
            const mid = Math.floor(sorted.length / 2)
            const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
            const variance = nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length
            return {
                name,
                type: 'numeric',
                missingCount,
                missingPct,
                uniqueCount: unique.size,
                min: round(sorted[0]),
                max: round(sorted[sorted.length - 1]),
                mean: round(mean),
                median: round(median),
                stdDev: round(Math.sqrt(variance)),
            }
        }
        return { name, type: 'categorical', missingCount, missingPct, uniqueCount: unique.size }
    })

    const numCols = Array.from(numericSeries.keys())
    const correlations: DatasetAnalysis['correlations'] = []
    for (let i = 0; i < numCols.length; i++) {
        for (let j = i + 1; j < numCols.length; j++) {
            const a = numCols[i]
            const b = numCols[j]
            const pairsX: number[] = []
            const pairsY: number[] = []
            for (const r of rows) {
                const va = Number(r[a])
                const vb = Number(r[b])
                if (Number.isFinite(va) && Number.isFinite(vb) && String(r[a] ?? '').trim() !== '' && String(r[b] ?? '').trim() !== '') {
                    pairsX.push(va)
                    pairsY.push(vb)
                }
            }
            correlations.push({ colA: a, colB: b, r: pearsonCorrelation(pairsX, pairsY) })
        }
    }

    return {
        rowCount: rows.length,
        columnCount: cols.length,
        duplicateRowCount,
        columns,
        correlations: correlations.sort((x, y) => Math.abs(y.r) - Math.abs(x.r)),
        preview: rows.slice(0, 8),
    }
}
