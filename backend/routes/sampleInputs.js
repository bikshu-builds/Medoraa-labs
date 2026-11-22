const express = require("express");
const router = express.Router();
const {
  getSampleInputsSamples,
  getSampleInputConfig,
  saveSampleInputConfig,
} = require("../controllers/sampleInputController");
const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");

// Route to fetch all samples for input field management list
// GET /api/sample-inputs/samples
router.get("/samples", authMiddleware, adminMiddleware, getSampleInputsSamples);

// Routes for individual sample input configurations
// GET /api/sample-inputs/:sampleId (Accessible by authenticated staff: admin, examiner, pathologist)
router.get("/:sampleId", authMiddleware, getSampleInputConfig);

// POST or PUT /api/sample-inputs/:sampleId
router.post("/:sampleId", authMiddleware, adminMiddleware, saveSampleInputConfig);
router.put("/:sampleId", authMiddleware, adminMiddleware, saveSampleInputConfig);

module.exports = router;
