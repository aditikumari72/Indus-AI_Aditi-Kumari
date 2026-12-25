// Active in-process workflow cancellation registry keyed by threadId.
const activeRuns = new Map<string, AbortController>()

export function registerActiveRun(threadId: string): AbortController {
    const existing = activeRuns.get(threadId)
    if (existing) existing.abort('Replaced by newer run')
    const controller = new AbortController()
    activeRuns.set(threadId, controller)
    return controller
}

export function cancelActiveRun(threadId: string, reason = 'Cancelled by user'): boolean {
    const controller = activeRuns.get(threadId)
    if (!controller) return false
    controller.abort(reason)
    activeRuns.delete(threadId)
    return true
}

export function unregisterActiveRun(threadId: string) {
    activeRuns.delete(threadId)
}
