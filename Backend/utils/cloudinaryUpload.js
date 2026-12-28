const cloudinary = require("../config/cloudinary");

const uploadBuffer = (buffer, folder = "wevo") => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: "image" },
      (err, result) => (err ? reject(err) : resolve(result))
    );
    stream.end(buffer);
  });
};

module.exports = { uploadBuffer };