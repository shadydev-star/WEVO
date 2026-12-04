const multer = require("multer");
const path = require("path");
const fs = require("fs");

// Absolute upload dir (works the same on Windows / Linux / macOS)
const uploadDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, "") || ".jpg";
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith("image/")) return cb(null, true);
  cb(new Error("Only image files are allowed"), false);
};

const upload = multer({ storage, fileFilter, limits: { fileSize: 5 * 1024 * 1024 } });

/** Public URL (always forward slashes) for an uploaded multer file. */
const fileUrl = (file) => (file ? `/uploads/${file.filename}` : null);

module.exports = {
  uploadAvatar: upload.single("avatar"),
  uploadScreenshot: upload.single("screenshot"),
  uploadPostImage: upload.single("image"),
  fileUrl,
  uploadDir,
};
