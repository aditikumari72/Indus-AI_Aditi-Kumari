import mongoose from 'mongoose'

const ApprovalSchema = new mongoose.Schema({
    userId: { type: String, required: true, index: true },
    threadId: { type: String, default: '' },
    requestedByAgent: { type: String, default: 'supervisor' },
    toolName: { type: String, required: true },
    summary: { type: String, required: true, maxlength: 300 },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'pending',
        index: true,
    },
    decisionNote: { type: String, default: '' },
    decidedAt: { type: Date, default: null },
}, { timestamps: true })

ApprovalSchema.index({ userId: 1, status: 1, createdAt: -1 })

export default mongoose.models.Approval || mongoose.model('Approval', ApprovalSchema)
