import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import dbConnect from '@/lib/mongodb'
import User from '@/lib/models/User'
import AuditLog from '@/lib/models/AuditLog'
import {
    buildSessionCookieHeader,
    checkRateLimit,
    createSessionToken,
    getClientIp,
} from '@/lib/security/security'

const LoginSchema = z.object({
    email: z.string().email().max(180),
    password: z.string().min(1).max(200),
})

export async function POST(req: Request) {
    const ip = getClientIp(req)
    const rl = checkRateLimit(`login:${ip}`, 15, 10 * 60 * 1000)
    if (!rl.allowed) {
        return NextResponse.json(
            { error: `Too many login attempts. Retry in ${rl.retryAfterSec}s.` },
            { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
        )
    }

    try {
        const body = await req.json().catch(() => null)
        const parsed = LoginSchema.safeParse(body)
        if (!parsed.success) {
            return NextResponse.json({ error: 'Please provide a valid email and password.' }, { status: 400 })
        }

        const email = parsed.data.email.trim().toLowerCase()
        await dbConnect()

        const user = await User.findOne({ email })
        if (!user) {
            await AuditLog.create({ action: 'auth.login', resource: email, status: 'deny', ip, detail: 'unknown_user' }).catch(() => {})
            return NextResponse.json({ error: 'Invalid email or password' }, { status: 400 })
        }

        const validPassword = await bcrypt.compare(parsed.data.password, user.password)
        if (!validPassword) {
            await AuditLog.create({ userId: String(user._id), action: 'auth.login', resource: email, status: 'deny', ip, detail: 'bad_password' }).catch(() => {})
            return NextResponse.json({ error: 'Invalid email or password' }, { status: 400 })
        }

        const token = createSessionToken({
            userId: String(user._id),
            email: user.email,
            profession: user.profession || '',
        })
        await AuditLog.create({ userId: String(user._id), action: 'auth.login', resource: email, status: 'allow', ip }).catch(() => {})

        return NextResponse.json(
            {
                user: {
                    id: user._id,
                    name: user.name,
                    email: user.email,
                    profession: user.profession || '',
                    specialization: user.specialization || '',
                },
            },
            {
                status: 200,
                headers: { 'Set-Cookie': buildSessionCookieHeader(token) },
            },
        )
    } catch (error) {
        console.error('Login error:', (error as Error).message)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
