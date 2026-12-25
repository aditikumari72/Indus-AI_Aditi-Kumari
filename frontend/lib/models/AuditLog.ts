import mongoose from 'mongoose'

const AuditLogSchema = new mongoose.Schema({
    userId: { type: String, default: 'anonymous', index: true },
    action: { type: String, required: true, index: true },
    resource: { type: String, default: '' },
    status: { type: String, enum: ['allow', 'deny', 'error'], default: 'allow' },
    ip: { type: String, default: '' },
    detail: { type: String, default: '' },
}, { timestamps: true })

AuditLogSchema.index({ createdAt: -1 })

export default mongoose.models.AuditLog || mongoose.model('AuditLog', AuditLogSchema)
