// Deterministic academic source credibility scoring & claim-to-source mapping.

export type CredibilityInput = {
    id: string
    title: string
    year: number | null
    venue: string
    doi: string
    citedBy: number
    abstract: string
}

export type SourceCredibility = {
    score: number // 0..100
    tier: 'high' | 'medium' | 'low'
    reasons: string[]
}

export function scorePaperCredibility(p: CredibilityInput, currentYear = new Date().getFullYear()): SourceCredibility {
    let score = 20
    const reasons: string[] = []

    if (p.doi && p.doi.trim()) {
        score += 25
        reasons.push('Has verified DOI')
    }
    if (p.venue && p.venue.trim()) {
        score += 15
        reasons.push('Published in named venue')
    }
    if (p.citedBy >= 50) {
        score += 20
        reasons.push(`Highly cited (${p.citedBy} citations)`)
    } else if (p.citedBy >= 10) {
        score += 12
        reasons.push(`Cited (${p.citedBy} citations)`)
    } else if (p.citedBy > 0) {
        score += 5
    }
    if (p.year && currentYear - p.year <= 5) {
        score += 10
        reasons.push('Recent publication (<=5 yrs)')
    } else if (p.year && currentYear - p.year <= 10) {
        score += 6
    }
    if (p.abstract && p.abstract.trim().length > 80) {
        score += 10
        reasons.push('Abstract available for verification')
    }

    const finalScore = Math.min(100, score)
    const tier: SourceCredibility['tier'] = finalScore >= 70 ? 'high' : finalScore >= 45 ? 'medium' : 'low'
    return { score: finalScore, tier, reasons }
}

export function detectContradictionSignals(papers: Array<{ title: string; abstract: string }>): string[] {
    const positive: string[] = []
    const cautious: string[] = []
    for (const p of papers) {
        const text = `${p.title} ${p.abstract}`.toLowerCase()
        if (/\b(improve|effective|significant gain|outperform|beneficial|promising)\b/.test(text)) positive.push(p.title)
        if (/\b(limit|challenge|bias|risk|no significant|ineffective|concern|harm|failed)\b/.test(text)) cautious.push(p.title)
    }
    const notes: string[] = []
    if (positive.length > 0 && cautious.length > 0) {
        notes.push(
            `Mixed evidence detected: ${positive.length} source(s) highlight positive effects while ${cautious.length} source(s) note limitations, risks, or mixed results.`,
        )
    }
    return notes
}
