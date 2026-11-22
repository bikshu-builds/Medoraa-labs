const express = require("express");
const router = express.Router();
const {
  getSampleCalculation,
  saveSampleCalculation,
  testSampleCalculation,
} = require("../controllers/sampleCalculationController");
const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");

// GET /api/sample-calculations/:sampleId (Accessible by authenticated staff: admin, examiner, pathologist)
router.get("/:sampleId", authMiddleware, getSampleCalculation);

// POST or PUT /api/sample-calculations/:sampleId
router.post("/:sampleId", authMiddleware, adminMiddleware, saveSampleCalculation);
router.put("/:sampleId", authMiddleware, adminMiddleware, saveSampleCalculation);

// POST /api/sample-calculations/:sampleId/simulate or /test
router.post("/:sampleId/simulate", authMiddleware, adminMiddleware, testSampleCalculation);
router.post("/:sampleId/test", authMiddleware, adminMiddleware, testSampleCalculation);

module.exports = router;

