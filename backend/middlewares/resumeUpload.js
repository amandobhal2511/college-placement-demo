import multer from 'multer';

export const maxResumeBytes = (process.env.VERCEL ? 4 : 5) * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxResumeBytes, files: 1, fields: 12, fieldSize: 512000, parts: 13 },
  fileFilter(req, file, callback) {
    if (file.mimetype !== 'application/pdf' || !/\.pdf$/i.test(file.originalname)) return callback(Object.assign(new Error('Choose a PDF resume (.pdf, application/pdf).'), { status: 400 }));
    callback(null, true);
  },
}).single('resume');

export function resumeUpload(req, res, next) {
  if (!req.is('multipart/form-data')) return next(Object.assign(new Error('Submit the application as multipart form data with a PDF resume.'), { status: 400 }));
  upload(req, res, error => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      error.status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      error.message = error.code === 'LIMIT_FILE_SIZE' ? `Resume exceeds ${maxResumeBytes / 1024 / 1024} MB. Choose a smaller PDF.` : 'Submit exactly one PDF resume and valid application fields.';
    } else if (!error.status) { error.status = 400; error.message = 'The upload could not be read. Select your PDF and try again.'; }
    next(error);
  });
}
