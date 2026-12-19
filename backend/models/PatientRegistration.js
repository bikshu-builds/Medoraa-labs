const mongoose = require("mongoose");

const patientRegistrationSchema = new mongoose.Schema(
  {
    // Section 1: Location Information
    location: {
      state: {
        type: String,
        trim: true,
      },
      district: {
        type: String,
        trim: true,
      },
      city: {
        type: String,
        trim: true,
      },
    },

    // Section 2: Patient Information
    patientName: {
      type: String,
      required: true,
      trim: true,
    },
    age: {
      value: {
        type: Number,
        required: true,
        min: 1,
      },
      type: {
        type: String,
        required: true,
        enum: ["Years", "Months", "Days"],
      },
    },
    gender: {
      type: String,
      required: true,
      enum: ["Male", "Female", "Other"],
    },
    mobileNumber: {
      type: String,
      trim: true,
      default: "",
      validate: {
        validator: function (v) {
          const raw = String(v || "").trim();
          if (!raw) return true;
          const digits = raw.replace(/\D/g, "");
          return /^[\d\s-]+$/.test(raw) && digits.length >= 8 && digits.length <= 13;
        },
        message: (props) =>
          `${props.value} is not a valid 10-digit mobile or 8–13 digit telephone number!`,
      },
    },
    address: {
      type: String,
      trim: true,
    },

    // Section 3: Referral Information
    referredBy: {
      type: String,
      required: true,
      trim: true,
    },
    sampleDrawnBy: {
      type: String, // Employee Name (Employee ID)
      trim: true,
    },

    // Section 4: Sample Received By
    sampleReceived: {
      receivedThrough: {
        type: String,
        required: true,
        enum: ["Employee", "Person", "Courier", "Bus", "None", "Transfer"],
      },
      // If "Transfer" selected
      transfer: {
        labName: { type: String, trim: true },
      },
      // If "Employee" selected
      employee: {
        name: { type: String, trim: true },
        id: { type: String, trim: true },
        mobileNumber: { type: String, trim: true },
        department: { type: String, trim: true },
        designation: { type: String, trim: true },
        dateReceived: { type: String, trim: true },
        timeReceived: { type: String, trim: true },
        remarks: { type: String, trim: true },
      },
      // If "Person" selected
      person: {
        name: { type: String, trim: true },
        mobileNumber: { type: String, trim: true },
        relationship: { type: String, trim: true }, // Relationship / Designation
        address: { type: String, trim: true },
        idProofType: { type: String, trim: true },
        idProofNumber: { type: String, trim: true },
        dateReceived: { type: String, trim: true },
        timeReceived: { type: String, trim: true },
        remarks: { type: String, trim: true },
      },
      // If "Courier" selected
      courier: {
        companyName: { type: String, trim: true },
        trackingNumber: { type: String, trim: true },
        orderNumber: { type: String, trim: true },
        contactNumber: { type: String, trim: true },
        pickupLocation: { type: String, trim: true },
        arrivalDate: { type: String, trim: true },
        arrivalTime: { type: String, trim: true },
        receivedByEmployee: { type: String, trim: true },
        packageCondition: {
          type: String,
          enum: ["Good", "Damaged", "Opened", ""],
          default: "",
        },
        remarks: { type: String, trim: true },
      },
      // If "Bus" selected
      bus: {
        busNumber: { type: String, trim: true },
        busServiceName: { type: String, trim: true },
        driverName: { type: String, trim: true },
        driverMobileNumber: { type: String, trim: true },
        conductorName: { type: String, trim: true },
        conductorMobileNumber: { type: String, trim: true },
        originLocation: { type: String, trim: true },
        destinationLocation: { type: String, trim: true },
        arrivalDate: { type: String, trim: true },
        arrivalTime: { type: String, trim: true },
        receivedByEmployee: { type: String, trim: true },
        packageCondition: { type: String, trim: true },
        remarks: { type: String, trim: true },
      },
    },

    // Section 4.5: Sample Transfer Logistics (Outsource Transfer)
    sampleTransfer: {
      modeOfTransfer: { type: String, trim: true, default: "" },
      referenceLab: { type: String, trim: true, default: "" },
      contactPersonName: { type: String, trim: true, default: "" },
      contactNumber: { type: String, trim: true, default: "" },
      vehicleNumber: { type: String, trim: true, default: "" },
      courierAgency: { type: String, trim: true, default: "" },
      docketNumber: { type: String, trim: true, default: "" },
      remarks: { type: String, trim: true, default: "" },
      transferredTestIds: [{ type: String }],
      transferredTestNames: [{ type: String }],
      testStatuses: [
        {
          testName: { type: String, trim: true },
          status: { type: String, default: "At Lab" },
        },
      ],
      transferredAt: { type: Date },
    },

    // Section 5: Registration Details
    registrationDate: {
      type: String, // DD-MM-YYYY
      required: true,
    },
    registrationTime: {
      type: String, // HH:MM:SS AM/PM
      required: true,
    },
    registrationNumber: {
      type: String,
      required: true,
      unique: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
    },
    tests: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Sample",
      },
    ],
    profiles: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Profile",
      },
    ],
    testResults: [
      {
        testId: { type: mongoose.Schema.Types.ObjectId, ref: "Sample" },
        testName: { type: String, trim: true },
        resultValue: { type: String, trim: true, default: "" },
        unit: { type: String, trim: true, default: "" },
        referenceRange: { type: String, trim: true, default: "-" },
        organ: { type: String, trim: true, default: "-" },
        category: { type: String, trim: true, default: "-" },
        method: { type: String, trim: true, default: "-" },
        reportNote: { type: String, trim: true, default: "" },
        flag: {
          type: String,
          enum: ["Normal", "Abnormal", "Critical", ""],
          default: "Normal",
        },
        // Dynamic Input Fields & Formulas Extension:
        inputValues: {
          type: mongoose.Schema.Types.Mixed,
          default: {},
        },
        calculatedValues: {
          type: mongoose.Schema.Types.Mixed,
          default: {},
        },
        calculatedOutputs: [
          {
            key: { type: String, trim: true },
            name: { type: String, trim: true },
            value: { type: mongoose.Schema.Types.Mixed },
            unit: { type: String, trim: true, default: "" },
            referenceRange: { type: String, trim: true, default: "-" },
            referenceRanges: { type: [String], default: undefined },
            displayOrder: { type: Number, default: null },
            error: { type: String, trim: true, default: null },
          },
        ],
        inputConfigVersion: { type: Number, default: 1 },
        formulaConfigVersion: { type: Number, default: 1 },
        configSnapshot: {
          type: mongoose.Schema.Types.Mixed,
          default: null,
        },
        transfer: {
          isTransferred: { type: Boolean, default: false },
          labName: { type: String, trim: true, default: "" },
          labBranch: { type: String, trim: true, default: "" },
          amount: { type: Number, default: 0 },
          pdfUrl: { type: String, trim: true, default: "" },
          pdfPublicId: { type: String, trim: true, default: "" },
          pdfFileName: { type: String, trim: true, default: "" },
          transferredAt: { type: Date },
          transferredBy: { type: String, trim: true, default: "" },
        },
      },
    ],
    authorizationStatus: {
      type: String,
      enum: [
        "PENDING",
        "RESULT_ENTERED",
        "PENDING_AUTHORIZATION",
        "AUTHORIZED",
        "FLAGGED",
        "REJECTED",
      ],
      default: "PENDING",
    },
    authorizedBy: { type: String, trim: true, default: "" },
    authorizedAt: { type: String, trim: true, default: "" },
    notes: { type: String, trim: true, default: "" },

    // Section 6: Billing & Payment Information
    subtotal: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    discountType: {
      type: String,
      enum: ["fixed", "percentage"],
      default: "fixed",
    },
    totalAmount: { type: Number, default: 0 },
    paidAmount: { type: Number, default: 0 },
    paymentMethod: { type: String, trim: true, default: "Cash" },
    paymentStatus: {
      type: String,
      enum: ["PAID", "PENDING", "PARTIAL"],
      default: "PAID",
    },

    // Section 7: System Processing Flags
    inventoryProcessed: { type: Boolean, default: false },
  },
  {
    timestamps: true,
  },
);

module.exports = mongoose.model(
  "PatientRegistration",
  patientRegistrationSchema,
);
