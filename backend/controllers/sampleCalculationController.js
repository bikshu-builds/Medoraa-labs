const mongoose = require("mongoose");
const Sample = require("../models/Sample");
const SampleInputConfig = require("../models/SampleInputConfig");
const SampleCalculation = require("../models/SampleCalculation");
const {
  validateFormulaChain,
  evaluateFormulaChain,
} = require("../utils/formulaParser");

// @desc    Get formula configuration and input parameters for a specific sample
// @route   GET /api/sample-calculations/:sampleId
// @access  Private (Admin only)
exports.getSampleCalculation = async (req, res) => {
  try {
    const { sampleId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(sampleId)) {
      return res.status(400).json({ success: false, message: "Invalid sample ID" });
    }

    const sample = await Sample.findById(sampleId).lean();
    if (!sample) {
      return res.status(404).json({ success: false, message: "Sample not found" });
    }

    // Fetch configured input parameters for this sample
    const inputConfig = await SampleInputConfig.findOne({ sampleId }).lean();
    const inputParameters =
      inputConfig && Array.isArray(inputConfig.parameters) && inputConfig.parameters.length > 0
        ? inputConfig.parameters
        : [
            {
              key: "result",
              name: "Result",
              unit: sample.units && sample.units !== "-" ? sample.units : "-",
            },
          ];

    const calculation = await SampleCalculation.findOne({ sampleId }).lean();

    if (!calculation) {
      return res.status(200).json({
        success: true,
        data: {
          sampleId: sample._id.toString(),
          sampleName: sample.testName,
          calculationType: "CUSTOM",
          formulas: [],
          inputParameters,
        },
        isDefault: true,
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        ...calculation,
        sampleName: sample.testName,
        inputParameters,
      },
      isDefault: false,
    });
  } catch (err) {
    console.error("Error fetching sample calculation:", err);
    res.status(500).json({
      success: false,
      message: err.message || "Failed to fetch formula configuration",
    });
  }
};

// @desc    Save or update formula configuration for a specific sample
// @route   PUT or POST /api/sample-calculations/:sampleId
// @access  Private (Admin only)
exports.saveSampleCalculation = async (req, res) => {
  try {
    const { sampleId } = req.params;
    const { calculationType, formulas } = req.body;

    if (!mongoose.Types.ObjectId.isValid(sampleId)) {
      return res.status(400).json({ success: false, message: "Invalid sample ID" });
    }

    const sample = await Sample.findById(sampleId).lean();
    if (!sample) {
      return res.status(404).json({ success: false, message: "Sample not found" });
    }

    const validTypes = ["DIRECT", "FORMULA", "CUSTOM"];
    const selectedType = calculationType && validTypes.includes(calculationType) ? calculationType : "CUSTOM";

    let cleanFormulas = [];
    let executionOrder = [];

    if (selectedType === "DIRECT") {
      cleanFormulas = [];
    } else {
      if (Array.isArray(formulas) && formulas.length > 0) {
        // Fetch input parameter keys to validate dependencies
        const inputConfig = await SampleInputConfig.findOne({ sampleId }).lean();
        const inputKeys =
          inputConfig && Array.isArray(inputConfig.parameters) && inputConfig.parameters.length > 0
            ? inputConfig.parameters.map((p) => p.key)
            : ["result"];

        // Clean formula rows
        cleanFormulas = formulas.map((f) => {
          let rawRanges = [];
          if (Array.isArray(f.referenceRanges) && f.referenceRanges.length > 0) {
            rawRanges = f.referenceRanges.map((r) => String(r || "").trim()).filter(Boolean);
          } else if (f.referenceRange && String(f.referenceRange).trim() !== "") {
            rawRanges = String(f.referenceRange)
              .split("\n")
              .map((r) => r.trim())
              .filter(Boolean);
          }
          if (rawRanges.length === 0) {
            rawRanges = ["-"];
          }
          const parsedOrder = Number(f.displayOrder);
          const displayOrder = Number.isFinite(parsedOrder) && parsedOrder > 0 ? parsedOrder : null;
          return {
            outputName: String(f.outputName || "").trim(),
            outputKey: String(f.outputKey || "").trim(),
            unit: f.unit ? String(f.unit).trim() : "-",
            referenceRange: rawRanges.join("\n"),
            referenceRanges: rawRanges,
            displayOrder,
            expression: String(f.expression || "").trim(),
          };
        });

        // Perform strict validation: syntax, missing variables, duplicates, cycles
        const validation = validateFormulaChain(cleanFormulas, inputKeys);
        if (!validation.isValid) {
          return res.status(400).json({
            success: false,
            message: validation.error,
          });
        }

        executionOrder = validation.executionOrder || [];
      } else {
        cleanFormulas = [];
      }
    }

    const savedCalculation = await SampleCalculation.findOneAndUpdate(
      { sampleId },
      {
        sampleId,
        calculationType: selectedType,
        formulas: cleanFormulas,
      },
      {
        upsert: true,
        new: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    res.status(200).json({
      success: true,
      message: "Formula configuration saved successfully",
      data: savedCalculation,
      executionOrder,
    });
  } catch (err) {
    console.error("Error saving sample calculation:", err);
    res.status(500).json({
      success: false,
      message: err.message || "Failed to save formula configuration",
    });
  }
};

// @desc    Live simulate formula calculations with temporary input values
// @route   POST /api/sample-calculations/:sampleId/simulate
// @access  Private (Admin only)
exports.testSampleCalculation = async (req, res) => {
  try {
    const { sampleId } = req.params;
    const { formulas, values } = req.body;

    if (!Array.isArray(formulas) || formulas.length === 0) {
      return res.status(400).json({ success: false, message: "No formulas provided for testing" });
    }

    const inputConfig = await SampleInputConfig.findOne({ sampleId }).lean();
    const inputKeys =
      inputConfig && Array.isArray(inputConfig.parameters) && inputConfig.parameters.length > 0
        ? inputConfig.parameters.map((p) => p.key)
        : ["result"];

    const validation = validateFormulaChain(formulas, inputKeys);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: validation.error,
      });
    }

    const result = evaluateFormulaChain(formulas, values || {}, validation.executionOrder);

    res.status(200).json({
      success: true,
      outputs: result.outputs,
      executionOrder: result.executionOrder,
      dependencies: validation.depGraph || {},
      allDependencies: validation.allDependencies || {},
      inputValues: values || {},
      formulas: formulas.map((f) => ({
        outputKey: f.outputKey,
        outputName: f.outputName,
        expression: f.expression,
        unit: f.unit || "-",
        referenceRange: f.referenceRange || "-",
        referenceRanges: Array.isArray(f.referenceRanges) ? f.referenceRanges : undefined,
        displayOrder: Number.isFinite(Number(f.displayOrder)) && Number(f.displayOrder) > 0 ? Number(f.displayOrder) : null,
      })),
    });
  } catch (err) {
    console.error("Error simulating formula calculation:", err);
    res.status(400).json({
      success: false,
      message: err.message || "Calculation failed",
    });
  }
};

exports.simulateSampleCalculation = exports.testSampleCalculation;
