// scripts/checkCloudinary.js
require("dotenv").config();
const cloudinary = require("../config/cloudinary");

(async () => {
  try {
    const result = await cloudinary.api.resources({
      type: "upload",
      prefix: "wevo/avatars",
      max_results: 10,
    });
    console.log("Found:", result.resources.length, "assets in wevo/avatars");
    for (const r of result.resources) {
      console.log(" -", r.public_id, "|", r.secure_url);
    }
  } catch (e) {
    console.error("Cloudinary check failed:", e.message);
  }
})();