import mongoose from 'mongoose'

const MemorySchema = new mongoose.Schema({
    userId: { type: String, required: true, index: true },
    type: {
        type: String,
        enum: ['semantic', 'episodic', 'preference', 'project'],
        default: 'semantic',
        index: true,
    },
    content: { type: String, required: true, maxlength: 2000 },
    tags: { type: [String], default: [] },
    importance: { type: Number, min: 1, max: 5, default: 3 },
    source: { type: String, default: 'user' },
    embedding: { type: [Number], default: [] },
    expiresAt: { type: Date, default: null },
}, { timestamps: true })

MemorySchema.index({ userId: 1, type: 1, createdAt: -1 })
MemorySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true })

export default mongoose.models.Memory || mongoose.model('Memory', MemorySchema)
