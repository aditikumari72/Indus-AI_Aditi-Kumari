import mongoose from 'mongoose'

const SupervisorRunSchema = new mongoose.Schema({
    threadId: { type: String, required: true, unique: true, index: true },
    correlationId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    goal: { type: String, required: true },
    intent: { type: String, default: 'unknown' },
    complexity: { type: String, enum: ['simple', 'moderate', 'complex'], default: 'moderate' },
    status: {
        type: String,
        enum: ['running', 'completed', 'failed', 'cancelled'],
        default: 'running',
        index: true,
    },
    plan: { type: mongoose.Schema.Types.Mixed, default: [] },
    a2aMessages: { type: mongoose.Schema.Types.Mixed, default: [] },
    agentResults: { type: mongoose.Schema.Types.Mixed, default: {} },
    verification: { type: mongoose.Schema.Types.Mixed, default: null },
    critique: { type: mongoose.Schema.Types.Mixed, default: null },
    finalOutput: { type: String, default: '' },
    checkpoint: { type: mongoose.Schema.Types.Mixed, default: {} },
    metrics: {
        durationMs: { type: Number, default: 0 },
        stepsCount: { type: Number, default: 0 },
        retries: { type: Number, default: 0 },
        estimatedTokens: { type: Number, default: 0 },
    },
    error: { type: String, default: '' },
}, { timestamps: true, minimize: false })

SupervisorRunSchema.index({ userId: 1, createdAt: -1 })

export default mongoose.models.SupervisorRun || mongoose.model('SupervisorRun', SupervisorRunSchema)
