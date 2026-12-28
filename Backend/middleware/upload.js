const multer = require("multer");
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("image/")) cb(null, true);
    else cb(new Error("Only image files are allowed"));
  },
});

const fileUrl = (file) => (file ? `/uploads/${file.filename}` : null); // will be replaced by Cloudinary URL

module.exports = {
  uploadAvatar: upload.single("avatar"),
  uploadScreenshot: upload.single("screenshot"),
  uploadPostImage: upload.single("image"),
  fileUrl,
  uploadDir: null, // no longer needed
};