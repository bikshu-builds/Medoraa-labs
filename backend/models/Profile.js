const mongoose = require("mongoose");

const profileSchema = new mongoose.Schema(
  {
    profileName: {
      type: String,
      required: true,
      trim: true,
    },
    code: {
      type: String,
      default: "",
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    tests: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Sample",
      },
    ],
    labPrice: {
      type: String,
      default: "-",
      trim: true,
    },
    patientPrice: {
      type: String,
      default: "-",
      trim: true,
    },
    doctorPricing: [
      {
        doctorId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Doctor",
          required: true,
        },
        labPrice: {
          type: String,
          default: "-",
          trim: true,
        },
        patientPrice: {
          type: String,
          default: "-",
          trim: true,
        },
      },
    ],
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Profile", profileSchema);
