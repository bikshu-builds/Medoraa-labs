const mongoose = require("mongoose");

const formulaSchema = new mongoose.Schema(
  {
    outputKey: {
      type: String,
      required: true,
      trim: true,
    },
    outputName: {
      type: String,
      required: true,
      trim: true,
    },
    unit: {
      type: String,
      default: "-",
      trim: true,
    },
    referenceRange: {
      type: String,
      default: "-",
      trim: true,
    },
    referenceRanges: {
      type: [String],
      default: undefined,
    },
    displayOrder: {
      type: Number,
      default: null,
    },
    expression: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { _id: false }
);

const sampleCalculationSchema = new mongoose.Schema(
  {
    sampleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Sample",
      required: true,
      unique: true,
      index: true,
    },
    calculationType: {
      type: String,
      enum: ["DIRECT", "FORMULA", "CUSTOM"],
      default: "CUSTOM",
      required: true,
    },
    formulas: {
      type: [formulaSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    collection: "samplecalculations",
  }
);

module.exports = mongoose.model("SampleCalculation", sampleCalculationSchema);
