const cloudinary = require("../config/cloudinary");

/** Upload a multer memory buffer to Cloudinary and return the secure URL string. */
const uploadBuffer = (buffer, folder = "wevo") => {
  if (!buffer) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: "image" },
      (err, result) => {
        if (err) return reject(err);
        resolve(result?.secure_url || null);
      }
    );
    stream.end(buffer);
  });
};

module.exports = { uploadBuffer };