const { validationResult } = require('express-validator');
const { uploadToS3, deleteFromS3, getSignedUrl } = require('../utils/fileUpload');

// Upload documents
const uploadDocuments = async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No files uploaded',
      });
    }

    const uploadedFiles = [];

    for (const file of req.files) {
      const uploadResult = await uploadToS3(file, 'documents');
      uploadedFiles.push({
        filename: file.originalname,
        url: uploadResult.url,
        key: uploadResult.key,
        size: file.size,
        mimetype: file.mimetype,
        uploadedAt: new Date(),
      });
    }

    res.json({
      success: true,
      message: 'Documents uploaded successfully',
      data: uploadedFiles,
    });
  } catch (error) {
    console.error('Upload documents error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get file by ID/key
const getFile = async (req, res) => {
  try {
    const { fileId } = req.params;

    // In a real implementation, you would look up the file in the database
    // For now, we'll assume the fileId is the S3 key
    const signedUrl = await getSignedUrl(fileId);

    res.json({
      success: true,
      data: {
        url: signedUrl,
      },
    });
  } catch (error) {
    console.error('Get file error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Delete file
const deleteFile = async (req, res) => {
  try {
    const { fileId } = req.params;

    // In a real implementation, you would:
    // 1. Check if user has permission to delete the file
    // 2. Look up the file in the database to get the S3 key
    // 3. Delete from S3
    // 4. Remove from database

    await deleteFromS3(fileId);

    res.json({
      success: true,
      message: 'File deleted successfully',
    });
  } catch (error) {
    console.error('Delete file error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

module.exports = {
  uploadDocuments,
  getFile,
  deleteFile,
};
