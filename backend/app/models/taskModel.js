/*
 * Mongoose model for a task.
 */
const mongoose = require('mongoose');
const { Schema } = mongoose;

const MAX_TEXT_LENGTH = 200;

const taskSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    text: { type: String, required: true, trim: true, maxlength: MAX_TEXT_LENGTH },
    done: { type: Boolean, default: false },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    // Only set for demo accounts. MongoDB deletes the task automatically once
    // this time passes (TTL index), so demo data never piles up.
    expiresAt: { type: Date }
  },
  { collection: 'Tasks' }
);

taskSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Task = mongoose.model('Task', taskSchema);

Task.MAX_TEXT_LENGTH = MAX_TEXT_LENGTH;

module.exports = Task;
