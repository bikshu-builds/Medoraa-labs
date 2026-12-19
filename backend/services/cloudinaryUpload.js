const cloudinary = require("cloudinary").v2;

// Configure Cloudinary from environment variables
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

/**
 * Ensures required Cloudinary environment variables are present.
 */
function assertCloudinaryConfigured() {
  const missing = [];
  if (!process.env.CLOUDINARY_CLOUD_NAME) missing.push("CLOUDINARY_CLOUD_NAME");
  if (!process.env.CLOUDINARY_API_KEY) missing.push("CLOUDINARY_API_KEY");
  if (!process.env.CLOUDINARY_API_SECRET) missing.push("CLOUDINARY_API_SECRET");

  if (missing.length > 0) {
    throw new Error(
      `Cloudinary is not configured. Missing environment variables: ${missing.join(", ")}`
    );
  }
}

/**
 * Uploads a PDF buffer to Cloudinary using upload_stream.
 * @param {Buffer} fileBuffer - Raw PDF file buffer
 * @param {string} originalFilename - Original uploaded file name
 * @param {string} [folder="medoraa_test_transfers"] - Target Cloudinary folder
 * @returns {Promise<{ url: string, publicId: string, originalFilename: string }>}
 */
function uploadPdfToCloudinary(
  fileBuffer,
  originalFilename = "transfer-report.pdf",
  folder = "medoraa_test_transfers"
) {
  assertCloudinaryConfigured();

  const baseName = String(originalFilename || "transfer-report")
    .replace(/\.pdf$/i, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 60);
  const publicId = `${Date.now()}_${baseName || "document"}.pdf`;

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "raw",
        access_mode: "public",
        public_id: publicId,
        use_filename: true,
        unique_filename: false,
      },
      (error, result) => {
        if (error) {
          return reject(error);
        }
        return resolve({
          url: result.secure_url,
          publicId: result.public_id,
          originalFilename,
        });
      }
    );

    stream.end(fileBuffer);
  });
}

/**
 * Deletes an uploaded raw PDF from Cloudinary by its public_id.
 * @param {string} publicId
 * @returns {Promise<any>}
 */
async function deleteFromCloudinary(publicId) {
  if (!publicId) return null;
  assertCloudinaryConfigured();
  return cloudinary.uploader.destroy(publicId, { resource_type: "raw" });
}

/**
 * Generates a short-lived signed Cloudinary download URL for a raw PDF.
 * Works even when unauthenticated PDF delivery is disabled in Cloudinary Security settings.
 * @param {string} publicId
 * @returns {string}
 */
function getSignedPdfDownloadUrl(publicId) {
  assertCloudinaryConfigured();
  return cloudinary.utils.private_download_url(publicId, "", {
    resource_type: "raw",
    type: "upload",
    attachment: true,
  });
}

module.exports = {
  cloudinary,
  uploadPdfToCloudinary,
  deleteFromCloudinary,
  getSignedPdfDownloadUrl,
};
