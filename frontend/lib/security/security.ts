// Zero-dependency security primitives: HMAC-SHA256 signed session tokens,
// sliding-window rate limiting, SSRF URL guards, and sensitive-data redaction.
import { createHmac, timingSafeEqual } from 'node:crypto'

export type SessionPayload = {
    userId: string
    email: string
    profession: string
    exp: number
}

export const SESSION_COOKIE_NAME = 'indus_session'
const DEFAULT_TTL_SEC = 60 * 60 * 24 * 7 // 7 days

function getSessionSecret(): string {
    return (
        process.env.SESSION_SECRET?.trim() ||
        process.env.NEXTAUTH_SECRET?.trim() ||
        'indusai-dev-session-secret-change-in-production'
    )
}

function base64UrlEncode(input: string | Buffer): string {
    return Buffer.from(input).toString('base64url')
}

function base64UrlDecode(input: string): string {
    return Buffer.from(input, 'base64url').toString('utf8')
}

export function createSessionToken(
    user: { userId: string; email: string; profession?: string },
    ttlSeconds = DEFAULT_TTL_SEC,
): string {
    const payload: SessionPayload = {
        userId: user.userId,
        email: user.email,
        profession: user.profession || '',
        exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    }
    const body = base64UrlEncode(JSON.stringify(payload))
    const sig = createHmac('sha256', getSessionSecret()).update(body).digest('base64url')
    return `${body}.${sig}`
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
    if (!token || typeof token !== 'string') return null
    const parts = token.split('.')
    if (parts.length !== 2) return null
    const [body, sig] = parts
    const expected = createHmac('sha256', getSessionSecret()).update(body).digest('base64url')
    const sigBuf = Buffer.from(sig)
    const expBuf = Buffer.from(expected)
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) return null

    try {
        const parsed = JSON.parse(base64UrlDecode(body)) as SessionPayload
        if (!parsed.userId || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null
        return parsed
    } catch {
        return null
    }
}

export function parseCookieHeader(header: string | null, name: string): string | null {
    if (!header) return null
    for (const part of header.split(';')) {
        const idx = part.indexOf('=')
        if (idx === -1) continue
        const k = part.slice(0, idx).trim()
        if (k === name) return decodeURIComponent(part.slice(idx + 1).trim())
    }
    return null
}

export function getSessionFromRequest(req: Request): SessionPayload | null {
    const token = parseCookieHeader(req.headers.get('cookie'), SESSION_COOKIE_NAME)
    return verifySessionToken(token)
}

export function buildSessionCookieHeader(token: string, maxAgeSeconds = DEFAULT_TTL_SEC): string {
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
    return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`
}

export function buildClearSessionCookieHeader(): string {
    return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
}

/* ───────────────────────── In-memory Sliding-Window Rate Limiter ───────────────────────── */

const rateBuckets = new Map<string, number[]>()

export function checkRateLimit(
    key: string,
    limit: number,
    windowMs: number,
    now = Date.now(),
): { allowed: boolean; remaining: number; retryAfterSec: number } {
    const cutoff = now - windowMs
    const prev = (rateBuckets.get(key) || []).filter(t => t > cutoff)
    if (prev.length >= limit) {
        const oldest = prev[0] || now
        return {
            allowed: false,
            remaining: 0,
            retryAfterSec: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
        }
    }
    prev.push(now)
    rateBuckets.set(key, prev)
    return { allowed: true, remaining: Math.max(0, limit - prev.length), retryAfterSec: 0 }
}

/* ───────────────────────── SSRF URL Safety Guard ───────────────────────── */

export function isSafePublicUrl(rawUrl: string): boolean {
    let parsed: URL
    try {
        parsed = new URL(rawUrl)
    } catch {
        return false
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '')
    if (
        host === 'localhost' ||
        host.endsWith('.local') ||
        host === '::1' ||
        host === '0.0.0.0' ||
        /^127\./.test(host) ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^169\.254\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
        return false
    }
    return true
}

/* ───────────────────────── Sensitive Data Redaction ───────────────────────── */

export function redactSecrets(input: string): string {
    return input
        .replace(/sk-or-v1-[a-zA-Z0-9_-]{12,}/g, '[REDACTED_OPENROUTER_KEY]')
        .replace(/sk-[a-zA-Z0-9_-]{16,}/g, '[REDACTED_API_KEY]')
        .replace(/hf_[a-zA-Z0-9]{12,}/g, '[REDACTED_HF_KEY]')
        .replace(/mongodb(\+srv)?:\/\/[^\s"']+/gi, '[REDACTED_MONGODB_URI]')
        .replace(/(password|passwd|secret|token)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
}

export function getClientIp(req: Request): string {
    return (
        req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        req.headers.get('x-real-ip')?.trim() ||
        'unknown'
    )
}
