const fs = require('fs');
const fsPromises = require('fs/promises');
const path = require('path');
const { randomUUID } = require('crypto');
const multer = require('multer');
const { ValidationError } = require('../errors/AppError');

const cvDirectory = path.resolve(__dirname, '..', '..', 'uploads', 'cvs');
const maxCvSize = 2 * 1024 * 1024;
const storage = multer.diskStorage({
  destination(req, file, callback) {
    fs.mkdir(cvDirectory, { recursive: true }, (error) => callback(error, cvDirectory));
  },
  filename(req, file, callback) {
    callback(null, `${randomUUID()}.pdf`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: maxCvSize },
  fileFilter(req, file, callback) {
    const hasPdfExtension = path.extname(file.originalname).toLowerCase() === '.pdf';
    if (file.mimetype !== 'application/pdf' || !hasPdfExtension) {
      callback(new ValidationError('Upload a PDF file no larger than 2 MB.'));
      return;
    }
    callback(null, true);
  }
});

function uploadCv(req, res, next) {
  upload.single('cv')(req, res, (error) => {
    if (!error) {
      return next();
    }
    if (error instanceof ValidationError) {
      req.flash('error', error.message);
      return res.redirect('/student/profile');
    }
    if (error instanceof multer.MulterError) {
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? 'The CV must be no larger than 2 MB.'
        : 'Choose one PDF CV file to upload.';
      req.flash('error', message);
      return res.redirect('/student/profile');
    }
    return next(error);
  });
}

async function removeUploadedFile(file) {
  if (!file || !file.path) {
    return;
  }
  try {
    await fsPromises.unlink(file.path);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
  }
}

module.exports = { removeUploadedFile, uploadCv };
