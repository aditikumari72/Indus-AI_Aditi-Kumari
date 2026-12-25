// Safe long-term memory helpers: blocks accidental storage of secrets/credentials
// and scores memory relevance using local hybrid embeddings.

import { computeEmbedding, cosineSimilarity, tokenize } from '../rag/rag-engine.ts'

const SECRET_PATTERNS: RegExp[] = [
    /sk-[a-zA-Z0-9_-]{16,}/,
    /sk-or-v1-[a-zA-Z0-9_-]{16,}/,
    /hf_[a-zA-Z0-9]{16,}/,
    /mongodb(\+srv)?:\/\/[^\s]+/i,
    /ghp_[a-zA-Z0-9]{20,}/,
    /AIza[0-9A-Za-z_-]{20,}/,
    /\b(password|passwd|api[_ -]?key|secret[_ -]?key|access[_ -]?token|private[_ -]?key)\s*[:=]\s*\S+/i,
    /\b(?:\d[ -]*?){13,19}\b/,
]

export function containsSensitiveSecret(text: string): boolean {
    return SECRET_PATTERNS.some(re => re.test(text))
}

export function buildMemoryEmbedding(content: string, tags: string[] = []): number[] {
    return computeEmbedding(`${content} ${tags.join(' ')}`)
}

export function rankMemories<T extends { content: string; tags?: string[]; importance?: number; embedding?: number[] }>(
    query: string,
    memories: T[],
    topK = 6,
): Array<T & { relevance: number }> {
    const qTokens = new Set(tokenize(query))
    const qVec = computeEmbedding(query)
    return memories
        .map(m => {
            const mTokens = new Set(tokenize(`${m.content} ${(m.tags || []).join(' ')}`))
            let overlap = 0
            for (const qt of qTokens) if (mTokens.has(qt)) overlap++
            const kw = qTokens.size > 0 ? overlap / qTokens.size : 0
            const vec = Math.max(0, cosineSimilarity(qVec, m.embedding?.length ? m.embedding : computeEmbedding(m.content)))
            const impBoost = ((m.importance ?? 3) / 5) * 0.15
            const relevance = Math.round((kw * 0.45 + vec * 0.4 + impBoost) * 1000) / 1000
            return { ...m, relevance }
        })
        .sort((a, b) => b.relevance - a.relevance)
        .slice(0, topK)
}
