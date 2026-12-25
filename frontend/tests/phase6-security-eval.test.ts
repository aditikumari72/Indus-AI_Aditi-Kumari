import test from 'node:test'
import assert from 'node:assert/strict'
import {
    checkRateLimit,
    createSessionToken,
    isSafePublicUrl,
    redactSecrets,
    verifySessionToken,
} from '../lib/security/security.ts'
import { computeEvaluationMetrics, percentile } from '../lib/eval/metrics.ts'

test('Session token signs, verifies, and rejects tampering or expiration', () => {
    const token = createSessionToken({ userId: 'u123', email: 'test@example.com', profession: 'student' }, 60)
    const verified = verifySessionToken(token)
    assert.ok(verified)
    assert.equal(verified!.userId, 'u123')
    assert.equal(verified!.email, 'test@example.com')

    assert.equal(verifySessionToken(token + 'tampered'), null)
    const expired = createSessionToken({ userId: 'u123', email: 'test@example.com' }, -10)
    assert.equal(verifySessionToken(expired), null)
})

test('Rate limiter allows within limit and blocks excess requests', () => {
    const now = 1_000_000
    assert.equal(checkRateLimit('k-test', 2, 10_000, now).allowed, true)
    assert.equal(checkRateLimit('k-test', 2, 10_000, now + 100).allowed, true)
    const blocked = checkRateLimit('k-test', 2, 10_000, now + 200)
    assert.equal(blocked.allowed, false)
    assert.ok(blocked.retryAfterSec >= 1)
    assert.equal(checkRateLimit('k-test', 2, 10_000, now + 11_000).allowed, true)
})

test('SSRF guard blocks localhost, private IPs, metadata endpoints, and non-HTTP schemes', () => {
    assert.equal(isSafePublicUrl('https://api.openalex.org/works'), true)
    assert.equal(isSafePublicUrl('http://localhost:3000/api/auth'), false)
    assert.equal(isSafePublicUrl('http://127.0.0.1:5001/api/health'), false)
    assert.equal(isSafePublicUrl('http://169.254.169.254/latest/meta-data/'), false)
    assert.equal(isSafePublicUrl('http://192.168.1.10/admin'), false)
    assert.equal(isSafePublicUrl('file:///etc/passwd'), false)
})

test('Secret redactor masks API keys, MongoDB URIs, and passwords', () => {
    const raw = 'Error with sk-or-v1-abcdef1234567890 and hf_ABCDEF1234567890 and mongodb+srv://u:p@host/db password=secret'
    const clean = redactSecrets(raw)
    assert.ok(!clean.includes('sk-or-v1-abcdef'))
    assert.ok(!clean.includes('hf_ABCDEF'))
    assert.ok(!clean.includes('mongodb+srv://'))
    assert.ok(!clean.includes('password=secret'))
})

test('Evaluation metrics compute real percentiles, success/retry rates, and credibility', () => {
    assert.equal(percentile([100, 200, 300, 400, 1000], 50), 300)
    assert.equal(percentile([100, 200, 300, 400, 1000], 95), 1000)

    const summary = computeEvaluationMetrics({
        agentRuns: [
            { tool: 'research', output: { credibilitySummary: { averageScore: 80 }, graphMeta: { critiquePassed: true } } },
            { tool: 'research', output: { credibilitySummary: { averageScore: 60 }, graphMeta: { critiquePassed: false } } },
            { tool: 'code', output: {} },
        ],
        supervisorRuns: [
            { status: 'completed', metrics: { durationMs: 2000, retries: 0 } },
            { status: 'failed', metrics: { durationMs: 5000, retries: 1 } },
        ],
    })

    assert.equal(summary.totalAgentRuns, 3)
    assert.equal(summary.totalSupervisorRuns, 2)
    assert.equal(summary.supervisorSuccessRate, 50)
    assert.equal(summary.supervisorRetryRate, 50)
    assert.equal(summary.avgCredibilityScore, 70)
    assert.equal(summary.criticPassRate, 50)
    assert.equal(summary.toolBreakdown[0].tool, 'research')
    assert.equal(summary.toolBreakdown[0].runs, 2)
})
