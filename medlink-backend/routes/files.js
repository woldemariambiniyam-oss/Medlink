const express = require('express');
const { uploadDocuments: uploadMiddleware } = require('../utils/fileUpload');
const { uploadDocuments, getFile, deleteFile } = require('../controllers/fileController');
const { authenticateToken } = require('../middleware/authMiddleware');

const router = express.Router();

// Authentication middleware for all routes
router.use(authenticateToken);

// POST /api/files/upload/documents - Upload documents
router.post('/upload/documents', uploadMiddleware, [
  // File validation is handled by multer
], uploadDocuments);

// GET /api/files/:fileId - Get file
router.get('/:fileId', getFile);

// DELETE /api/files/:fileId - Delete file
router.delete('/:fileId', deleteFile);

module.exports = router;
