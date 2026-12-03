const mongoose = require("mongoose");

const parameterSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    unit: {
      type: String,
      default: "",
      trim: true,
    },
    referenceRange: {
      type: String,
      default: "",
      trim: true,
    },
    referenceRanges: {
      type: [String],
      default: undefined,
    },
    subCategory: {
      type: String,
      default: "",
      trim: true,
    },
    displayOrder: {
      type: Number,
      default: null,
    },
  },
  { _id: false }
);

const sampleInputConfigSchema = new mongoose.Schema(
  {
    sampleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Sample",
      required: true,
      unique: true,
      index: true,
    },
    inputCount: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
    },
    parameters: {
      type: [parameterSchema],
      validate: {
        validator: function (v) {
          return Array.isArray(v) && v.length > 0;
        },
        message: "At least one input parameter is required",
      },
    },
  },
  {
    timestamps: true,
    collection: "sampleinputconfigs",
  }
);

module.exports = mongoose.model("SampleInputConfig", sampleInputConfigSchema);

