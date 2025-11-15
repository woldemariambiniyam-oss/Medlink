const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  sessionId: {
    type: String,
    required: true,
  },
  senderId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  messageType: {
    type: String,
    enum: ['text', 'file', 'image', 'audio', 'video', 'system'],
    default: 'text',
  },
  content: {
    type: String,
    maxlength: 2000,
  },
  file: {
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'File',
    },
    fileName: String,
    fileSize: Number,
    mimeType: String,
    url: String,
  },
  metadata: {
    edited: {
      type: Boolean,
      default: false,
    },
    editedAt: Date,
    originalContent: String,
    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Message',
    },
    reactions: [{
      userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
      reaction: String, // emoji
      reactedAt: {
        type: Date,
        default: Date.now,
      },
    }],
  },
  status: {
    type: String,
    enum: ['sent', 'delivered', 'read', 'failed'],
    default: 'sent',
  },
  readBy: [{
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    readAt: {
      type: Date,
      default: Date.now,
    },
  }],
  deleted: {
    type: Boolean,
    default: false,
  },
  deletedAt: Date,
  deletedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Indexes
messageSchema.index({ sessionId: 1, createdAt: 1 });
messageSchema.index({ senderId: 1 });
messageSchema.index({ 'readBy.userId': 1 });
messageSchema.index({ deleted: 1 });
messageSchema.index({ createdAt: -1 });

// Auto-delete messages after 2 years
messageSchema.index({ createdAt: 1 }, { expireAfterSeconds: 2 * 365 * 24 * 60 * 60 });

// Method to mark as read by user
messageSchema.methods.markAsRead = function(userId) {
  if (!this.readBy.some(read => read.userId.toString() === userId.toString())) {
    this.readBy.push({ userId });
    this.status = 'read';
  }
  return this.save();
};

// Method to add reaction
messageSchema.methods.addReaction = function(userId, reaction) {
  const existingReaction = this.metadata.reactions.find(
    r => r.userId.toString() === userId.toString()
  );

  if (existingReaction) {
    existingReaction.reaction = reaction;
    existingReaction.reactedAt = new Date();
  } else {
    this.metadata.reactions.push({ userId, reaction });
  }

  return this.save();
};

// Method to remove reaction
messageSchema.methods.removeReaction = function(userId) {
  this.metadata.reactions = this.metadata.reactions.filter(
    r => r.userId.toString() !== userId.toString()
  );
  return this.save();
};

// Method to edit message
messageSchema.methods.edit = function(newContent, editedBy) {
  if (this.senderId.toString() !== editedBy.toString()) {
    throw new Error('Only sender can edit message');
  }

  this.metadata.edited = true;
  this.metadata.editedAt = new Date();
  this.metadata.originalContent = this.content;
  this.content = newContent;

  return this.save();
};

// Method to delete message
messageSchema.methods.deleteMessage = function(deletedBy) {
  if (this.senderId.toString() !== deletedBy.toString()) {
    throw new Error('Only sender can delete message');
  }

  this.deleted = true;
  this.deletedAt = new Date();
  this.deletedBy = deletedBy;

  return this.save();
};

// Static method to get messages for session
messageSchema.statics.getMessagesForSession = function(sessionId, limit = 50, before = null) {
  const query = {
    sessionId,
    deleted: false,
  };

  if (before) {
    query.createdAt = { $lt: before };
  }

  return this.find(query)
    .populate('senderId', 'profile.firstName profile.lastName')
    .populate('file.fileId')
    .populate('metadata.replyTo')
    .populate('metadata.reactions.userId', 'profile.firstName profile.lastName')
    .sort({ createdAt: -1 })
    .limit(limit);
};

// Static method to get unread messages count for user
messageSchema.statics.getUnreadCountForUser = function(userId, sessionId = null) {
  const query = {
    deleted: false,
    senderId: { $ne: userId },
    'readBy.userId': { $ne: userId },
  };

  if (sessionId) {
    query.sessionId = sessionId;
  }

  return this.countDocuments(query);
};

// Static method to mark all messages as read for user in session
messageSchema.statics.markAllAsReadForUser = async function(userId, sessionId) {
  const messages = await this.find({
    sessionId,
    deleted: false,
    senderId: { $ne: userId },
    'readBy.userId': { $ne: userId },
  });

  for (const message of messages) {
    await message.markAsRead(userId);
  }

  return messages.length;
};

module.exports = mongoose.model('Message', messageSchema);
