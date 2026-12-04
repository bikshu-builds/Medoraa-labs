const mongoose = require("mongoose");
const Sample = require("../models/Sample");
const SampleInputConfig = require("../models/SampleInputConfig");

/**
 * Generate a camelCase parameter key from a parameter name
 */
const generateParamKey = (name, index) => {
  if (!name || String(name).trim() === "") {
    return `param${index + 1}`;
  }

  const clean = String(name).trim().replace(/[^a-zA-Z0-9\s]/g, " ");
  const words = clean.split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return `param${index + 1}`;
  }

  let camel =
    words[0].toLowerCase() +
    words
      .slice(1)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join("");

  if (/^[0-9]/.test(camel)) {
    camel = `p_${camel}`;
  }

  return camel;
};

// @desc    Fetch all samples for input fields management (Sample IDs and Test Names)
// @route   GET /api/sample-inputs/samples
// @access  Private (Admin only)
exports.getSampleInputsSamples = async (req, res) => {
  try {
    const samples = await Sample.find({}, "_id testName")
      .sort({ testName: 1 })
      .lean();

    res.status(200).json({
      success: true,
      count: samples.length,
      samples: samples.map((sample) => ({
        _id: sample._id.toString(),
        testName: sample.testName,
      })),
    });
  } catch (err) {
    console.error("Error fetching sample input fields samples:", err);
    res.status(500).json({
      success: false,
      message: err.message || "Failed to fetch samples",
    });
  }
};

// @desc    Get input field configuration for a specific sample
// @route   GET /api/sample-inputs/:sampleId
// @access  Private (Admin only)
exports.getSampleInputConfig = async (req, res) => {
  try {
    const { sampleId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(sampleId)) {
      return res.status(400).json({ success: false, message: "Invalid sample ID" });
    }

    const sample = await Sample.findById(sampleId).lean();
    if (!sample) {
      return res.status(404).json({ success: false, message: "Sample not found" });
    }

    const config = await SampleInputConfig.findOne({ sampleId }).lean();

    if (!config) {
      // Default behavior: 1 input field named "Result", key "result", unit "-"
      return res.status(200).json({
        success: true,
        data: {
          sampleId: sample._id.toString(),
          sampleName: sample.testName,
          organ: sample.organ || "-",
          category: sample.category || "-",
          reportNote: sample.reportNote || "",
          inputCount: 1,
          parameters: [
            {
              key: "result",
              name: "Result",
              unit: sample.units && sample.units !== "-" ? sample.units : "-",
              referenceRange:
                sample.referenceRange && sample.referenceRange !== "-"
                  ? sample.referenceRange
                  : "-",
              subCategory: "",
            },
          ],
        },
        isDefault: true,
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        ...config,
        sampleName: sample.testName,
        organ: sample.organ || "-",
        category: sample.category || "-",
        reportNote: sample.reportNote || "",
      },
      isDefault: false,
    });
  } catch (err) {
    console.error("Error fetching sample input config:", err);
    res.status(500).json({
      success: false,
      message: err.message || "Failed to fetch input configuration",
    });
  }
};

// @desc    Create or update input field configuration for a specific sample
// @route   POST or PUT /api/sample-inputs/:sampleId
// @access  Private (Admin only)
exports.saveSampleInputConfig = async (req, res) => {
  try {
    const { sampleId } = req.params;
    const { parameters, inputCount } = req.body;

    if (!mongoose.Types.ObjectId.isValid(sampleId)) {
      return res.status(400).json({ success: false, message: "Invalid sample ID" });
    }

    const sample = await Sample.findById(sampleId).lean();
    if (!sample) {
      return res.status(404).json({ success: false, message: "Sample not found" });
    }

    if (!parameters || !Array.isArray(parameters) || parameters.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Parameters array is required and must contain at least one input field",
      });
    }

    // Validate that field names and variable keys are unique within the test and not empty
    const usedNames = new Set();
    const usedKeys = new Set();
    const cleanParameters = [];

    for (let i = 0; i < parameters.length; i++) {
      const param = parameters[i];
      const name = param && param.name ? String(param.name).trim() : "";

      if (!name) {
        return res.status(400).json({
          success: false,
          message: `Input field name at row ${i + 1} cannot be empty`,
        });
      }

      const lowerName = name.toLowerCase();
      if (usedNames.has(lowerName)) {
        return res.status(400).json({
          success: false,
          message: `Duplicate field name: "${name}". Field names must be unique within the test.`,
        });
      }
      usedNames.add(lowerName);

      // Generate or clean variable key
      let key = param.key ? String(param.key).trim() : "";
      if (!key) {
        key = generateParamKey(name, i);
      } else {
        key = key.replace(/[^a-zA-Z0-9_]/g, "");
        if (/^[0-9]/.test(key)) key = `p_${key}`;
      }

      if (!key) {
        return res.status(400).json({
          success: false,
          message: `Variable key for field "${name}" at row ${i + 1} cannot be empty`,
        });
      }

      const lowerKey = key.toLowerCase();
      if (usedKeys.has(lowerKey)) {
        return res.status(400).json({
          success: false,
          message: `Duplicate variable key: "${key}". Variable keys must be unique within the test.`,
        });
      }
      usedKeys.add(lowerKey);

      // Process referenceRange and referenceRanges array
      let rawRanges = [];
      if (Array.isArray(param.referenceRanges) && param.referenceRanges.length > 0) {
        rawRanges = param.referenceRanges.map((r) => String(r || "").trim()).filter(Boolean);
      } else if (param.referenceRange && String(param.referenceRange).trim() !== "") {
        // Split by newline if present
        rawRanges = String(param.referenceRange)
          .split("\n")
          .map((r) => r.trim())
          .filter(Boolean);
      }
      if (rawRanges.length === 0) {
        rawRanges = ["-"];
      }
      const combinedRange = rawRanges.join("\n");

      const parsedOrder = Number(param.displayOrder);
      const displayOrder = Number.isFinite(parsedOrder) && parsedOrder > 0 ? parsedOrder : i + 1;

      cleanParameters.push({
        key,
        name,
        unit: param.unit && String(param.unit).trim() !== "" ? String(param.unit).trim() : "-",
        referenceRange: combinedRange,
        referenceRanges: rawRanges,
        subCategory: param.subCategory && String(param.subCategory).trim() !== "" ? String(param.subCategory).trim() : "",
        displayOrder,
      });
    }

    const savedConfig = await SampleInputConfig.findOneAndUpdate(
      { sampleId },
      {
        sampleId,
        inputCount: cleanParameters.length,
        parameters: cleanParameters,
      },
      {
        upsert: true,
        new: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    if (req.body.reportNote !== undefined) {
      await Sample.findByIdAndUpdate(sampleId, {
        reportNote: String(req.body.reportNote || "").trim(),
      });
    }

    res.status(200).json({
      success: true,
      message: "Sample input fields configuration saved successfully",
      data: savedConfig,
    });
  } catch (err) {
    console.error("Error saving sample input config:", err);
    res.status(500).json({
      success: false,
      message: err.message || "Failed to save input configuration",
    });
  }
};
