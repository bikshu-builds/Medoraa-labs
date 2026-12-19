const crypto = require("crypto");
const { performance } = require("perf_hooks");
const mongoose = require("mongoose");
const PatientRegistration = require("../models/PatientRegistration");
const Counter = require("../models/Counter");
const Sample = require("../models/Sample");
const Doctor = require("../models/Doctor");
const SampleInputConfig = require("../models/SampleInputConfig");
const SampleCalculation = require("../models/SampleCalculation");
const Settings = require("../models/Settings");
const {
  evaluateFormulaChain,
  validateFormulaChain,
} = require("../utils/formulaParser");
const {
  consumeInventoryForRegistration,
} = require("../services/inventoryConsumptionService");

// Helper to resolve referring doctor's degree from Doctor collection for reports
const resolveReferredDoctorDegree = async (referredBy) => {
  if (!referredBy || typeof referredBy !== "string") return "";
  const trimmed = referredBy.trim();
  const lower = trimmed.toLowerCase();
  if (!trimmed || lower === "self" || lower.startsWith("self (") || lower === "walk-in" || lower === "walking") {
    return "";
  }

  const refMatch = trimmed.match(/\(Ref:\s*([^)]+)\)/i);
  if (refMatch && refMatch[1]) {
    const code = refMatch[1].trim();
    const docByCode = await Doctor.findOne({ doctorCode: code }).select("degree").lean();
    if (docByCode && docByCode.degree) return String(docByCode.degree).trim();
  }

  const cleanName = trimmed.replace(/\s*\([^)]*\)/g, "").trim();
  if (!cleanName) return "";
  const escapedFull = cleanName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const withoutDr = cleanName.replace(/^dr\.?\s+/i, "").trim();
  const escapedNoDr = withoutDr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const docByName = await Doctor.findOne({
    $or: [
      { doctorName: new RegExp(`^${escapedFull}$`, "i") },
      ...(withoutDr ? [{ doctorName: new RegExp(`^(?:dr\\.?\\s+)?${escapedNoDr}$`, "i") }] : []),
    ],
  })
    .select("degree")
    .lean();

  return docByName && docByName.degree ? String(docByName.degree).trim() : "";
};

// Helper to get auto-generated IST (Asia/Kolkata) date, time, and YYYYMMDD code
const getFormattedDateTime = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const map = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }

  const day = map.day;
  const month = map.month;
  const year = map.year;
  const dateStr = `${day}-${month}-${year}`; // DD-MM-YYYY

  const hour24 = Number(map.hour) % 24;
  const minutes = map.minute;
  const seconds = map.second;
  const ampm = hour24 >= 12 ? "PM" : "AM";
  const hours12 = hour24 % 12 || 12; // Hour '0' should be '12'
  const hoursStr = String(hours12).padStart(2, "0");

  const timeStr = `${hoursStr}:${minutes}:${seconds} ${ampm}`; // HH:MM:SS AM/PM
  const shortTimeStr = `${hoursStr}:${minutes} ${ampm}`; // HH:MM AM/PM
  const dateCodeStr = `${year}${month}${day}`; // YYYYMMDD

  return { dateStr, timeStr, shortTimeStr, dateCodeStr };
};

// Resolve custom registrationDate / registrationTime into normalized DD-MM-YYYY, hh:mm:ss AM/PM, and YYYYMMDD
const resolveRegistrationDateTime = (customDate, customTime) => {
  const sys = getFormattedDateTime();
  let dateStr = sys.dateStr;
  let timeStr = sys.timeStr;
  let dateCodeStr = sys.dateCodeStr;

  if (customDate && typeof customDate === "string") {
    const trimmedDate = customDate.trim();
    const isoMatch = trimmedDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const dmyMatch = trimmedDate.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
    if (isoMatch) {
      const [, yyyy, mm, dd] = isoMatch;
      dateStr = `${dd}-${mm}-${yyyy}`;
      dateCodeStr = `${yyyy}${mm}${dd}`;
    } else if (dmyMatch) {
      const [, dd, mm, yyyy] = dmyMatch;
      dateStr = `${dd}-${mm}-${yyyy}`;
      dateCodeStr = `${yyyy}${mm}${dd}`;
    }
  }

  if (customTime && typeof customTime === "string") {
    const trimmedTime = customTime.trim();
    const m24 = trimmedTime.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    const m12 = trimmedTime.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
    if (m24) {
      const hh24 = Number(m24[1]);
      const mm = m24[2];
      const ss = m24[3] || "00";
      if (hh24 >= 0 && hh24 <= 23 && Number(mm) <= 59 && Number(ss) <= 59) {
        const ampm = hh24 >= 12 ? "PM" : "AM";
        const hh12 = String(hh24 % 12 || 12).padStart(2, "0");
        timeStr = `${hh12}:${mm}:${ss} ${ampm}`;
      }
    } else if (m12) {
      const hh12 = String(Number(m12[1])).padStart(2, "0");
      const mm = m12[2];
      const ss = m12[3] || "00";
      const ampm = m12[4].toUpperCase();
      if (Number(hh12) >= 1 && Number(hh12) <= 12 && Number(mm) <= 59 && Number(ss) <= 59) {
        timeStr = `${hh12}:${mm}:${ss} ${ampm}`;
      }
    }
  }

  return { dateStr, timeStr, dateCodeStr };
};

const TOTAL_COUNTER_ID = "registrationTotalCount";

// Format patient registration number as yymmdd-totalpatientcount (e.g., 261207-01)
const buildFormattedRegistrationNumber = (dateCodeStr, seq) => {
  const shortDate = String(dateCodeStr || "").slice(2, 8);
  const paddedCount = String(seq).padStart(2, "0");
  return `${shortDate}-${paddedCount}`;
};

const getNextTotalPatientSeq = async () => {
  const existing = await Counter.findById(TOTAL_COUNTER_ID);
  if (existing) {
    return existing.seq + 1;
  }
  const currentTotal = await PatientRegistration.countDocuments();
  return currentTotal + 1;
};

const allocateTotalPatientSeq = async () => {
  const existing = await Counter.findById(TOTAL_COUNTER_ID);
  if (!existing) {
    const currentTotal = await PatientRegistration.countDocuments();
    try {
      await Counter.create({ _id: TOTAL_COUNTER_ID, seq: currentTotal });
    } catch (err) {
      // Ignore duplicate key race if another concurrent request initialized the counter first
    }
  }
  const counter = await Counter.findByIdAndUpdate(
    { _id: TOTAL_COUNTER_ID },
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true },
  );
  return counter.seq;
};

const MAX_PDF_CACHE_ENTRIES = 25;
const pdfBufferCache = new Map();

const getCachedPdf = (cacheKey) => {
  const entry = pdfBufferCache.get(cacheKey);
  if (!entry) return null;
  pdfBufferCache.delete(cacheKey);
  pdfBufferCache.set(cacheKey, entry);
  return entry;
};

const setCachedPdf = (cacheKey, buffer) => {
  if (!buffer) return;
  if (pdfBufferCache.has(cacheKey)) {
    pdfBufferCache.delete(cacheKey);
  }
  pdfBufferCache.set(cacheKey, buffer);
  if (pdfBufferCache.size > MAX_PDF_CACHE_ENTRIES) {
    const oldestKey = pdfBufferCache.keys().next().value;
    if (oldestKey !== undefined) pdfBufferCache.delete(oldestKey);
  }
};

// Build download filename: report-<patientName>-<totalpatientcount>.pdf / receipt-<patientName>-<totalpatientcount>.pdf
const buildPdfDownloadFilename = (prefix, registration, includeHeaderFooter = true) => {
  const safeName =
    String(registration?.patientName || "patient")
      .trim()
      .replace(/\s+/g, "_")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .replace(/^[_-]+|[_-]+$/g, "") || "patient";

  const regNo = String(registration?.registrationNumber || "").trim();
  const parts = regNo ? regNo.split("-") : [];
  const totalCount =
    parts.length >= 2 && parts[parts.length - 1]
      ? parts[parts.length - 1]
      : (regNo || String(registration?._id || "01"));

  const suffix = includeHeaderFooter ? "" : "-letterhead";
  return `${prefix}-${safeName}-${totalCount}${suffix}.pdf`;
};

// @desc    Get next predicted registration number
// @route   GET /api/admin/registrations/next-id
exports.getNextRegistrationNumber = async (req, res) => {
  try {
    const { dateCodeStr } = resolveRegistrationDateTime(req.query?.date, null);
    const nextSeq = await getNextTotalPatientSeq();
    const nextRegistrationNumber = buildFormattedRegistrationNumber(dateCodeStr, nextSeq);

    res.status(200).json({
      success: true,
      data: {
        nextRegistrationNumber,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Register a new patient
// @route   POST /api/admin/registrations
exports.addRegistration = async (req, res) => {
  try {
    const {
      location,
      patientName,
      age,
      gender,
      mobileNumber,
      address,
      referredBy,
      sampleDrawnBy,
      sampleReceived,
      registrationDate: customRegDate,
      registrationTime: customRegTime,
    } = req.body;

    // Resolve system or customized Date & Time & Date Code
    const { dateStr, timeStr, dateCodeStr } = resolveRegistrationDateTime(
      customRegDate,
      customRegTime,
    );

    // Allocate cumulative total patient count & build yymmdd-totalpatientcount registration number
    const totalPatientSeq = await allocateTotalPatientSeq();
    const registrationNumber = buildFormattedRegistrationNumber(dateCodeStr, totalPatientSeq);

    const registration = await PatientRegistration.create({
      location,
      patientName,
      age,
      gender,
      mobileNumber: mobileNumber ? String(mobileNumber).trim() : "",
      address,
      referredBy,
      sampleDrawnBy,
      sampleReceived,
      registrationDate: dateStr,
      registrationTime: timeStr,
      registrationNumber,
      createdBy: req.user.id,
    });

    res.status(201).json({
      success: true,
      message: "Patient registered successfully",
      data: registration,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Get all patient registrations
// @route   GET /api/admin/registrations
exports.getRegistrations = async (req, res) => {
  try {
    const registrations = await PatientRegistration.find()
      .sort({ createdAt: -1 })
      .populate("createdBy", "name email")
      .populate("tests")
      .populate({
        path: "profiles",
        populate: { path: "tests", select: "testName category organ container" },
      });
    res.status(200).json({ success: true, data: registrations });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Update selected tests/samples for a registration
// @route   PUT /api/admin/registrations/:id/tests
exports.updateRegistrationTests = async (req, res) => {
  try {
    const {
      testIds,
      profileIds,
      subtotal,
      discount,
      discountType,
      totalAmount,
      paidAmount,
      paymentMethod,
      paymentStatus,
    } = req.body;

    const existingRegistration = await PatientRegistration.findById(req.params.id);
    if (!existingRegistration) {
      return res
        .status(404)
        .json({ success: false, message: "Registration not found" });
    }

    const existingResultsRaw = Array.isArray(existingRegistration.testResults)
      ? existingRegistration.testResults.map((tr) => (tr.toObject ? tr.toObject() : { ...tr }))
      : [];

    const hasEnteredObservation = (tr) => {
      if (!tr) return false;
      if (tr.resultValue && String(tr.resultValue).trim() !== "" && String(tr.resultValue).trim() !== "—") return true;
      if (tr.inputValues && typeof tr.inputValues === "object" && Object.values(tr.inputValues).some((v) => v !== undefined && v !== null && String(v).trim() !== "")) return true;
      if (Array.isArray(tr.calculatedOutputs) && tr.calculatedOutputs.some((co) => co && co.value !== null && co.value !== undefined)) return true;
      return false;
    };

    const existingByTestId = new Map();
    const existingByTestName = new Map();
    existingResultsRaw.forEach((tr, idx) => {
      if (tr.testId) {
        const tid = String(tr.testId);
        if (!existingByTestId.has(tid)) existingByTestId.set(tid, { tr, idx });
      }
      if (tr.testName) {
        const tname = String(tr.testName).trim().toLowerCase();
        if (tname && !existingByTestName.has(tname)) existingByTestName.set(tname, { tr, idx });
      }
    });

    const consumedIndices = new Set();

    // Fetch sample master details to merge with existing testResults (preserving any observed values)
    let initialTestResults = [];
    let calculatedSubtotal = 0;
    if (Array.isArray(testIds) && testIds.length > 0) {
      const samples = await Sample.find({ _id: { $in: testIds } });
      initialTestResults = samples.map((s) => {
        const sid = String(s._id);
        const sNameNorm = String(s.testName || "").trim().toLowerCase();
        let matched = existingByTestId.get(sid);
        if (!matched && sNameNorm) {
          const byName = existingByTestName.get(sNameNorm);
          if (byName && !consumedIndices.has(byName.idx)) {
            matched = byName;
          }
        }

        if (matched) {
          consumedIndices.add(matched.idx);
          const prev = matched.tr;
          return {
            ...prev,
            testId: prev.testId || s._id,
            testName: prev.testName || s.testName,
            unit:
              prev.unit !== undefined && prev.unit !== ""
                ? prev.unit
                : s.units && s.units !== "-"
                  ? s.units
                  : s.unit && s.unit !== "-"
                    ? s.unit
                    : "",
            referenceRange: prev.referenceRange || s.referenceRange || "-",
            organ: prev.organ && prev.organ !== "-" ? prev.organ : s.organ || "-",
            category: prev.category && prev.category !== "-" ? prev.category : s.category || "-",
            method: prev.method && prev.method !== "-" ? prev.method : s.method || "-",
          };
        }

        return {
          testId: s._id,
          testName: s.testName,
          resultValue: "",
          unit:
            s.units && s.units !== "-"
              ? s.units
              : s.unit && s.unit !== "-"
                ? s.unit
                : "",
          referenceRange: s.referenceRange || "-",
          organ: s.organ || "-",
          category: s.category || "-",
          method: s.method || "-",
          flag: "Normal",
        };
      });
      calculatedSubtotal = samples.reduce(
        (sum, s) => sum + (parseFloat(s.patientPrice) || 0),
        0,
      );
    }

    // Preserve any manually added Examiner rows (no master testId) that already have entered values
    existingResultsRaw.forEach((tr, idx) => {
      if (!consumedIndices.has(idx) && !tr.testId && hasEnteredObservation(tr)) {
        initialTestResults.push(tr);
      }
    });

    const finalSubtotal =
      subtotal !== undefined ? subtotal : calculatedSubtotal;
    const finalDiscount = discount !== undefined ? discount : 0;
    const finalDiscountType =
      discountType !== undefined ? discountType : "fixed";

    let calculatedDiscountVal = finalDiscount;
    if (finalDiscountType === "percentage") {
      // Only convert if finalDiscount is passed as raw rate (e.g. <= 100) and subtotal was not explicitly sent with evaluated rupee discount
      if (subtotal === undefined && finalDiscount <= 100) {
        calculatedDiscountVal = (finalSubtotal * finalDiscount) / 100;
      } else if (
        subtotal !== undefined &&
        finalDiscount <= 100 &&
        req.body.isRawPercentage
      ) {
        calculatedDiscountVal = (finalSubtotal * finalDiscount) / 100;
      }
    }
    calculatedDiscountVal = Math.min(
      finalSubtotal,
      Math.max(0, calculatedDiscountVal),
    );

    const finalTotalAmount =
      totalAmount !== undefined
        ? totalAmount
        : Math.max(0, finalSubtotal - calculatedDiscountVal);
    // If paidAmount is not specified or blank, default to 0 so the remaining amount shows as DUE (PENDING)
    const finalPaidAmount =
      paidAmount !== undefined ? paidAmount : 0;
    const finalPaymentStatus =
      paymentStatus !== undefined
        ? paymentStatus
        : finalTotalAmount === 0
          ? "PAID"
          : finalPaidAmount >= finalTotalAmount
            ? "PAID"
            : finalPaidAmount > 0
              ? "PARTIAL"
              : "PENDING";

    const updateData = {
      tests: testIds,
      testResults: initialTestResults,
      subtotal: finalSubtotal,
      discount: calculatedDiscountVal,
      discountType: finalDiscountType,
      totalAmount: finalTotalAmount,
      paidAmount: finalPaidAmount,
      paymentStatus: finalPaymentStatus,
    };

    if (profileIds !== undefined) updateData.profiles = profileIds;
    if (paymentMethod !== undefined) updateData.paymentMethod = paymentMethod;

    const registration = await PatientRegistration.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true },
    )
      .populate({ path: "tests", populate: { path: "doctorPricing.doctorId", select: "doctorName doctorCode" } })
      .populate({
        path: "profiles",
        populate: { path: "tests", select: "testName category organ container" },
      });

    if (!registration) {
      return res
        .status(404)
        .json({ success: false, message: "Registration not found" });
    }

    // Trigger Auto-Deduction for Inventory
    const inventoryResult = await consumeInventoryForRegistration(
      registration._id,
      testIds,
      req.user.id,
    );

    if (!inventoryResult.success) {
      return res
        .status(400)
        .json({
          success: false,
          message:
            inventoryResult.error || "Failed to process inventory deduction.",
        });
    }

    res.status(200).json({
      success: true,
      message:
        "Tests associated successfully" +
        (inventoryResult.summary && inventoryResult.summary.length
          ? ". Inventory updated."
          : ""),
      data: registration,
      inventorySummary: inventoryResult.summary,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Update authorization status & test result values

// @desc    Update payment and due amount for a registration
// @route   PUT /api/admin/registrations/:id/payment
exports.updateRegistrationPayment = async (req, res) => {
  try {
    const {
      paidAmount,
      amountToPay,
      totalAmount,
      paymentMethod,
      paymentStatus,
      paymentNotes,
    } = req.body;

    const registration = await PatientRegistration.findById(req.params.id)
      .populate({ path: "tests", populate: { path: "doctorPricing.doctorId", select: "doctorName doctorCode" } })
      .populate({
        path: "profiles",
        populate: [
          { path: "tests", select: "testName category organ container patientPrice labPrice" },
          { path: "doctorPricing.doctorId", select: "doctorName doctorCode" },
        ],
      });
    if (!registration) {
      return res.status(404).json({ success: false, message: "Registration record not found" });
    }

    if (totalAmount !== undefined && !isNaN(parseFloat(totalAmount))) {
      registration.totalAmount = Math.max(0, parseFloat(totalAmount));
    }

    const billTotal = parseFloat(registration.totalAmount) || 0;
    const currentPaid = parseFloat(registration.paidAmount) || 0;

    let newPaid = currentPaid;
    if (amountToPay !== undefined && !isNaN(parseFloat(amountToPay))) {
      newPaid = currentPaid + parseFloat(amountToPay);
    } else if (paidAmount !== undefined && !isNaN(parseFloat(paidAmount))) {
      newPaid = parseFloat(paidAmount);
    }

    newPaid = Math.max(0, newPaid);
    const newDue = Math.max(0, billTotal - newPaid);

    let calculatedStatus = "PAID";
    if (newDue > 0 && newPaid > 0) {
      calculatedStatus = "PARTIAL";
    } else if (newDue > 0 && newPaid === 0) {
      calculatedStatus = "PENDING";
    }

    registration.paidAmount = newPaid;
    registration.paymentStatus = paymentStatus || calculatedStatus;
    if (paymentMethod) {
      registration.paymentMethod = paymentMethod;
    }

    if (paymentNotes && typeof paymentNotes === "string" && paymentNotes.trim() !== "") {
      const { dateStr: istDate, shortTimeStr: istTime } = getFormattedDateTime();
      const dateStr = `${istDate} ${istTime}`;
      const noteEntry = `[${dateStr}] Payment Updated: Paid ₹${newPaid.toFixed(2)}, Due ₹${newDue.toFixed(2)} (${paymentMethod || registration.paymentMethod || "Cash"}) - ${paymentNotes.trim()}`;
      registration.notes = registration.notes ? `${registration.notes}\n${noteEntry}` : noteEntry;
    }

    await registration.save();

    res.status(200).json({
      success: true,
      message: "Payment and due amount updated successfully",
      data: registration,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.updateRegistrationAuthorization = async (req, res) => {
  try {
    const {
      testResults,
      authorizationStatus,
      notes,
      authorizedBy,
      patientName,
      age,
      gender,
      mobileNumber,
      address,
      location,
      referredBy,
      sampleDrawnBy,
      sampleReceived,
      registrationDate,
      registrationTime,
      registrationNumber,
      tests,
      subtotal,
      discount,
      discountType,
      totalAmount,
      paidAmount,
      paymentStatus,
    } = req.body;

    const { dateStr, shortTimeStr: timeStr } = getFormattedDateTime();

    const updateData = {
      authorizationStatus: authorizationStatus || "AUTHORIZED",
      notes: notes || "",
      authorizedBy:
        authorizedBy || (req.user ? req.user.name : "Medical Officer"),
      authorizedAt: `${dateStr} ${timeStr}`,
    };

    if (patientName !== undefined) updateData.patientName = patientName;
    if (age !== undefined) updateData.age = age;
    if (gender !== undefined) updateData.gender = gender;
    if (mobileNumber !== undefined) updateData.mobileNumber = mobileNumber;
    if (address !== undefined) updateData.address = address;
    if (location !== undefined) updateData.location = location;
    if (referredBy !== undefined) updateData.referredBy = referredBy;
    if (sampleDrawnBy !== undefined) updateData.sampleDrawnBy = sampleDrawnBy;
    if (sampleReceived !== undefined) updateData.sampleReceived = sampleReceived;
    if (registrationDate !== undefined && String(registrationDate).trim() !== "") {
      updateData.registrationDate = resolveRegistrationDateTime(registrationDate, null).dateStr;
    }
    if (registrationTime !== undefined && String(registrationTime).trim() !== "") {
      updateData.registrationTime = resolveRegistrationDateTime(null, registrationTime).timeStr;
    }
    if (registrationNumber !== undefined && String(registrationNumber).trim() !== "") {
      updateData.registrationNumber = String(registrationNumber).trim();
    }

    if (Array.isArray(tests)) updateData.tests = tests;
    if (subtotal !== undefined) updateData.subtotal = Number(subtotal);
    if (discount !== undefined) updateData.discount = Number(discount);
    if (discountType !== undefined) updateData.discountType = discountType;
    if (totalAmount !== undefined) updateData.totalAmount = Number(totalAmount);
    if (paidAmount !== undefined) updateData.paidAmount = Number(paidAmount);
    if (paymentStatus !== undefined) updateData.paymentStatus = paymentStatus;

    if (Array.isArray(testResults)) {
      // Recalculate and enrich tests that have formulas on backend
      const processedResults = [];

      for (const item of testResults) {
        const testId = item.testId ? String(item.testId) : null;
        let finalItem = { ...item };

        if (testId && mongoose.Types.ObjectId.isValid(testId)) {
          const calcConfig = await SampleCalculation.findOne({ sampleId: testId }).lean();
          const inputConfig = await SampleInputConfig.findOne({ sampleId: testId }).lean();

          if (calcConfig && Array.isArray(calcConfig.formulas) && calcConfig.formulas.length > 0) {
            const inputKeys = inputConfig && Array.isArray(inputConfig.parameters) && inputConfig.parameters.length > 0
              ? inputConfig.parameters.map(p => p.key)
              : ["result"];

            const inputVals = item.inputValues || {};

            // Always recalculate on backend using pure formula engine
            const valCheck = validateFormulaChain(calcConfig.formulas, inputKeys);
            if (valCheck.isValid) {
              const evalRes = evaluateFormulaChain(calcConfig.formulas, inputVals, valCheck.executionOrder);

              const calculatedValues = {};
              const calculatedOutputs = [];

              for (const key of evalRes.executionOrder) {
                const out = evalRes.outputs[key];
                if (out) {
                  const existingCalc = Array.isArray(item.calculatedOutputs)
                    ? item.calculatedOutputs.find((co) => co.key === key)
                    : null;
                  const refRanges = (existingCalc && Array.isArray(existingCalc.referenceRanges) && existingCalc.referenceRanges.length > 0)
                    ? existingCalc.referenceRanges
                    : (Array.isArray(out.referenceRanges) && out.referenceRanges.length > 0 ? out.referenceRanges : undefined);
                  const refRange = (existingCalc && existingCalc.referenceRange !== undefined && existingCalc.referenceRange !== "")
                    ? existingCalc.referenceRange
                    : (out.referenceRange || (refRanges ? refRanges.join("\n") : "-"));

                  calculatedValues[key] = out.value;
                  calculatedOutputs.push({
                    key,
                    name: out.name,
                    value: out.value,
                    unit: out.unit || "",
                    referenceRange: refRange || "-",
                    referenceRanges: refRanges,
                    displayOrder: out.displayOrder ?? existingCalc?.displayOrder ?? null,
                    error: out.error || null,
                  });
                }
              }

              finalItem.calculatedValues = calculatedValues;
              finalItem.calculatedOutputs = calculatedOutputs;
              finalItem.inputConfigVersion = inputConfig?.inputCount || 1;
              finalItem.formulaConfigVersion = calcConfig?.formulas?.length || 1;
              const snapshotParams = (item.configSnapshot && Array.isArray(item.configSnapshot.parameters) && item.configSnapshot.parameters.length > 0)
                ? item.configSnapshot.parameters
                : (inputConfig?.parameters || []);
              finalItem.configSnapshot = {
                parameters: snapshotParams,
                formulas: calcConfig?.formulas || []
              };

              // If resultValue is not manually provided or empty, create a clean summary for reports
              if (!finalItem.resultValue || String(finalItem.resultValue).trim() === "") {
                const summaryParts = calculatedOutputs
                  .filter(co => co.value !== null && co.value !== undefined && !co.error)
                  .map(co => `${co.name}: ${co.value}${co.unit && co.unit !== '-' ? ' ' + co.unit : ''}`);
                if (summaryParts.length > 0) {
                  finalItem.resultValue = summaryParts.join(" | ");
                }
              }
            }
          } else if (inputConfig && Array.isArray(inputConfig.parameters) && inputConfig.parameters.length >= 1) {
            finalItem.inputConfigVersion = inputConfig.inputCount || inputConfig.parameters.length;
            const snapshotParams = (item.configSnapshot && Array.isArray(item.configSnapshot.parameters) && item.configSnapshot.parameters.length > 0)
              ? item.configSnapshot.parameters
              : (inputConfig.parameters || []);
            finalItem.configSnapshot = {
              parameters: snapshotParams,
              formulas: []
            };
            if (!finalItem.resultValue || String(finalItem.resultValue).trim() === "") {
              const inputParts = inputConfig.parameters
                .map(p => {
                  const val = item.inputValues?.[p.key];
                  if (val !== undefined && val !== null && String(val).trim() !== "") {
                    return `${p.name}: ${val}${p.unit && p.unit !== '-' ? ' ' + p.unit : ''}`;
                  }
                  return null;
                })
                .filter(Boolean);
              if (inputParts.length > 0) {
                finalItem.resultValue = inputParts.join(" | ");
              }
            }
          }
        }

        processedResults.push(finalItem);
      }

      updateData.testResults = processedResults;
    }

    const registration = await PatientRegistration.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true },
    ).populate({ path: "tests", populate: { path: "doctorPricing.doctorId", select: "doctorName doctorCode" } });

    if (!registration) {
      return res
        .status(404)
        .json({ success: false, message: "Registration not found" });
    }

    res.status(200).json({
      success: true,
      message: `Report ${authorizationStatus || "updated"} successfully`,
      data: registration,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Update patient demographic & referral details without altering authorization status
// @route   PUT /api/admin/registrations/:id/demographics
exports.updateRegistrationDemographics = async (req, res) => {
  try {
    const {
      patientName,
      age,
      gender,
      mobileNumber,
      address,
      location,
      referredBy,
      sampleDrawnBy,
      sampleReceived,
      registrationDate,
      registrationTime,
      registrationNumber,
    } = req.body;

    const updateData = {};
    if (patientName !== undefined) updateData.patientName = String(patientName).trim();
    if (age !== undefined) updateData.age = age;
    if (gender !== undefined) updateData.gender = gender;
    if (mobileNumber !== undefined) updateData.mobileNumber = String(mobileNumber).trim();
    if (address !== undefined) updateData.address = String(address).trim();
    if (location !== undefined && typeof location === "object") {
      updateData.location = {
        state: String(location.state || "").trim(),
        district: String(location.district || "").trim(),
        city: String(location.city || "").trim(),
      };
    }
    if (referredBy !== undefined) updateData.referredBy = String(referredBy).trim() || "Self";
    if (sampleDrawnBy !== undefined) updateData.sampleDrawnBy = String(sampleDrawnBy || "").trim();
    if (sampleReceived !== undefined && typeof sampleReceived === "object") {
      updateData.sampleReceived = sampleReceived;
    }
    if (registrationDate !== undefined && String(registrationDate).trim() !== "") {
      updateData.registrationDate = resolveRegistrationDateTime(registrationDate, null).dateStr;
    }
    if (registrationTime !== undefined && String(registrationTime).trim() !== "") {
      updateData.registrationTime = resolveRegistrationDateTime(null, registrationTime).timeStr;
    }
    if (registrationNumber !== undefined && String(registrationNumber).trim() !== "") {
      updateData.registrationNumber = String(registrationNumber).trim();
    }

    const registration = await PatientRegistration.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true },
    )
      .populate({
        path: "tests",
        populate: { path: "doctorPricing.doctorId", select: "doctorName doctorCode" },
      })
      .populate("testResults.testId")
      .populate({
        path: "profiles",
        populate: [
          { path: "tests", select: "testName category organ container patientPrice labPrice" },
          { path: "doctorPricing.doctorId", select: "doctorName doctorCode" },
        ],
      });

    if (!registration) {
      return res
        .status(404)
        .json({ success: false, message: "Registration not found" });
    }

    res.status(200).json({
      success: true,
      message: "Patient & referral details updated successfully",
      data: registration,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Dynamically calculate formula outputs for a test within a patient registration
// @route   POST /api/admin/registrations/:id/tests/:testId/calculate
// @access  Private (Staff: Admin, Examiner)
exports.calculateTestFormulas = async (req, res) => {
  try {
    const { id: registrationId, testId } = req.params;
    const { inputValues } = req.body;

    if (!mongoose.Types.ObjectId.isValid(registrationId) || !mongoose.Types.ObjectId.isValid(testId)) {
      return res.status(400).json({ success: false, message: "Invalid registration ID or test ID" });
    }

    const registration = await PatientRegistration.findById(registrationId).lean();
    if (!registration) {
      return res.status(404).json({ success: false, message: "Patient registration not found" });
    }

    // Verify test belongs to this registration OR is a valid sample in the lab system
    const belongsToTests = Array.isArray(registration.tests) && registration.tests.some(t => String(t._id || t) === String(testId));
    const belongsToResults = Array.isArray(registration.testResults) && registration.testResults.some(tr => String(tr.testId || tr._id) === String(testId));
    if (!belongsToTests && !belongsToResults) {
      const sampleExists = await Sample.exists({ _id: testId });
      if (!sampleExists) {
        return res.status(400).json({ success: false, message: "Selected test does not belong to this patient registration" });
      }
    }

    const inputConfig = await SampleInputConfig.findOne({ sampleId: testId }).lean();
    const calcConfig = await SampleCalculation.findOne({ sampleId: testId }).lean();

    if (!calcConfig || !Array.isArray(calcConfig.formulas) || calcConfig.formulas.length === 0) {
      return res.status(200).json({
        success: true,
        hasFormulas: false,
        calculatedValues: {},
        calculatedOutputs: [],
        executionOrder: [],
      });
    }

    const inputKeys = inputConfig && Array.isArray(inputConfig.parameters) && inputConfig.parameters.length > 0
      ? inputConfig.parameters.map(p => p.key)
      : ["result"];

    const valResult = validateFormulaChain(calcConfig.formulas, inputKeys);
    if (!valResult.isValid) {
      return res.status(400).json({
        success: false,
        message: `Formula configuration error: ${valResult.error}`
      });
    }

    const evalResult = evaluateFormulaChain(calcConfig.formulas, inputValues || {}, valResult.executionOrder);

    const calculatedValues = {};
    const calculatedOutputs = [];

    for (const key of evalResult.executionOrder) {
      const out = evalResult.outputs[key];
      if (out) {
        calculatedValues[key] = out.value;
        calculatedOutputs.push({
          key,
          name: out.name,
          value: out.value,
          unit: out.unit || "",
          referenceRange: out.referenceRange || "-",
          referenceRanges: Array.isArray(out.referenceRanges) ? out.referenceRanges : undefined,
          displayOrder: out.displayOrder ?? null,
          error: out.error || null,
        });
      }
    }

    return res.status(200).json({
      success: true,
      hasFormulas: true,
      calculatedValues,
      calculatedOutputs,
      executionOrder: evalResult.executionOrder,
    });
  } catch (err) {
    console.error("Error calculating test formulas:", err);
    return res.status(500).json({ success: false, message: err.message || "Failed to calculate formulas" });
  }
};

// @desc    Get all input configurations and formula configurations for all tests in a registration
// @route   GET /api/admin/registrations/:id/tests-config
// @access  Private (Staff: Admin, Examiner, Pathologist)
exports.getRegistrationTestsConfig = async (req, res) => {
  try {
    const { id: registrationId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(registrationId)) {
      return res.status(400).json({ success: false, message: "Invalid registration ID" });
    }

    const registration = await PatientRegistration.findById(registrationId).lean();
    if (!registration) {
      return res.status(404).json({ success: false, message: "Registration not found" });
    }

    // Collect all testIds
    const testIds = new Set();
    if (Array.isArray(registration.tests)) {
      registration.tests.forEach(t => {
        const tid = String(t._id || t);
        if (mongoose.Types.ObjectId.isValid(tid)) testIds.add(tid);
      });
    }
    if (Array.isArray(registration.testResults)) {
      registration.testResults.forEach(tr => {
        const tid = tr.testId ? String(tr.testId) : null;
        if (tid && mongoose.Types.ObjectId.isValid(tid)) testIds.add(tid);
      });
    }

    const testIdList = Array.from(testIds);

    const [inputConfigs, calcConfigs] = await Promise.all([
      SampleInputConfig.find({ sampleId: { $in: testIdList } }).lean(),
      SampleCalculation.find({ sampleId: { $in: testIdList } }).lean(),
    ]);

    const configsByTestId = {};
    for (const tid of testIdList) {
      const inConfig = inputConfigs.find(c => String(c.sampleId) === tid);
      const cConfig = calcConfigs.find(c => String(c.sampleId) === tid);

      configsByTestId[tid] = {
        inputConfig: inConfig || null,
        calculationConfig: cConfig || null,
        hasDynamicInputs: Boolean(inConfig && Array.isArray(inConfig.parameters) && inConfig.parameters.length > 1),
        hasFormulas: Boolean(cConfig && Array.isArray(cConfig.formulas) && cConfig.formulas.length > 0),
      };
    }

    return res.status(200).json({
      success: true,
      data: configsByTestId,
    });
  } catch (err) {
    console.error("Error fetching registration tests config:", err);
    return res.status(500).json({ success: false, message: err.message || "Failed to load test configurations" });
  }
};

// @desc    Download Pathology PDF Report (Authorized Only)
// @route   GET /api/admin/registrations/:id/pdf
exports.downloadReportPDF = async (req, res) => {
  const isTiming = process.env.PDF_TIMING === "true";
  const tTotalStart = isTiming ? performance.now() : 0;
  const timing = isTiming
    ? {
      reqId: crypto.randomBytes(4).toString("hex"),
      stages: {},
      currentStage: "dbQuery",
      browserStatus: null,
      duplexRan: false,
      htmlSizeKb: null,
      pdfSizeKb: null,
      pageCount: null,
      failedStage: null,
    }
    : null;

  try {
    const { generatePathologyPDF, logPdfTimingSummary } = require("../services/pdfGenerator");
    const tDbStart = isTiming ? performance.now() : 0;

    const registration = await PatientRegistration.findById(req.params.id)
      .populate("tests")
      .populate("testResults.testId");

    if (timing) {
      timing.stages.dbQuery = performance.now() - tDbStart;
    }

    if (!registration) {
      if (timing) {
        timing.failedStage = "dbQuery (not found)";
        logPdfTimingSummary(timing, tTotalStart);
      }
      return res
        .status(404)
        .json({
          success: false,
          message: "Patient registration record not found",
        });
    }

    // Attach latest SampleInputConfig (with subCategory) to testResults
    const testIds = (registration.testResults || [])
      .map(tr => tr.testId ? (tr.testId._id || tr.testId) : null)
      .filter(Boolean);

    if (testIds.length > 0) {
      const [inputConfigs, calcConfigs] = await Promise.all([
        SampleInputConfig.find({ sampleId: { $in: testIds } }).lean(),
        SampleCalculation.find({ sampleId: { $in: testIds } }).lean(),
      ]);
      const configMap = {};
      inputConfigs.forEach(c => { configMap[String(c.sampleId)] = c; });
      const calcMap = {};
      calcConfigs.forEach(c => { calcMap[String(c.sampleId)] = c; });

      (registration.testResults || []).forEach(tr => {
        const tid = tr.testId ? String(tr.testId._id || tr.testId) : null;
        if (tid && configMap[tid]) {
          tr._inputConfig = configMap[tid];
          if (!tr.configSnapshot || !tr.configSnapshot.parameters || tr.configSnapshot.parameters.length === 0) {
            tr.configSnapshot = {
              parameters: configMap[tid].parameters || [],
              formulas: []
            };
          } else if (Array.isArray(tr.configSnapshot.parameters) && Array.isArray(configMap[tid].parameters)) {
            tr.configSnapshot.parameters.forEach(p => {
              const matched = configMap[tid].parameters.find(cmp => cmp.key === p.key);
              if (matched) {
                if ((!p.referenceRanges || p.referenceRanges.length === 0) && matched.referenceRanges?.length > 0) {
                  p.referenceRanges = matched.referenceRanges;
                }
                if ((p.displayOrder === undefined || p.displayOrder === null) && matched.displayOrder != null) {
                  p.displayOrder = matched.displayOrder;
                }
              }
            });
          }
        }
        if (tid && calcMap[tid] && Array.isArray(tr.calculatedOutputs) && Array.isArray(calcMap[tid].formulas)) {
          tr.calculatedOutputs.forEach(co => {
            const matchedFormula = calcMap[tid].formulas.find(f => f.outputKey === co.key);
            if (matchedFormula) {
              if (!co.referenceRange || co.referenceRange === "-") {
                if (matchedFormula.referenceRange && matchedFormula.referenceRange !== "-") {
                  co.referenceRange = matchedFormula.referenceRange;
                }
              }
              if ((!co.referenceRanges || co.referenceRanges.length === 0 || (co.referenceRanges.length === 1 && co.referenceRanges[0] === "-")) && Array.isArray(matchedFormula.referenceRanges) && matchedFormula.referenceRanges.length > 0) {
                co.referenceRanges = matchedFormula.referenceRanges;
              }
              if ((co.displayOrder === undefined || co.displayOrder === null) && matchedFormula.displayOrder != null) {
                co.displayOrder = matchedFormula.displayOrder;
              }
            }
          });
        }
      });
    }

    // Enforce Authorization-Only gate
    if (registration.authorizationStatus !== "AUTHORIZED") {
      if (timing) {
        timing.failedStage = "authorizationCheck (not authorized)";
        logPdfTimingSummary(timing, tTotalStart);
      }
      return res.status(403).json({
        success: false,
        message:
          "Download blocked — Pathology report is awaiting formal pathologist sign-off.",
      });
    }

    // Check that at least one test has entered observation values
    const hasEnteredResults =
      registration.testResults &&
      registration.testResults.some((tr) => {
        const val = tr.resultValue;
        return val && String(val).trim() !== "" && String(val).trim() !== "—";
      });

    if (!hasEnteredResults) {
      if (timing) {
        timing.failedStage = "resultsCheck (no results)";
        logPdfTimingSummary(timing, tTotalStart);
      }
      return res.status(400).json({
        success: false,
        message:
          "Cannot print report: No test results have been entered for this patient yet.",
      });
    }

    // Check header/footer options
    const includeHeaderFooter = req.query.header !== 'false' && req.query.withHeader !== 'false';
    const isDownload = req.query.download === 'true';

    const autoPrint = req.query.autoprint === 'true' || req.query.print === 'true';
    const duplex = req.query.duplex === 'true';
    const appendBackLast = includeHeaderFooter && isDownload && !autoPrint;

    // Generate or serve cached PDF Buffer
    const [labSettings, referredDoctorDegree] = await Promise.all([
      Settings.findOne().select("containerAliases defaultReportHeading updatedAt").lean(),
      resolveReferredDoctorDegree(registration.referredBy),
    ]);
    const cacheKey = [
      "report",
      String(registration._id),
      registration.updatedAt ? new Date(registration.updatedAt).getTime() : "",
      includeHeaderFooter,
      isDownload,
      autoPrint,
      duplex,
      appendBackLast,
      labSettings?.updatedAt ? new Date(labSettings.updatedAt).getTime() : "",
      labSettings?.defaultReportHeading || "",
      referredDoctorDegree || "",
    ].join(":");

    let pdfBuffer = getCachedPdf(cacheKey);
    if (!pdfBuffer) {
      pdfBuffer = await generatePathologyPDF(registration, {
        includeHeaderFooter,
        autoPrint,
        duplex,
        appendBackLast,
        containerAliases: labSettings?.containerAliases || {},
        defaultReportHeading: labSettings?.defaultReportHeading?.trim() || "Blood Test",
        referredDoctorDegree,
        _timing: timing,
      });
      setCachedPdf(cacheKey, pdfBuffer);
    } else if (timing) {
      timing.pdfSizeKb = (pdfBuffer.length / 1024).toFixed(1);
    }

    const filename = buildPdfDownloadFilename("report", registration, includeHeaderFooter);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `${isDownload ? 'attachment' : 'inline'}; filename="${filename}"`,
    );
    res.setHeader("Content-Length", pdfBuffer.length);

    if (timing) {
      logPdfTimingSummary(timing, tTotalStart);
    }

    return res.send(pdfBuffer);
  } catch (err) {
    if (timing) {
      if (!timing.failedStage) {
        timing.failedStage = timing.currentStage || "unknown";
      }
      try {
        const { logPdfTimingSummary } = require("../services/pdfGenerator");
        logPdfTimingSummary(timing, tTotalStart);
      } catch (logErr) {
        // preserve original error
      }
    }
    console.error("PDF Generation Error:", err);
    return res
      .status(500)
      .json({
        success: false,
        message: "Error generating PDF report: " + err.message,
      });
  }
};

// @desc    Transfer/Outsource sample logistics to reference lab
// @route   PUT /api/admin/registrations/:id/transfer-sample
exports.transferRegistrationSample = async (req, res) => {
  try {
    const {
      modeOfTransfer,
      referenceLab,
      contactPersonName,
      contactNumber,
      vehicleNumber,
      courierAgency,
      docketNumber,
      remarks,
      transferredTestIds,
      transferredTestNames,
      testStatuses,
    } = req.body;

    const registration = await PatientRegistration.findByIdAndUpdate(
      req.params.id,
      {
        sampleTransfer: {
          modeOfTransfer: modeOfTransfer || "",
          referenceLab: referenceLab || "",
          contactPersonName: contactPersonName || "",
          contactNumber: contactNumber || "",
          vehicleNumber: vehicleNumber || "",
          courierAgency: courierAgency || "",
          docketNumber: docketNumber || "",
          remarks: remarks || "",
          transferredTestIds: transferredTestIds || [],
          transferredTestNames: transferredTestNames || [],
          testStatuses: testStatuses || [],
          transferredAt: new Date(),
        },
      },
      { new: true },
    ).populate({ path: "tests", populate: { path: "doctorPricing.doctorId", select: "doctorName doctorCode" } });

    if (!registration) {
      return res
        .status(404)
        .json({ success: false, message: "Registration not found" });
    }

    res.status(200).json({
      success: true,
      message: "Sample transfer details saved successfully",
      data: registration,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Download Thermal Outsource Transfer Label PDF (100mm x 150mm)
// @route   GET /api/admin/registrations/:id/transfer-label-pdf
exports.downloadTransferLabelPDF = async (req, res) => {
  try {
    const { generateTransferLabelPDF } = require("../services/pdfGenerator");
    const Hospital = require("../models/Hospital");

    const registration = await PatientRegistration.findById(req.params.id)
      .populate({ path: "tests", populate: { path: "doctorPricing.doctorId", select: "doctorName doctorCode" } })
      .populate({
        path: "profiles",
        populate: [
          { path: "tests", select: "testName category organ container patientPrice labPrice" },
          { path: "doctorPricing.doctorId", select: "doctorName doctorCode" },
        ],
      });

    if (!registration) {
      return res
        .status(404)
        .json({
          success: false,
          message: "Patient registration record not found",
        });
    }

    const transfer = registration.sampleTransfer || {};
    let hospitalDoc = null;
    if (transfer.referenceLab) {
      hospitalDoc = await Hospital.findOne({
        $or: [
          {
            hospitalName: new RegExp(`^${transfer.referenceLab.trim()}$`, "i"),
          },
          {
            "labs.labName": new RegExp(
              `^${transfer.referenceLab.trim()}$`,
              "i",
            ),
          },
        ],
      });
    }

    const pdfBuffer = await generateTransferLabelPDF(registration, hospitalDoc);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename=Transfer_Label_${registration.registrationNumber || registration._id}.pdf`,
    );
    res.setHeader("Content-Length", pdfBuffer.length);

    return res.send(pdfBuffer);
  } catch (err) {
    console.error("Transfer Label PDF Generation Error:", err);
    return res
      .status(500)
      .json({
        success: false,
        message: "Error generating transfer label PDF: " + err.message,
      });
  }
};

// @desc    Download Patient Receipt PDF
// @route   GET /api/admin/registrations/:id/receipt-pdf
exports.downloadReceiptPDF = async (req, res) => {
  const isTiming = process.env.PDF_TIMING === "true";
  const tTotalStart = isTiming ? performance.now() : 0;
  const timing = isTiming
    ? {
      reqId: crypto.randomBytes(4).toString("hex"),
      type: "receipt",
      stages: {},
      currentStage: "dbQuery",
      browserStatus: null,
      duplexRan: false,
      htmlSizeKb: null,
      pdfSizeKb: null,
      pageCount: null,
      failedStage: null,
    }
    : null;

  try {
    const { generateReceiptPDF, logPdfTimingSummary } = require("../services/pdfGenerator");
    const tDbStart = isTiming ? performance.now() : 0;

    const registration = await PatientRegistration.findById(req.params.id)
      .populate({ path: "tests", populate: { path: "doctorPricing.doctorId", select: "doctorName doctorCode" } })
      .populate({
        path: "profiles",
        populate: [
          { path: "tests", select: "testName category organ container patientPrice labPrice" },
          { path: "doctorPricing.doctorId", select: "doctorName doctorCode" },
        ],
      });

    if (timing) {
      timing.stages.dbQuery = performance.now() - tDbStart;
    }

    if (!registration) {
      if (timing) {
        timing.failedStage = "dbQuery (not found)";
        logPdfTimingSummary(timing, tTotalStart);
      }
      return res
        .status(404)
        .json({
          success: false,
          message: "Patient registration record not found",
        });
    }

    const includeHeaderFooter = req.query.header !== 'false' && req.query.withHeader !== 'false';
    const isDownload = req.query.download === 'true';

    const autoPrint = req.query.autoprint === 'true' || req.query.print === 'true';
    const duplex = req.query.duplex === 'true';
    const labSettings = await Settings.findOne().select("containerAliases updatedAt").lean();
    const cacheKey = [
      "receipt",
      String(registration._id),
      registration.updatedAt ? new Date(registration.updatedAt).getTime() : "",
      includeHeaderFooter,
      autoPrint,
      duplex,
      labSettings?.updatedAt ? new Date(labSettings.updatedAt).getTime() : "",
    ].join(":");

    let pdfBuffer = getCachedPdf(cacheKey);
    if (!pdfBuffer) {
      pdfBuffer = await generateReceiptPDF(registration, {
        includeHeaderFooter,
        autoPrint,
        duplex,
        containerAliases: labSettings?.containerAliases || {},
        _timing: timing,
      });
      setCachedPdf(cacheKey, pdfBuffer);
    } else if (timing) {
      timing.pdfSizeKb = (pdfBuffer.length / 1024).toFixed(1);
    }

    const filename = buildPdfDownloadFilename("receipt", registration, includeHeaderFooter);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `${isDownload ? 'attachment' : 'inline'}; filename="${filename}"`,
    );
    res.setHeader("Content-Length", pdfBuffer.length);

    if (timing) {
      logPdfTimingSummary(timing, tTotalStart);
    }

    return res.send(pdfBuffer);
  } catch (err) {
    if (timing) {
      if (!timing.failedStage) {
        timing.failedStage = timing.currentStage || "unknown";
      }
      try {
        const { logPdfTimingSummary } = require("../services/pdfGenerator");
        logPdfTimingSummary(timing, tTotalStart);
      } catch (logErr) {
        // preserve original error
      }
    }
    console.error("Receipt PDF Generation Error:", err);
    return res
      .status(500)
      .json({
        success: false,
        message: "Error generating receipt PDF: " + err.message,
      });
  }
};

// @desc    Instant HTML preview/print of Pathology Report (no Puppeteer — for in-page print)
// @route   GET /api/admin/registrations/:id/report-html
exports.downloadReportHTML = async (req, res) => {
  try {
    const { buildPathologyReportHTML } = require("../services/pdfGenerator");

    const registration = await PatientRegistration.findById(req.params.id)
      .populate({ path: "tests", populate: { path: "doctorPricing.doctorId", select: "doctorName doctorCode" } })
      .populate("testResults.testId")
      .populate({
        path: "profiles",
        populate: [
          { path: "tests", select: "testName category organ container patientPrice labPrice" },
          { path: "doctorPricing.doctorId", select: "doctorName doctorCode" },
        ],
      });

    if (!registration) {
      return res
        .status(404)
        .send("<h3>Registration not found</h3>");
    }

    // Attach latest SampleInputConfig (with subCategory) to testResults
    const testIds = (registration.testResults || [])
      .map(tr => tr.testId ? (tr.testId._id || tr.testId) : null)
      .filter(Boolean);

    if (testIds.length > 0) {
      const [inputConfigs, calcConfigs] = await Promise.all([
        SampleInputConfig.find({ sampleId: { $in: testIds } }).lean(),
        SampleCalculation.find({ sampleId: { $in: testIds } }).lean(),
      ]);
      const configMap = {};
      inputConfigs.forEach(c => { configMap[String(c.sampleId)] = c; });
      const calcMap = {};
      calcConfigs.forEach(c => { calcMap[String(c.sampleId)] = c; });

      (registration.testResults || []).forEach(tr => {
        const tid = tr.testId ? String(tr.testId._id || tr.testId) : null;
        if (tid && configMap[tid]) {
          tr._inputConfig = configMap[tid];
          if (!tr.configSnapshot || !tr.configSnapshot.parameters || tr.configSnapshot.parameters.length === 0) {
            tr.configSnapshot = {
              parameters: configMap[tid].parameters || [],
              formulas: []
            };
          } else if (Array.isArray(tr.configSnapshot.parameters) && Array.isArray(configMap[tid].parameters)) {
            tr.configSnapshot.parameters.forEach(p => {
              const matched = configMap[tid].parameters.find(cmp => cmp.key === p.key);
              if (matched) {
                if ((!p.referenceRanges || p.referenceRanges.length === 0) && matched.referenceRanges?.length > 0) {
                  p.referenceRanges = matched.referenceRanges;
                }
                if ((p.displayOrder === undefined || p.displayOrder === null) && matched.displayOrder != null) {
                  p.displayOrder = matched.displayOrder;
                }
              }
            });
          }
        }
        if (tid && calcMap[tid] && Array.isArray(tr.calculatedOutputs) && Array.isArray(calcMap[tid].formulas)) {
          tr.calculatedOutputs.forEach(co => {
            const matchedFormula = calcMap[tid].formulas.find(f => f.outputKey === co.key);
            if (matchedFormula) {
              if (!co.referenceRange || co.referenceRange === "-") {
                if (matchedFormula.referenceRange && matchedFormula.referenceRange !== "-") {
                  co.referenceRange = matchedFormula.referenceRange;
                }
              }
              if ((!co.referenceRanges || co.referenceRanges.length === 0 || (co.referenceRanges.length === 1 && co.referenceRanges[0] === "-")) && Array.isArray(matchedFormula.referenceRanges) && matchedFormula.referenceRanges.length > 0) {
                co.referenceRanges = matchedFormula.referenceRanges;
              }
              if ((co.displayOrder === undefined || co.displayOrder === null) && matchedFormula.displayOrder != null) {
                co.displayOrder = matchedFormula.displayOrder;
              }
            }
          });
        }
      });
    }

    const includeHeaderFooter = req.query.header !== 'false' && req.query.withHeader !== 'false';
    const [labSettings, referredDoctorDegree] = await Promise.all([
      Settings.findOne().select("containerAliases defaultReportHeading").lean(),
      resolveReferredDoctorDegree(registration.referredBy),
    ]);
    const html = buildPathologyReportHTML(registration, {
      includeHeaderFooter,
      containerAliases: labSettings?.containerAliases || {},
      defaultReportHeading: labSettings?.defaultReportHeading?.trim() || "Blood Test",
      referredDoctorDegree,
    });

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    return res.send(html);
  } catch (err) {
    console.error("Report HTML Error:", err);
    return res.status(500).send("<h3>Error generating report preview: " + err.message + "</h3>");
  }
};

// @desc    Instant HTML preview of Patient Receipt (no Puppeteer — for modal iframe)
// @route   GET /api/admin/registrations/:id/receipt-html
exports.downloadReceiptHTML = async (req, res) => {
  try {
    const { buildReceiptHTML } = require("../services/pdfGenerator");

    const registration = await PatientRegistration.findById(req.params.id)
      .populate({ path: "tests", populate: { path: "doctorPricing.doctorId", select: "doctorName doctorCode" } })
      .populate({
        path: "profiles",
        populate: [
          { path: "tests", select: "testName category organ container patientPrice labPrice" },
          { path: "doctorPricing.doctorId", select: "doctorName doctorCode" },
        ],
      });

    if (!registration) {
      return res
        .status(404)
        .send("<h3>Registration not found</h3>");
    }

    const autoPrint = req.query.autoprint === 'true';
    const includeHeaderFooter = req.query.header !== 'false' && req.query.withHeader !== 'false';
    const labSettings = await Settings.findOne().select("containerAliases").lean();
    const html = buildReceiptHTML(registration, autoPrint, {
      includeHeaderFooter,
      containerAliases: labSettings?.containerAliases || {},
    });

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    return res.send(html);
  } catch (err) {
    console.error("Receipt HTML Error:", err);
    return res.status(500).send("<h3>Error generating receipt preview: " + err.message + "</h3>");
  }
};

// @desc    Standalone 50x15mm Bottle/Vial Label HTML (for Seznik thermal printer)
// @route   GET /api/admin/registrations/:id/bottle-label-html
exports.downloadBottleLabelHTML = async (req, res) => {
  try {
    const { buildBottleLabelHTML } = require("../services/pdfGenerator");

    const registration = await PatientRegistration.findById(req.params.id)
      .populate({ path: "tests", populate: { path: "doctorPricing.doctorId", select: "doctorName doctorCode" } })
      .populate({
        path: "profiles",
        populate: [
          { path: "tests", select: "testName category organ container patientPrice labPrice" },
          { path: "doctorPricing.doctorId", select: "doctorName doctorCode" },
        ],
      });

    if (!registration) {
      return res
        .status(404)
        .send("<h3>Registration not found</h3>");
    }

    const autoPrint = req.query.autoprint === 'true';
    const html = buildBottleLabelHTML(registration, autoPrint, 0);

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    return res.send(html);
  } catch (err) {
    console.error("Bottle Label HTML Error:", err);
    return res.status(500).send("<h3>Error generating label: " + err.message + "</h3>");
  }
};


// @desc    Delete a single patient registration
// @route   DELETE /api/admin/registrations/:id
exports.deleteRegistration = async (req, res) => {
  try {
    const { id } = req.params;
    const registration = await PatientRegistration.findByIdAndDelete(id);

    if (!registration) {
      return res.status(404).json({ success: false, message: "Registration not found" });
    }

    res.status(200).json({
      success: true,
      message: `Registration ${registration.registrationNumber || id} deleted successfully`,
    });
  } catch (err) {
    console.error("Delete Registration Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Transfer a single test from Examiner Desk to an outsourced lab (with optional Cloudinary PDF)
// @route   PUT /api/admin/registrations/:id/transfer-test
exports.transferSingleTest = async (req, res) => {
  try {
    const { id } = req.params;
    const { testId, testName, testIndex, labName, labBranch, amount } = req.body;

    if (!labName || !String(labName).trim()) {
      return res.status(400).json({
        success: false,
        message: "Lab Name is required",
      });
    }

    const parsedAmount = amount !== undefined && amount !== "" ? Number(amount) : 0;
    if (Number.isNaN(parsedAmount) || parsedAmount < 0) {
      return res.status(400).json({
        success: false,
        message: "Amount must be a valid non-negative number",
      });
    }

    const registration = await PatientRegistration.findById(id).populate("tests");
    if (!registration) {
      return res.status(404).json({
        success: false,
        message: "Registration not found",
      });
    }

    // Ensure testResults is populated if it was empty while tests array has items
    if ((!registration.testResults || registration.testResults.length === 0) && Array.isArray(registration.tests) && registration.tests.length > 0) {
      registration.testResults = registration.tests.map((s) => ({
        testId: s._id,
        testName: s.testName || s.name || "Test",
        resultValue: "",
        unit: s.units && s.units !== "-" ? s.units : s.unit && s.unit !== "-" ? s.unit : "",
        referenceRange: s.referenceRange || "-",
        organ: s.organ || "-",
        category: s.category || "-",
        method: s.method || "-",
        flag: "Normal",
      }));
    }

    // Locate the target test entry
    let targetIdx = -1;
    const idxNum = testIndex !== undefined && testIndex !== "" ? Number(testIndex) : -1;
    if (!Number.isNaN(idxNum) && idxNum >= 0 && idxNum < registration.testResults.length) {
      targetIdx = idxNum;
    } else if (testId) {
      targetIdx = registration.testResults.findIndex(
        (tr) => tr.testId && String(tr.testId) === String(testId)
      );
    }
    if (targetIdx === -1 && testName) {
      const normName = String(testName).trim().toLowerCase();
      targetIdx = registration.testResults.findIndex(
        (tr) => String(tr.testName || "").trim().toLowerCase() === normName
      );
    }

    if (targetIdx === -1) {
      return res.status(404).json({
        success: false,
        message: "Target test not found on this registration",
      });
    }

    const existingTransfer = registration.testResults[targetIdx].transfer || {};
    let pdfUrl = existingTransfer.pdfUrl || "";
    let pdfPublicId = existingTransfer.pdfPublicId || "";
    let pdfFileName = existingTransfer.pdfFileName || "";

    if (req.file) {
      if (
        req.file.mimetype !== "application/pdf" &&
        !String(req.file.originalname || "").toLowerCase().endsWith(".pdf")
      ) {
        return res.status(400).json({
          success: false,
          message: "Only PDF files are allowed",
        });
      }
      const { uploadPdfToCloudinary, deleteFromCloudinary } = require("../services/cloudinaryUpload");
      const uploaded = await uploadPdfToCloudinary(
        req.file.buffer,
        req.file.originalname
      );
      if (pdfPublicId && pdfPublicId !== uploaded.publicId) {
        deleteFromCloudinary(pdfPublicId).catch(() => {});
      }
      pdfUrl = uploaded.url;
      pdfPublicId = uploaded.publicId;
      pdfFileName = uploaded.originalFilename;
    }

    registration.testResults[targetIdx].transfer = {
      isTransferred: true,
      labName: String(labName).trim(),
      labBranch: String(labBranch || "").trim(),
      amount: parsedAmount,
      pdfUrl,
      pdfPublicId,
      pdfFileName,
      transferredAt: new Date(),
      transferredBy: req.user ? req.user.name || req.user.email || "Examiner" : "Examiner",
    };

    registration.markModified("testResults");
    await registration.save();

    const populated = await PatientRegistration.findById(registration._id)
      .populate({
        path: "tests",
        populate: { path: "doctorPricing.doctorId", select: "doctorName doctorCode" },
      })
      .populate("profiles");

    res.status(200).json({
      success: true,
      message: "Test transferred successfully",
      data: populated,
    });
  } catch (err) {
    console.error("Transfer Single Test Error:", err);
    res.status(500).json({
      success: false,
      message: err.message || "Failed to transfer test",
    });
  }
};

// @desc    Download uploaded Cloudinary PDF for a transferred test using a signed URL
// @route   GET /api/admin/registrations/:id/transfer-pdf
exports.downloadTransferredTestPdf = async (req, res) => {
  try {
    const { id } = req.params;
    const { testIndex, testId, testName } = req.query;

    const registration = await PatientRegistration.findById(id).lean();
    if (!registration) {
      return res.status(404).json({ success: false, message: "Registration not found" });
    }

    const results = Array.isArray(registration.testResults) ? registration.testResults : [];
    let target = null;

    if (testIndex !== undefined && testIndex !== "") {
      const idx = Number(testIndex);
      if (!Number.isNaN(idx) && idx >= 0 && idx < results.length) {
        target = results[idx];
      }
    }
    if (!target && testId) {
      target = results.find((tr) => tr.testId && String(tr.testId) === String(testId));
    }
    if (!target && testName) {
      const norm = String(testName).trim().toLowerCase();
      target = results.find((tr) => String(tr.testName || "").trim().toLowerCase() === norm);
    }
    if (!target) {
      target = results.find((tr) => tr.transfer && tr.transfer.isTransferred && tr.transfer.pdfUrl);
    }

    if (!target || !target.transfer || (!target.transfer.pdfPublicId && !target.transfer.pdfUrl)) {
      return res.status(404).json({
        success: false,
        message: "No transferred PDF found for this test",
      });
    }

    const { getSignedPdfDownloadUrl } = require("../services/cloudinaryUpload");
    let downloadUrl = target.transfer.pdfUrl;

    if (target.transfer.pdfPublicId) {
      downloadUrl = getSignedPdfDownloadUrl(target.transfer.pdfPublicId);
    } else if (downloadUrl && downloadUrl.includes("/raw/upload/")) {
      // Fallback: extract publicId from legacy Cloudinary URL if pdfPublicId wasn't stored
      const afterUpload = downloadUrl.split("/raw/upload/")[1] || "";
      const publicIdFromUrl = afterUpload.replace(/^v\d+\//, "");
      if (publicIdFromUrl) {
        downloadUrl = getSignedPdfDownloadUrl(decodeURIComponent(publicIdFromUrl));
      }
    }

    const upstream = await fetch(downloadUrl);
    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => "");
      return res.status(upstream.status).json({
        success: false,
        message: `Failed to fetch PDF from Cloudinary (${upstream.status}): ${errText || upstream.statusText}`,
      });
    }

    const arrayBuffer = await upstream.arrayBuffer();
    const safeFileName = String(
      target.transfer.pdfFileName || `${target.testName || "transferred-test"}.pdf`
    ).replace(/["\r\n]/g, "");

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${safeFileName}"`);
    res.send(Buffer.from(arrayBuffer));
  } catch (err) {
    console.error("Download Transferred Test PDF Error:", err);
    res.status(500).json({
      success: false,
      message: err.message || "Failed to download transferred PDF",
    });
  }
};

// @desc    Delete ALL patient registrations
// @route   DELETE /api/admin/registrations
exports.deleteAllRegistrations = async (req, res) => {
  try {
    const result = await PatientRegistration.deleteMany({});

    // Also reset registration counters so sequence starts fresh
    await Counter.deleteMany({
      $or: [
        { _id: { $regex: /^registrationCode-/ } },
        { _id: TOTAL_COUNTER_ID },
      ],
    });

    res.status(200).json({
      success: true,
      message: `Successfully deleted all ${result.deletedCount} patient registrations`,
      deletedCount: result.deletedCount,
    });
  } catch (err) {
    console.error("Delete All Registrations Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
};
