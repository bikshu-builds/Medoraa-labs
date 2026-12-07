const ExcelJS = require("exceljs");
const Profile = require("../models/Profile");
const Doctor = require("../models/Doctor");
const Sample = require("../models/Sample");

// Helper to clean price and string values
const cleanValue = (val) => {
  if (val === undefined || val === null) return "-";
  const str = String(val).trim();
  return str === "" ? "-" : str;
};

// @desc    Get all profiles
// @route   GET /api/admin/profiles
exports.getProfiles = async (req, res) => {
  try {
    const { search, isActive } = req.query;
    let query = {};

    if (isActive !== undefined && isActive !== "ALL") {
      query.isActive = isActive === "true";
    }

    if (search && search.trim() !== "") {
      const regex = new RegExp(search.trim(), "i");
      query.$or = [{ profileName: regex }, { code: regex }, { description: regex }];
    }

    const profiles = await Profile.find(query)
      .populate({
        path: "tests",
        select: "slno testName organ category container labPrice patientPrice method units referenceRange sampleUsedForTest reportTime",
      })
      .populate({
        path: "doctorPricing.doctorId",
        select: "doctorName doctorCode affiliationType hospitalId",
      })
      .populate("createdBy", "name email")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: profiles.length,
      data: profiles,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Get single profile by ID
// @route   GET /api/admin/profiles/:id
exports.getProfileById = async (req, res) => {
  try {
    const profile = await Profile.findById(req.params.id)
      .populate({
        path: "tests",
        select: "slno testName organ category container labPrice patientPrice method units referenceRange sampleUsedForTest reportTime",
      })
      .populate({
        path: "doctorPricing.doctorId",
        select: "doctorName doctorCode affiliationType hospitalId",
      })
      .populate("createdBy", "name email");

    if (!profile) {
      return res.status(404).json({ success: false, message: "Profile not found" });
    }

    res.status(200).json({ success: true, data: profile });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Create a new profile
// @route   POST /api/admin/profiles
exports.createProfile = async (req, res) => {
  try {
    const {
      profileName,
      code,
      description,
      tests,
      labPrice,
      patientPrice,
      doctorPricing,
      isActive,
    } = req.body;

    if (!profileName || String(profileName).trim() === "") {
      return res.status(400).json({ success: false, message: "Profile Name is required" });
    }

    // Format tests array
    const testIds = Array.isArray(tests) ? tests.map((t) => (typeof t === "object" ? t._id : t)).filter(Boolean) : [];

    // Format doctorPricing array
    const formattedDoctorPricing = Array.isArray(doctorPricing)
      ? doctorPricing
          .filter((dp) => dp && dp.doctorId)
          .map((dp) => ({
            doctorId: typeof dp.doctorId === "object" ? dp.doctorId._id : dp.doctorId,
            labPrice: cleanValue(dp.labPrice),
            patientPrice: cleanValue(dp.patientPrice),
          }))
      : [];

    const newProfile = await Profile.create({
      profileName: String(profileName).trim(),
      code: code ? String(code).trim() : "",
      description: description ? String(description).trim() : "",
      tests: testIds,
      labPrice: cleanValue(labPrice),
      patientPrice: cleanValue(patientPrice),
      doctorPricing: formattedDoctorPricing,
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      createdBy: req.user.id,
    });

    const populated = await Profile.findById(newProfile._id)
      .populate({
        path: "tests",
        select: "slno testName organ category container labPrice patientPrice method units referenceRange",
      })
      .populate({
        path: "doctorPricing.doctorId",
        select: "doctorName doctorCode affiliationType hospitalId",
      });

    res.status(201).json({
      success: true,
      data: populated,
      message: "Profile created successfully",
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Update a profile
// @route   PUT /api/admin/profiles/:id
exports.updateProfile = async (req, res) => {
  try {
    const {
      profileName,
      code,
      description,
      tests,
      labPrice,
      patientPrice,
      doctorPricing,
      isActive,
    } = req.body;

    if (profileName !== undefined && String(profileName).trim() === "") {
      return res.status(400).json({ success: false, message: "Profile Name cannot be empty" });
    }

    const updateData = {};
    if (profileName !== undefined) updateData.profileName = String(profileName).trim();
    if (code !== undefined) updateData.code = String(code).trim();
    if (description !== undefined) updateData.description = String(description).trim();
    if (labPrice !== undefined) updateData.labPrice = cleanValue(labPrice);
    if (patientPrice !== undefined) updateData.patientPrice = cleanValue(patientPrice);
    if (isActive !== undefined) updateData.isActive = Boolean(isActive);

    if (tests !== undefined && Array.isArray(tests)) {
      updateData.tests = tests.map((t) => (typeof t === "object" ? t._id : t)).filter(Boolean);
    }

    if (doctorPricing !== undefined && Array.isArray(doctorPricing)) {
      updateData.doctorPricing = doctorPricing
        .filter((dp) => dp && dp.doctorId)
        .map((dp) => ({
          doctorId: typeof dp.doctorId === "object" ? dp.doctorId._id : dp.doctorId,
          labPrice: cleanValue(dp.labPrice),
          patientPrice: cleanValue(dp.patientPrice),
        }));
    }

    const profile = await Profile.findByIdAndUpdate(req.params.id, updateData, {
      new: true,
      runValidators: true,
    })
      .populate({
        path: "tests",
        select: "slno testName organ category container labPrice patientPrice method units referenceRange",
      })
      .populate({
        path: "doctorPricing.doctorId",
        select: "doctorName doctorCode affiliationType hospitalId",
      });

    if (!profile) {
      return res.status(404).json({ success: false, message: "Profile not found" });
    }

    res.status(200).json({
      success: true,
      data: profile,
      message: "Profile updated successfully",
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Update doctor pricing for a profile
// @route   PUT /api/admin/profiles/:id/doctor-pricing
exports.updateProfileDoctorPricing = async (req, res) => {
  try {
    const { doctorId, labPrice, patientPrice } = req.body;
    if (!doctorId) {
      return res.status(400).json({ success: false, message: "Doctor ID is required" });
    }

    const profile = await Profile.findById(req.params.id);
    if (!profile) {
      return res.status(404).json({ success: false, message: "Profile not found" });
    }

    if (!Array.isArray(profile.doctorPricing)) {
      profile.doctorPricing = [];
    }

    const existingIdx = profile.doctorPricing.findIndex(
      (dp) => String(typeof dp.doctorId === "object" ? dp.doctorId._id : dp.doctorId) === String(doctorId)
    );

    const cleanLab = cleanValue(labPrice);
    const cleanPatient = cleanValue(patientPrice);

    if (existingIdx > -1) {
      profile.doctorPricing[existingIdx].labPrice = cleanLab;
      profile.doctorPricing[existingIdx].patientPrice = cleanPatient;
    } else {
      profile.doctorPricing.push({
        doctorId,
        labPrice: cleanLab,
        patientPrice: cleanPatient,
      });
    }

    await profile.save();

    const populated = await Profile.findById(profile._id)
      .populate({
        path: "tests",
        select: "slno testName organ category container labPrice patientPrice method units referenceRange",
      })
      .populate({
        path: "doctorPricing.doctorId",
        select: "doctorName doctorCode affiliationType hospitalId",
      });

    res.status(200).json({
      success: true,
      data: populated,
      message: "Profile doctor pricing updated successfully",
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Delete a profile
// @route   DELETE /api/admin/profiles/:id
exports.deleteProfile = async (req, res) => {
  try {
    const profile = await Profile.findById(req.params.id);
    if (!profile) {
      return res.status(404).json({ success: false, message: "Profile not found" });
    }

    await Profile.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
      message: "Profile deleted successfully",
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const parseExcelCellValue = (rawVal, fallback = "") => {
  if (rawVal === null || rawVal === undefined) return fallback;
  const str = String(rawVal).trim();
  if (!str || str === "-") return fallback;
  const cleanedNum = Number(str.replace(/,/g, ""));
  if (!Number.isNaN(cleanedNum) && Number.isFinite(cleanedNum) && /^[+-]?[\d,.]+$/.test(str)) {
    return cleanedNum;
  }
  return str;
};

const sanitizeExcelName = (name, fallback, maxLen = 60) => {
  const cleaned = String(name || "")
    .replace(/[\\/?*\[\]:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || fallback).slice(0, maxLen).trim() || fallback;
};

// @desc    Export individual profile with standard prices, included tests, and dynamic active doctor columns
// @route   GET /api/admin/profiles/:id/doctor-pricing/export
exports.exportProfileDoctorPricingExcel = async (req, res) => {
  try {
    const [profile, doctors] = await Promise.all([
      Profile.findById(req.params.id)
        .populate({
          path: "tests",
          select: "slno testName organ category labPrice patientPrice",
        })
        .lean(),
      Doctor.find({ isActive: { $ne: false } }).lean(),
    ]);

    if (!profile) {
      return res.status(404).json({ success: false, message: "Profile not found" });
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Medoraa Labs";
    workbook.created = new Date();

    const sheetTitle = sanitizeExcelName(profile.profileName, "Profile Pricing", 31);
    const sheet = workbook.addWorksheet(sheetTitle, {
      views: [{ state: "frozen", xSplit: 2, ySplit: 2 }],
    });

    const baseHeaders = ["Profile Name", "Included Tests", "Lab Price", "Patient Price"];
    const totalCols = baseHeaders.length + doctors.length * 2;

    const row1 = sheet.getRow(1);
    const row2 = sheet.getRow(2);
    row1.height = 28;
    row2.height = 22;

    baseHeaders.forEach((label, idx) => {
      const col = idx + 1;
      const c1 = row1.getCell(col);
      const c2 = row2.getCell(col);
      c1.value = label;
      c2.value = label;
      sheet.mergeCells(1, col, 2, col);
      [c1, c2].forEach((cell) => {
        cell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
        cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        cell.border = {
          top: { style: "thin", color: { argb: "FFCBD5E1" } },
          left: { style: "thin", color: { argb: "FFCBD5E1" } },
          bottom: { style: "medium", color: { argb: "FF94A3B8" } },
          right: { style: "thin", color: { argb: "FFCBD5E1" } },
        };
      });
    });

    const palette = [
      { main: "FF1D4ED8", sub: "FFDBEAFE", subText: "FF1E3A8A" },
      { main: "FF0F766E", sub: "FFCCFBF1", subText: "FF134E4A" },
    ];

    doctors.forEach((doc, idx) => {
      const startCol = baseHeaders.length + 1 + idx * 2;
      const endCol = startCol + 1;
      const style = palette[idx % palette.length];
      const docHeaderLabel = doc.doctorCode
        ? `${doc.doctorName} (${doc.doctorCode})`
        : doc.doctorName;

      const topLeftCell = row1.getCell(startCol);
      const topRightCell = row1.getCell(endCol);
      topLeftCell.value = docHeaderLabel;
      sheet.mergeCells(1, startCol, 1, endCol);

      [topLeftCell, topRightCell].forEach((cell) => {
        cell.font = { bold: true, size: 10.5, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: style.main } };
        cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        cell.border = {
          top: { style: "thin", color: { argb: "FFCBD5E1" } },
          left: { style: "thin", color: { argb: "FFCBD5E1" } },
          bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
          right: { style: "thin", color: { argb: "FFCBD5E1" } },
        };
      });

      const labSubCell = row2.getCell(startCol);
      const patSubCell = row2.getCell(endCol);
      labSubCell.value = "Lab Price";
      patSubCell.value = "Patient Price";

      [labSubCell, patSubCell].forEach((cell) => {
        cell.font = { bold: true, size: 10, color: { argb: style.subText } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: style.sub } };
        cell.alignment = { vertical: "middle", horizontal: "center" };
        cell.border = {
          top: { style: "thin", color: { argb: "FFCBD5E1" } },
          left: { style: "thin", color: { argb: "FFCBD5E1" } },
          bottom: { style: "medium", color: { argb: "FF94A3B8" } },
          right: { style: "thin", color: { argb: "FFCBD5E1" } },
        };
      });
    });

    const includedTests = Array.isArray(profile.tests) ? profile.tests.filter(Boolean) : [];
    const testsSummaryText =
      includedTests.length > 0
        ? `${includedTests.length} ${includedTests.length === 1 ? "Test" : "Tests"}:\n` +
          includedTests.map((t, i) => `${i + 1}. ${t.testName || "-"}`).join("\n")
        : "0 Tests";

    const dataRow = sheet.getRow(3);
    dataRow.height = Math.max(28, 16 * (includedTests.length + 1));

    dataRow.getCell(1).value = profile.profileName || "";
    dataRow.getCell(2).value = testsSummaryText;
    dataRow.getCell(3).value = parseExcelCellValue(profile.labPrice, "-");
    dataRow.getCell(4).value = parseExcelCellValue(profile.patientPrice, "-");

    const pricingByDocId = new Map();
    if (Array.isArray(profile.doctorPricing)) {
      profile.doctorPricing.forEach((dp) => {
        if (dp && dp.doctorId) {
          const docId = typeof dp.doctorId === "object" ? dp.doctorId._id : dp.doctorId;
          if (docId) pricingByDocId.set(String(docId), dp);
        }
      });
    }

    doctors.forEach((doc, dIdx) => {
      const startCol = baseHeaders.length + 1 + dIdx * 2;
      const dp = pricingByDocId.get(String(doc._id));
      dataRow.getCell(startCol).value = dp ? parseExcelCellValue(dp.labPrice, "") : "";
      dataRow.getCell(startCol + 1).value = dp ? parseExcelCellValue(dp.patientPrice, "") : "";
    });

    for (let col = 1; col <= totalCols; col++) {
      const cell = dataRow.getCell(col);
      cell.alignment = {
        vertical: col === 2 ? "top" : "middle",
        horizontal: col <= 2 ? "left" : "center",
        wrapText: col === 1 || col === 2,
      };
      cell.font = {
        size: 10,
        bold: col === 1,
        color: { argb: col <= 4 ? "FF0F172A" : "FF1E293B" },
      };
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
    }

    sheet.getColumn(1).width = Math.max(24, Math.min(44, (profile.profileName || "").length + 6));
    const maxTestLineLen = includedTests.reduce(
      (max, t, i) => Math.max(max, `${i + 1}. ${t.testName || ""}`.length),
      22
    );
    sheet.getColumn(2).width = Math.min(54, maxTestLineLen + 4);
    sheet.getColumn(3).width = 14;
    sheet.getColumn(4).width = 15;

    doctors.forEach((doc, idx) => {
      const startCol = baseHeaders.length + 1 + idx * 2;
      const docLabel = doc.doctorCode ? `${doc.doctorName} (${doc.doctorCode})` : doc.doctorName;
      const eachColWidth = Math.max(13, Math.ceil((docLabel.length + 4) / 2));
      sheet.getColumn(startCol).width = eachColWidth;
      sheet.getColumn(startCol + 1).width = eachColWidth;
    });

    const fileBaseName = sanitizeExcelName(profile.profileName, "profile", 50).replace(/\s+/g, "_");
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${fileBaseName}_doctor_pricing.xlsx"`
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error("Error exporting profile doctor pricing Excel:", err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Bulk update standard & doctor pricing for an individual profile from uploaded Excel
// @route   PUT /api/admin/profiles/:id/doctor-pricing/bulk
exports.bulkUpdateProfileDoctorPricing = async (req, res) => {
  try {
    const { labPrice, patientPrice, rates } = req.body;
    const profile = await Profile.findById(req.params.id);
    if (!profile) {
      return res.status(404).json({ success: false, message: "Profile not found" });
    }

    if (!Array.isArray(profile.doctorPricing)) {
      profile.doctorPricing = [];
    }

    let updatedCount = 0;

    if (labPrice !== undefined && cleanValue(labPrice) !== (profile.labPrice || "-")) {
      profile.labPrice = cleanValue(labPrice);
      updatedCount += 1;
    }

    if (patientPrice !== undefined && cleanValue(patientPrice) !== (profile.patientPrice || "-")) {
      profile.patientPrice = cleanValue(patientPrice);
      updatedCount += 1;
    }

    if (Array.isArray(rates)) {
      for (const rate of rates) {
        if (!rate || !rate.doctorId) continue;
        const docIdStr = String(rate.doctorId);
        const existingIdx = profile.doctorPricing.findIndex(
          (dp) => String(typeof dp.doctorId === "object" ? dp.doctorId._id : dp.doctorId) === docIdStr
        );

        const prevLab = existingIdx > -1 ? profile.doctorPricing[existingIdx].labPrice || "-" : "-";
        const prevPatient =
          existingIdx > -1 ? profile.doctorPricing[existingIdx].patientPrice || "-" : "-";

        const nextLab = rate.labPrice !== undefined ? cleanValue(rate.labPrice) : prevLab;
        const nextPatient =
          rate.patientPrice !== undefined ? cleanValue(rate.patientPrice) : prevPatient;

        if (existingIdx > -1) {
          if (
            profile.doctorPricing[existingIdx].labPrice !== nextLab ||
            profile.doctorPricing[existingIdx].patientPrice !== nextPatient
          ) {
            profile.doctorPricing[existingIdx].labPrice = nextLab;
            profile.doctorPricing[existingIdx].patientPrice = nextPatient;
            updatedCount += 1;
          }
        } else if (nextLab !== "-" || nextPatient !== "-") {
          profile.doctorPricing.push({
            doctorId: rate.doctorId,
            labPrice: nextLab,
            patientPrice: nextPatient,
          });
          updatedCount += 1;
        }
      }
    }

    await profile.save();

    const populated = await Profile.findById(profile._id)
      .populate({
        path: "tests",
        select: "slno testName organ category container labPrice patientPrice method units referenceRange",
      })
      .populate({
        path: "doctorPricing.doctorId",
        select: "doctorName doctorCode affiliationType hospitalId",
      });

    res.status(200).json({
      success: true,
      updatedCount,
      data: populated,
      message:
        updatedCount > 0
          ? `Updated ${updatedCount} price entry(ies) for ${profile.profileName}`
          : "No price changes were needed",
    });
  } catch (err) {
    console.error("Error bulk updating profile doctor pricing:", err);
    res.status(500).json({ success: false, message: err.message });
  }
};
