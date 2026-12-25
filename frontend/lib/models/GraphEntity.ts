import mongoose from 'mongoose'

const GraphEntitySchema = new mongoose.Schema({
    userId: { type: String, required: true, index: true },
    key: { type: String, required: true },
    label: { type: String, required: true },
    type: {
        type: String,
        enum: ['user', 'project', 'skill', 'goal', 'task', 'document', 'topic', 'organization', 'technology'],
        required: true,
    },
    source: { type: String, default: 'extracted' },
    weight: { type: Number, default: 1 },
    relations: {
        type: [{
            targetKey: { type: String, required: true },
            relation: { type: String, required: true },
        }],
        default: [],
    },
}, { timestamps: true })

GraphEntitySchema.index({ userId: 1, key: 1 }, { unique: true })

export default mongoose.models.GraphEntity || mongoose.model('GraphEntity', GraphEntitySchema)
