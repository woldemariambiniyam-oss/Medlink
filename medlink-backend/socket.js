const socketIo = require('socket.io');
const jwt = require('jsonwebtoken');
const User = require('./models/User');
const ChatSession = require('./models/ChatSession');
const Message = require('./models/Message');
const CallLog = require('./models/CallLog');

let io;

const initSocket = (server) => {
  io = socketIo(server, {
    cors: {
      origin: process.env.FRONTEND_URL || 'http://localhost:3000',
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  // Authentication middleware
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token || socket.handshake.query.token;

      if (!token) {
        return next(new Error('Authentication token required'));
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.userId || decoded.id);

      if (!user) {
        return next(new Error('User not found'));
      }

      socket.userId = user._id.toString();
      socket.user = user;
      next();
    } catch (error) {
      next(new Error('Authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`User ${socket.userId} connected`);

    // Join user's personal room
    socket.join(socket.userId);

    // Handle joining chat session
    socket.on('joinSession', async (sessionId) => {
      try {
        const session = await ChatSession.findOne({
          sessionId,
          'participants.userId': socket.userId,
        });

        if (session) {
          socket.join(sessionId);
          await session.addParticipant(socket.userId, socket.user.role);

          // Notify other participants
          socket.to(sessionId).emit('userJoined', {
            userId: socket.userId,
            user: {
              firstName: socket.user.profile.firstName,
              lastName: socket.user.profile.lastName,
            },
            role: socket.user.role,
          });
        }
      } catch (error) {
        socket.emit('error', { message: 'Failed to join session' });
      }
    });

    // Handle leaving chat session
    socket.on('leaveSession', async (sessionId) => {
      try {
        const session = await ChatSession.findOne({
          sessionId,
          'participants.userId': socket.userId,
        });

        if (session) {
          socket.leave(sessionId);
          await session.removeParticipant(socket.userId);

          // Notify other participants
          socket.to(sessionId).emit('userLeft', {
            userId: socket.userId,
            user: {
              firstName: socket.user.profile.firstName,
              lastName: socket.user.profile.lastName,
            },
          });
        }
      } catch (error) {
        socket.emit('error', { message: 'Failed to leave session' });
      }
    });

    // Handle typing indicators
    socket.on('typing', (data) => {
      socket.to(data.sessionId).emit('userTyping', {
        userId: socket.userId,
        user: {
          firstName: socket.user.profile.firstName,
          lastName: socket.user.profile.lastName,
        },
        isTyping: data.isTyping,
      });
    });

    // Handle message reactions
    socket.on('addReaction', async (data) => {
      try {
        const { messageId, reaction } = data;
        const message = await Message.findById(messageId);

        if (message) {
          await message.addReaction(socket.userId, reaction);

          // Notify all participants in the session
          io.to(message.sessionId).emit('reactionAdded', {
            messageId,
            reaction: {
              userId: socket.userId,
              user: {
                firstName: socket.user.profile.firstName,
                lastName: socket.user.profile.lastName,
              },
              reaction,
            },
          });
        }
      } catch (error) {
        socket.emit('error', { message: 'Failed to add reaction' });
      }
    });

    // Handle call signaling for WebRTC
    socket.on('callOffer', (data) => {
      const { callId, offer, receiverId } = data;
      socket.to(receiverId).emit('callOffer', {
        callId,
        offer,
        callerId: socket.userId,
        caller: {
          firstName: socket.user.profile.firstName,
          lastName: socket.user.profile.lastName,
        },
      });
    });

    socket.on('callAnswer', (data) => {
      const { callId, answer, callerId } = data;
      socket.to(callerId).emit('callAnswer', {
        callId,
        answer,
      });
    });

    socket.on('iceCandidate', (data) => {
      const { callId, candidate, receiverId } = data;
      socket.to(receiverId).emit('iceCandidate', {
        callId,
        candidate,
      });
    });

    // Handle call actions
    socket.on('acceptCall', async (data) => {
      const { callId } = data;

      try {
        const callLog = await CallLog.findOne({ callId });
        if (callLog && callLog.receiverId.toString() === socket.userId) {
          callLog.status = 'connected';
          await callLog.save();

          // Notify caller
          socket.to(callLog.callerId).emit('callAccepted', { callId });
        }
      } catch (error) {
        socket.emit('error', { message: 'Failed to accept call' });
      }
    });

    socket.on('declineCall', async (data) => {
      const { callId } = data;

      try {
        const callLog = await CallLog.findOne({ callId });
        if (callLog && callLog.receiverId.toString() === socket.userId) {
          await callLog.markAsDeclined();

          // Notify caller
          socket.to(callLog.callerId).emit('callDeclined', { callId });
        }
      } catch (error) {
        socket.emit('error', { message: 'Failed to decline call' });
      }
    });

    // Handle call quality reports
    socket.on('callQualityReport', async (data) => {
      const { callId, quality } = data;

      try {
        const callLog = await CallLog.findOne({ callId });
        if (callLog) {
          callLog.quality = { ...callLog.quality, ...quality };
          await callLog.save();
        }
      } catch (error) {
        console.error('Failed to save call quality report:', error);
      }
    });

    // Handle disconnect
    socket.on('disconnect', async () => {
      console.log(`User ${socket.userId} disconnected`);

      try {
        // Update any active sessions this user was in
        const activeSessions = await ChatSession.getActiveSessionsForUser(socket.userId);

        for (const session of activeSessions) {
          await session.removeParticipant(socket.userId);

          // Notify other participants
          socket.to(session.sessionId).emit('userLeft', {
            userId: socket.userId,
            user: {
              firstName: socket.user.profile.firstName,
              lastName: socket.user.profile.lastName,
            },
            reason: 'disconnected',
          });
        }
      } catch (error) {
        console.error('Error handling disconnect:', error);
      }
    });
  });

  return io;
};

const getIo = () => {
  if (!io) {
    throw new Error('Socket.io not initialized');
  }
  return io;
};

module.exports = {
  initSocket,
  getIo,
};
