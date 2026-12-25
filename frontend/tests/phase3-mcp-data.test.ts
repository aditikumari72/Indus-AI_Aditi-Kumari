import test from 'node:test'
import assert from 'node:assert/strict'
import { getToolWithHealth, requiresHumanApproval } from '../lib/mcp/registry.ts'
import { analyzeRows, parseCsv, pearsonCorrelation } from '../lib/data/analyzer.ts'

test('MCP registry enforces human approval on write tools and unknown tools', () => {
    assert.equal(requiresHumanApproval('openalex_search'), false)
    assert.equal(requiresHumanApproval('rag_hybrid_search'), false)
    assert.equal(requiresHumanApproval('github_create_pr'), true)
    assert.equal(requiresHumanApproval('gmail_send_email'), true)
    assert.equal(requiresHumanApproval('workspace_delete_file'), true)
    assert.equal(requiresHumanApproval('nonexistent_tool'), true) // fail closed
})

test('MCP health status honestly reports awaiting_configuration when keys are missing', () => {
    const tools = getToolWithHealth({ MONGODB_URI: 'mongodb://ok' })
    const rag = tools.find(t => t.name === 'rag_hybrid_search')
    const gh = tools.find(t => t.name === 'github_create_pr')
    assert.equal(rag?.status, 'ready')
    assert.equal(gh?.status, 'awaiting_configuration')
    assert.deepEqual(gh?.missingKeys, ['GITHUB_TOKEN'])
})

test('CSV parser and analyzer compute real missing values, duplicates, stats, and correlations', () => {
    const csv = [
        'name,x,y',
        'a,1,2',
        'b,2,4',
        'c,3,6',
        'c,3,6',
        'd,,8',
    ].join('\n')
    const rows = parseCsv(csv)
    assert.equal(rows.length, 5)

    const analysis = analyzeRows(rows)
    assert.equal(analysis.rowCount, 5)
    assert.equal(analysis.columnCount, 3)
    assert.equal(analysis.duplicateRowCount, 1)

    const colX = analysis.columns.find(c => c.name === 'x')
    assert.equal(colX?.type, 'numeric')
    assert.equal(colX?.missingCount, 1)
    assert.equal(colX?.mean, 2.25)

    const corr = analysis.correlations.find(c => c.colA === 'x' && c.colB === 'y')
    assert.equal(corr?.r, 1)
    assert.equal(pearsonCorrelation([1, 2, 3], [3, 2, 1]), -1)
})
