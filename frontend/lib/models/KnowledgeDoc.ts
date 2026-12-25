import mongoose from 'mongoose'

const ChunkSchema = new mongoose.Schema({
    chunkId: { type: String, required: true },
    page: { type: Number, default: 1 },
    index: { type: Number, required: true },
    text: { type: String, required: true },
    tokens: { type: Number, default: 0 },
    embedding: { type: [Number], default: [] },
}, { _id: false })

const KnowledgeDocSchema = new mongoose.Schema({
    userId: { type: String, required: true, index: true },
    knowledgeBase: { type: String, default: 'default', index: true },
    title: { type: String, required: true, maxlength: 180 },
    fileName: { type: String, required: true },
    fileType: { type: String, default: 'txt' },
    sizeBytes: { type: Number, default: 0 },
    pageCount: { type: Number, default: 1 },
    summary: { type: String, default: '' },
    chunks: { type: [ChunkSchema], default: [] },
    chunkCount: { type: Number, default: 0 },
    indexedAt: { type: Date, default: Date.now },
}, { timestamps: true })

KnowledgeDocSchema.index({ userId: 1, knowledgeBase: 1, createdAt: -1 })

export default mongoose.models.KnowledgeDoc || mongoose.model('KnowledgeDoc', KnowledgeDocSchema)
