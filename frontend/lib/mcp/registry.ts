// Typed MCP Tool Registry separating read-only vs write-capable tools
// and enforcing explicit Human-in-the-Loop approval on consequential actions.

export type ToolAccessMode = 'read-only' | 'write'
export type ToolHealthStatus = 'ready' | 'awaiting_configuration'

export type McpToolDefinition = {
    name: string
    provider: string
    description: string
    access: ToolAccessMode
    requiresApproval: boolean
    envKeysRequired: string[]
    endpoint?: string
}

export const MCP_TOOL_REGISTRY: McpToolDefinition[] = [
    {
        name: 'openalex_search',
        provider: 'OpenAlex / Crossref',
        description: 'Search academic papers, DOI metadata, and citation counts.',
        access: 'read-only',
        requiresApproval: false,
        envKeysRequired: [],
        endpoint: 'https://api.openalex.org/works',
    },
    {
        name: 'rag_hybrid_search',
        provider: 'IndusAI Local RAG',
        description: 'Retrieve ranked document chunks with page-level citations for the active user.',
        access: 'read-only',
        requiresApproval: false,
        envKeysRequired: ['MONGODB_URI'],
    },
    {
        name: 'memory_read',
        provider: 'IndusAI Memory Store',
        description: 'Search user-authorized semantic, preference, and project memories.',
        access: 'read-only',
        requiresApproval: false,
        envKeysRequired: ['MONGODB_URI'],
    },
    {
        name: 'data_profiler',
        provider: 'IndusAI Data Analyst',
        description: 'Profile CSV/JSON datasets: missing values, duplicates, descriptive stats, Pearson correlations.',
        access: 'read-only',
        requiresApproval: false,
        envKeysRequired: [],
    },
    {
        name: 'github_create_pr',
        provider: 'GitHub MCP',
        description: 'Open or modify a pull request on an authorized GitHub repository.',
        access: 'write',
        requiresApproval: true,
        envKeysRequired: ['GITHUB_TOKEN'],
    },
    {
        name: 'gmail_send_email',
        provider: 'Gmail MCP',
        description: 'Send an email on behalf of the user.',
        access: 'write',
        requiresApproval: true,
        envKeysRequired: ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET'],
    },
    {
        name: 'calendar_create_event',
        provider: 'Google Calendar MCP',
        description: 'Create or modify events on the user calendar.',
        access: 'write',
        requiresApproval: true,
        envKeysRequired: ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET'],
    },
    {
        name: 'workspace_delete_file',
        provider: 'Filesystem MCP',
        description: 'Delete a document or artifact permanently.',
        access: 'write',
        requiresApproval: true,
        envKeysRequired: [],
    },
]

export function getToolWithHealth(env: Record<string, string | undefined> = process.env) {
    return MCP_TOOL_REGISTRY.map(tool => {
        const missingKeys = tool.envKeysRequired.filter(k => {
            const v = env[k]?.trim()
            return !v || v.startsWith('your_')
        })
        const status: ToolHealthStatus = missingKeys.length === 0 ? 'ready' : 'awaiting_configuration'
        return { ...tool, status, missingKeys }
    })
}

export function requiresHumanApproval(toolName: string): boolean {
    const tool = MCP_TOOL_REGISTRY.find(t => t.name === toolName)
    if (!tool) return true // fail closed for unknown tools
    return tool.access === 'write' || tool.requiresApproval
}
