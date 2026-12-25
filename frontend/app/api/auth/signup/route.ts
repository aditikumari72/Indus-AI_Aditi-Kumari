import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import dbConnect from '@/lib/mongodb'
import User from '@/lib/models/User'
import AuditLog from '@/lib/models/AuditLog'
import { PROFESSION_VALUES, isValidSpecialization } from '@/lib/professions'
import {
    buildSessionCookieHeader,
    checkRateLimit,
    createSessionToken,
    getClientIp,
} from '@/lib/security/security'

const SignupSchema = z.object({
    name: z.string().min(2).max(60),
    email: z.string().email().max(180),
    password: z.string().min(6).max(200),
    profession: z.string().min(1),
    specialization: z.string().optional().default(''),
})

export async function POST(req: Request) {
    const ip = getClientIp(req)
    const rl = checkRateLimit(`signup:${ip}`, 10, 10 * 60 * 1000)
    if (!rl.allowed) {
        return NextResponse.json(
            { error: `Too many signup attempts. Retry in ${rl.retryAfterSec}s.` },
            { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
        )
    }

    try {
        const body = await req.json().catch(() => null)
        const parsed = SignupSchema.safeParse(body)
        if (!parsed.success) {
            return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Please fill in all fields validly.' }, { status: 400 })
        }

        const { name, profession, specialization = '' } = parsed.data
        const email = parsed.data.email.trim().toLowerCase()

        if (!PROFESSION_VALUES.includes(profession)) {
            return NextResponse.json({ error: 'Please select a valid profession' }, { status: 400 })
        }
        if (!isValidSpecialization(profession, specialization)) {
            return NextResponse.json({ error: profession === 'business' ? 'Please select your type of business' : 'Please select your specialization' }, { status: 400 })
        }

        await dbConnect()
        const userExists = await User.findOne({ email })
        if (userExists) {
            return NextResponse.json({ error: 'User already exists with this email' }, { status: 400 })
        }

        const salt = await bcrypt.genSalt(10)
        const hashedPassword = await bcrypt.hash(parsed.data.password, salt)

        const user = await User.create({
            name: name.trim(),
            email,
            password: hashedPassword,
            profession,
            specialization,
        })

        const token = createSessionToken({
            userId: String(user._id),
            email: user.email,
            profession: user.profession || '',
        })
        await AuditLog.create({ userId: String(user._id), action: 'auth.signup', resource: email, status: 'allow', ip }).catch(() => {})

        return NextResponse.json(
            {
                user: {
                    id: user._id,
                    name: user.name,
                    email: user.email,
                    profession: user.profession,
                    specialization: user.specialization || '',
                },
            },
            {
                status: 201,
                headers: { 'Set-Cookie': buildSessionCookieHeader(token) },
            },
        )
    } catch (error) {
        console.error('Signup error:', (error as Error).message)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
