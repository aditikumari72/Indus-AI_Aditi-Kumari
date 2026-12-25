import { NextResponse } from 'next/server'
import dbConnect from '@/lib/mongodb'
import Approval from '@/lib/models/Approval'
import AuditLog from '@/lib/models/AuditLog'
import { getToolWithHealth, MCP_TOOL_REGISTRY, requiresHumanApproval } from '@/lib/mcp/registry'

export const runtime = 'nodejs'

// GET /api/mcp → tool registry with live configuration & permission status
export async function GET() {
    return NextResponse.json({
        protocol: 'indusai-mcp/1.0',
        tools: getToolWithHealth(process.env),
    })
}

// POST /api/mcp { userId, toolName, summary?, payload?, agent? }
// Enforces read-only vs write separation: write tools queue a HITL Approval instead of executing blindly.
export async function POST(req: Request) {
    const body = await req.json().catch(() => null)
    const userId = String(body?.userId ?? '').trim()
    const toolName = String(body?.toolName ?? '').trim()
    const summary = String(body?.summary ?? `Execute ${toolName}`).trim().slice(0, 300)
    const payload = body?.payload && typeof body.payload === 'object' ? body.payload : {}
    const agent = String(body?.agent ?? 'supervisor').trim().slice(0, 60)

    if (!userId) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 })
    const tool = MCP_TOOL_REGISTRY.find(t => t.name === toolName)
    if (!tool) return NextResponse.json({ error: `Unknown MCP tool: ${toolName}` }, { status: 404 })

    if (requiresHumanApproval(toolName)) {
        try {
            await dbConnect()
            const approval = await Approval.create({
                userId,
                requestedByAgent: agent,
                toolName,
                summary,
                payload,
                status: 'pending',
            })
            await AuditLog.create({
                userId,
                action: 'mcp.approval_requested',
                resource: toolName,
                status: 'allow',
                detail: `Queued write action for human approval (${approval._id})`,
            }).catch(() => {})

            return NextResponse.json(
                {
                    requiresApproval: true,
                    message: `Tool "${toolName}" is write-capable and requires explicit human approval.`,
                    approval,
                },
                { status: 202 },
            )
        } catch (e) {
            return NextResponse.json({ error: (e as Error).message || 'Could not queue approval.' }, { status: 503 })
        }
    }

    return NextResponse.json({
        requiresApproval: false,
        status: 'authorized',
        tool: tool.name,
        access: tool.access,
    })
}
