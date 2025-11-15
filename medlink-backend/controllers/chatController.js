const ChatSession = require('../models/ChatSession');
const Message = require('../models/Message');
const CallLog = require('../models/CallLog');
const User = require('../models/User');
const File = require('../models/File');
const { validationResult } = require('express-validator');
const crypto = require('crypto');

// Create new chat session
const createChatSession = async (req, res) => {
  try {
    const { participants, appointmentId, type, topic } = req.body;

    // Generate unique session ID
    const sessionId = crypto.randomUUID();

    // Validate participants
    if (!participants || participants.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'At least 2 participants required',
      });
    }

    // Get participant details
    const participantDetails = [];
    for (const participant of participants) {
      const user = await User.findById(participant.userId);
      if (!user) {
        return res.status(404).json({
          success: false,
          message: `User ${participant.userId} not found`,
        });
      }
      participantDetails.push({
        userId: user._id,
        role: user.role,
      });
    }

    const chatSession = new ChatSession({
      sessionId,
      participants: participantDetails,
      appointmentId,
      type: type || 'general',
      topic,
      createdBy: req.user._id,
    });

    await chatSession.save();

    res.status(201).json({
      success: true,
      message: 'Chat session created successfully',
      data: chatSession,
    });
  } catch (error) {
    console.error('Create chat session error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get chat sessions for user
const getChatSessions = async (req, res) => {
  try {
    const { status = 'active', type } = req.query;

    const query = {
      'participants.userId': req.user._id,
    };

    if (status) query.status = status;
    if (type) query.type = type;

    const sessions = await ChatSession.find(query)
      .populate('participants.userId', 'profile.firstName profile.lastName role')
      .populate('appointmentId', 'date time status')
      .populate('createdBy', 'profile.firstName profile.lastName')
      .sort({ updatedAt: -1 });

    res.json({
      success: true,
      data: sessions,
    });
  } catch (error) {
    console.error('Get chat sessions error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get messages for session
const getSessionMessages = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { limit = 50, before } = req.query;

    // Check if user is participant in session
    const session = await ChatSession.findOne({
      sessionId,
      'participants.userId': req.user._id,
    });

    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Session not found or access denied',
      });
    }

    const messages = await Message.getMessagesForSession(sessionId, parseInt(limit), before ? new Date(before) : null);

    res.json({
      success: true,
      data: messages.reverse(), // Return in chronological order
    });
  } catch (error) {
    console.error('Get session messages error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Send message
const sendMessage = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { content, messageType = 'text', replyTo, fileId } = req.body;

    // Check if user is participant in session
    const session = await ChatSession.findOne({
      sessionId,
      'participants.userId': req.user._id,
      status: 'active',
    });

    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Session not found or access denied',
      });
    }

    let fileData = null;
    if (fileId) {
      const file = await File.findById(fileId);
      if (!file || file.uploadedBy.toString() !== req.user._id.toString()) {
        return res.status(400).json({
          success: false,
          message: 'Invalid file reference',
        });
      }
      fileData = {
        fileId: file._id,
        fileName: file.filename,
        fileSize: file.size,
        mimeType: file.mimetype,
        url: file.url,
      };
    }

    const message = new Message({
      sessionId,
      senderId: req.user._id,
      messageType,
      content,
      file: fileData,
      metadata: {
        replyTo,
      },
    });

    await message.save();

    // Populate sender info for response
    await message.populate('senderId', 'profile.firstName profile.lastName');
    if (fileData) {
      await message.populate('file.fileId');
    }
    if (replyTo) {
      await message.populate('metadata.replyTo');
    }

    // Emit socket event for real-time updates
    const { getIo } = require('../socket');
    const io = getIo();
    io.to(sessionId).emit('newMessage', message);

    res.status(201).json({
      success: true,
      message: 'Message sent successfully',
      data: message,
    });
  } catch (error) {
    console.error('Send message error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Edit message
const editMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { content } = req.body;

    const message = await Message.findById(messageId);

    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found',
      });
    }

    if (message.senderId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'You can only edit your own messages',
      });
    }

    await message.edit(content, req.user._id);

    res.json({
      success: true,
      message: 'Message edited successfully',
      data: message,
    });
  } catch (error) {
    console.error('Edit message error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Delete message
const deleteMessage = async (req, res) => {
  try {
    const { messageId } = req.params;

    const message = await Message.findById(messageId);

    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found',
      });
    }

    if (message.senderId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'You can only delete your own messages',
      });
    }

    await message.deleteMessage(req.user._id);

    res.json({
      success: true,
      message: 'Message deleted successfully',
    });
  } catch (error) {
    console.error('Delete message error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Add reaction to message
const addReaction = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { reaction } = req.body;

    const message = await Message.findById(messageId);

    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found',
      });
    }

    await message.addReaction(req.user._id, reaction);

    res.json({
      success: true,
      message: 'Reaction added successfully',
    });
  } catch (error) {
    console.error('Add reaction error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Mark messages as read
const markMessagesAsRead = async (req, res) => {
  try {
    const { sessionId } = req.params;

    const count = await Message.markAllAsReadForUser(req.user._id, sessionId);

    res.json({
      success: true,
      message: `${count} messages marked as read`,
    });
  } catch (error) {
    console.error('Mark messages as read error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get chat history for user
const getChatHistory = async (req, res) => {
  try {
    const { userId } = req.params;
    const { limit = 20 } = req.query;

    // Check if requesting own history or authorized
    if (userId !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied',
      });
    }

    const sessions = await ChatSession.getSessionHistoryForUser(userId, parseInt(limit));

    res.json({
      success: true,
      data: sessions,
    });
  } catch (error) {
    console.error('Get chat history error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// End chat session
const endChatSession = async (req, res) => {
  try {
    const { sessionId } = req.params;

    const session = await ChatSession.findOne({
      sessionId,
      'participants.userId': req.user._id,
    });

    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Session not found',
      });
    }

    await session.endSession();

    res.json({
      success: true,
      message: 'Chat session ended successfully',
    });
  } catch (error) {
    console.error('End chat session error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Initiate call
const initiateCall = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { receiverId, callType } = req.body;

    // Check if session exists and user is participant
    const session = await ChatSession.findOne({
      sessionId,
      'participants.userId': req.user._id,
    });

    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Session not found',
      });
    }

    // Check if receiver is participant
    const isReceiverParticipant = session.participants.some(
      p => p.userId.toString() === receiverId
    );

    if (!isReceiverParticipant) {
      return res.status(400).json({
        success: false,
        message: 'Receiver is not a participant in this session',
      });
    }

    const callId = crypto.randomUUID();

    const callLog = new CallLog({
      callId,
      sessionId,
      callerId: req.user._id,
      receiverId,
      callType,
    });

    await callLog.save();

    // Emit socket event for incoming call
    if (req.io) {
      req.io.to(receiverId).emit('incomingCall', {
        callId,
        callerId: req.user._id,
        callType,
        sessionId,
      });
    }

    res.json({
      success: true,
      message: 'Call initiated successfully',
      data: {
        callId,
        callLog,
      },
    });
  } catch (error) {
    console.error('Initiate call error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// End call
const endCall = async (req, res) => {
  try {
    const { callId } = req.params;
    const { endReason = 'completed' } = req.body;

    const callLog = await CallLog.findOne({
      callId,
      $or: [{ callerId: req.user._id }, { receiverId: req.user._id }],
    });

    if (!callLog) {
      return res.status(404).json({
        success: false,
        message: 'Call not found',
      });
    }

    await callLog.endCall(endReason);

    // Emit socket event
    if (req.io) {
      req.io.to(callLog.callerId).emit('callEnded', { callId, endReason });
      req.io.to(callLog.receiverId).emit('callEnded', { callId, endReason });
    }

    res.json({
      success: true,
      message: 'Call ended successfully',
    });
  } catch (error) {
    console.error('End call error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get call history
const getCallHistory = async (req, res) => {
  try {
    const { limit = 20 } = req.query;

    const calls = await CallLog.getCallHistoryForUser(req.user._id, parseInt(limit));

    res.json({
      success: true,
      data: calls,
    });
  } catch (error) {
    console.error('Get call history error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

module.exports = {
  createChatSession,
  getChatSessions,
  getSessionMessages,
  sendMessage,
  editMessage,
  deleteMessage,
  addReaction,
  markMessagesAsRead,
  getChatHistory,
  endChatSession,
  initiateCall,
  endCall,
  getCallHistory,
};
