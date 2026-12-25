// Lightweight deterministic Knowledge Graph extractor for MongoDB storage & visualization.

export type EntityType = 'user' | 'project' | 'skill' | 'goal' | 'task' | 'document' | 'topic' | 'organization' | 'technology'

export type ExtractedEntity = {
    key: string
    label: string
    type: EntityType
    source: string
    relations: Array<{ targetKey: string; relation: string }>
}

const KNOWN_TECH = [
    'react', 'next.js', 'nextjs', 'typescript', 'javascript', 'python', 'java', 'node.js', 'nodejs',
    'express', 'mongodb', 'mongoose', 'postgresql', 'mysql', 'redis', 'docker', 'kubernetes',
    'langgraph', 'langchain', 'openai', 'openrouter', 'huggingface', 'playwright', 'tailwind',
    'pytorch', 'tensorflow', 'pandas', 'numpy', 'fastapi', 'graphql', 'git', 'github',
]

export function slugKey(type: EntityType, label: string): string {
    return `${type}:${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)}`
}

export function extractGraphFromTexts(
    items: Array<{ label: string; type: EntityType; text: string; source: string }>,
): ExtractedEntity[] {
    const map = new Map<string, ExtractedEntity>()

    const ensure = (type: EntityType, label: string, source: string) => {
        const key = slugKey(type, label)
        if (!key.endsWith(':')) {
            if (!map.has(key)) {
                map.set(key, { key, label: label.trim().slice(0, 60), type, source, relations: [] })
            }
            return map.get(key)!
        }
        return null
    }

    const link = (from: ExtractedEntity, to: ExtractedEntity, relation: string) => {
        if (from.key === to.key) return
        if (!from.relations.some(r => r.targetKey === to.key && r.relation === relation)) {
            from.relations.push({ targetKey: to.key, relation })
        }
    }

    for (const item of items) {
        const root = ensure(item.type, item.label, item.source)
        if (!root) continue
        const lower = item.text.toLowerCase()

        for (const tech of KNOWN_TECH) {
            const re = new RegExp(`\\b${tech.replace('.', '\\.')}\\b`, 'i')
            if (re.test(lower)) {
                const techNode = ensure('technology', tech, item.source)
                if (techNode) link(root, techNode, 'uses')
            }
        }
    }

    return Array.from(map.values())
}
