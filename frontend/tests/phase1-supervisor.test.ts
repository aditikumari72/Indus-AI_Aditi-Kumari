import test from 'node:test'
import assert from 'node:assert/strict'
import { AgentBus, A2ABudgetError, A2A_AGENT_CARDS, AgentMessageSchema } from '../lib/agents/a2a-protocol.ts'
import { registerActiveRun, cancelActiveRun, unregisterActiveRun } from '../lib/agents/cancellation.ts'

test('A2A agent card registry exposes core supervisor and specialized agents', () => {
    const ids = new Set(A2A_AGENT_CARDS.map(c => c.id))
    assert.ok(ids.has('supervisor'))
    assert.ok(ids.has('research'))
    assert.ok(ids.has('code'))
    assert.ok(ids.has('verifier'))
    assert.ok(ids.has('critic'))
})

test('AgentBus assigns correlationId, validates messages, and tracks metrics', () => {
    const received: string[] = []
    const bus = new AgentBus({
        correlationId: 'corr-123',
        maxMessages: 5,
        maxTokenBudget: 1000,
        onMessage: m => received.push(m.id),
    })

    const msg = bus.send({
        fromAgent: 'supervisor',
        toAgent: 'research',
        type: 'task_request',
        taskId: 't1',
        payload: { instruction: 'Find papers' },
        priority: 'high',
        estimatedTokens: 200,
    })

    assert.equal(msg.correlationId, 'corr-123')
    assert.equal(received.length, 1)
    assert.equal(bus.getMetrics().tokensUsed, 200)
    assert.ok(AgentMessageSchema.safeParse(msg).success)
})

test('AgentBus enforces maxMessages to prevent infinite agent loops', () => {
    const bus = new AgentBus({ maxMessages: 2, maxTokenBudget: 5000 })
    bus.send({ fromAgent: 'supervisor', toAgent: 'research', type: 'task_request', payload: {}, priority: 'normal', estimatedTokens: 10 })
    bus.send({ fromAgent: 'research', toAgent: 'supervisor', type: 'task_result', payload: {}, priority: 'normal', estimatedTokens: 10 })

    assert.throws(
        () => bus.send({ fromAgent: 'supervisor', toAgent: 'critic', type: 'verification', payload: {}, priority: 'normal', estimatedTokens: 10 }),
        A2ABudgetError,
    )
})

test('AgentBus enforces token budget ceiling', () => {
    const bus = new AgentBus({ maxMessages: 10, maxTokenBudget: 100 })
    bus.send({ fromAgent: 'supervisor', toAgent: 'code', type: 'task_request', payload: {}, priority: 'normal', estimatedTokens: 60 })

    assert.throws(
        () => bus.send({ fromAgent: 'code', toAgent: 'supervisor', type: 'task_result', payload: {}, priority: 'normal', estimatedTokens: 50 }),
        A2ABudgetError,
    )
})

test('Cancellation registry aborts active run signal and cleans up', () => {
    const ctrl = registerActiveRun('thread-abc')
    assert.equal(ctrl.signal.aborted, false)

    const ok = cancelActiveRun('thread-abc', 'User stopped run')
    assert.equal(ok, true)
    assert.equal(ctrl.signal.aborted, true)
    assert.equal(cancelActiveRun('thread-abc'), false)

    unregisterActiveRun('thread-abc')
})
