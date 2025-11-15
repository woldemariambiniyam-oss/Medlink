const express = require('express');
const { body, param, query } = require('express-validator');
const {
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
} = require('../controllers/chatController');
const { authenticateToken } = require('../middleware/authMiddleware');

const router = express.Router();

// All chat routes require authentication
router.use(authenticateToken);

// Chat sessions
router.post('/sessions', [
  body('participants').isArray({ min: 2 }).withMessage('At least 2 participants required'),
  body('participants.*.userId').isMongoId().withMessage('Invalid user ID'),
  body('appointmentId').optional().isMongoId().withMessage('Invalid appointment ID'),
  body('type').optional().isIn(['consultation', 'follow_up', 'emergency', 'general']).withMessage('Invalid session type'),
  body('topic').optional().isLength({ max: 200 }).withMessage('Topic too long'),
], createChatSession);

router.get('/sessions', [
  query('status').optional().isIn(['active', 'ended', 'scheduled']).withMessage('Invalid status'),
  query('type').optional().isIn(['consultation', 'follow_up', 'emergency', 'general']).withMessage('Invalid type'),
], getChatSessions);

router.put('/sessions/:sessionId/end', [
  param('sessionId').notEmpty().withMessage('Session ID required'),
], endChatSession);

// Messages
router.get('/sessions/:sessionId/messages', [
  param('sessionId').notEmpty().withMessage('Session ID required'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('before').optional().isISO8601().withMessage('Invalid date'),
], getSessionMessages);

router.post('/sessions/:sessionId/messages', [
  param('sessionId').notEmpty().withMessage('Session ID required'),
  body('content').optional().isLength({ max: 2000 }).withMessage('Message too long'),
  body('messageType').optional().isIn(['text', 'file', 'image', 'audio', 'video', 'system']).withMessage('Invalid message type'),
  body('replyTo').optional().isMongoId().withMessage('Invalid reply message ID'),
  body('fileId').optional().isMongoId().withMessage('Invalid file ID'),
], sendMessage);

router.put('/messages/:messageId', [
  param('messageId').isMongoId().withMessage('Invalid message ID'),
  body('content').notEmpty().withMessage('Content required').isLength({ max: 2000 }).withMessage('Content too long'),
], editMessage);

router.delete('/messages/:messageId', [
  param('messageId').isMongoId().withMessage('Invalid message ID'),
], deleteMessage);

router.post('/messages/:messageId/reactions', [
  param('messageId').isMongoId().withMessage('Invalid message ID'),
  body('reaction').notEmpty().withMessage('Reaction required'),
], addReaction);

router.put('/sessions/:sessionId/read', [
  param('sessionId').notEmpty().withMessage('Session ID required'),
], markMessagesAsRead);

// Chat history
router.get('/history/:userId', [
  param('userId').isMongoId().withMessage('Invalid user ID'),
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Limit must be between 1 and 50'),
], getChatHistory);

// Calls
router.post('/sessions/:sessionId/calls', [
  param('sessionId').notEmpty().withMessage('Session ID required'),
  body('receiverId').isMongoId().withMessage('Invalid receiver ID'),
  body('callType').isIn(['audio', 'video']).withMessage('Invalid call type'),
], initiateCall);

router.put('/calls/:callId/end', [
  param('callId').notEmpty().withMessage('Call ID required'),
  body('endReason').optional().isIn(['completed', 'declined', 'missed', 'network_error', 'user_ended', 'timeout']).withMessage('Invalid end reason'),
], endCall);

router.get('/calls/history', [
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Limit must be between 1 and 50'),
], getCallHistory);

module.exports = router;
