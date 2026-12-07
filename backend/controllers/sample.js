const ExcelJS = require("exceljs");
const Sample = require("../models/Sample");
const Doctor = require("../models/Doctor");

// Helper to replace empty value/space with "-"
const cleanValue = (val) => {
    if (val === null || val === undefined) return "-";
    const strVal = String(val).trim();
    return strVal === "" ? "-" : strVal;
};

// @desc    Get all samples
// @route   GET /api/admin/samples
exports.getSamples = async (req, res) => {
    try {
        const samples = await Sample.find()
            .sort({ createdAt: -1 })
            .populate("createdBy", "name email");
        res.status(200).json({ success: true, data: samples });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// @desc    Add a single sample manually
// @route   POST /api/admin/samples
exports.addSample = async (req, res) => {
    try {
        const {
            slno,
            organ,
            category,
            testName,
            method,
            container,
            sampleUsedForTest,
            reportTime,
            units,
            referenceRange,
            reportNote,
            specialNote,
            labPrice,
            patientPrice
        } = req.body;

        if (!testName || String(testName).trim() === "") {
            return res.status(400).json({ success: false, message: "Test Name is required" });
        }

        const sample = await Sample.create({
            slno: cleanValue(slno),
            organ: cleanValue(organ),
            category: cleanValue(category),
            testName: cleanValue(testName),
            method: cleanValue(method),
            container: cleanValue(container),
            sampleUsedForTest: cleanValue(sampleUsedForTest),
            reportTime: cleanValue(reportTime),
            units: cleanValue(units),
            referenceRange: cleanValue(referenceRange),
            reportNote: reportNote ? String(reportNote).trim() : "",
            specialNote: specialNote && String(specialNote).trim() !== "-" ? String(specialNote).trim() : "",
            labPrice: cleanValue(labPrice),
            patientPrice: cleanValue(patientPrice),
            doctorPricing: Array.isArray(req.body.doctorPricing) ? req.body.doctorPricing.map(dp => ({
                doctorId: dp.doctorId,
                labPrice: cleanValue(dp.labPrice),
                patientPrice: cleanValue(dp.patientPrice)
            })) : [],
            createdBy: req.user.id
        });

        res.status(201).json({ success: true, data: sample });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// @desc    Update a sample
// @route   PUT /api/admin/samples/:id
exports.updateSample = async (req, res) => {
    try {
        const {
            slno,
            organ,
            category,
            testName,
            method,
            container,
            sampleUsedForTest,
            reportTime,
            units,
            referenceRange,
            reportNote,
            specialNote,
            labPrice,
            patientPrice
        } = req.body;

        if (testName !== undefined && String(testName).trim() === "") {
            return res.status(400).json({ success: false, message: "Test Name cannot be empty" });
        }

        const updateData = {};
        if (slno !== undefined) updateData.slno = cleanValue(slno);
        if (organ !== undefined) updateData.organ = cleanValue(organ);
        if (category !== undefined) updateData.category = cleanValue(category);
        if (testName !== undefined) updateData.testName = cleanValue(testName);
        if (method !== undefined) updateData.method = cleanValue(method);
        if (container !== undefined) updateData.container = cleanValue(container);
        if (sampleUsedForTest !== undefined) updateData.sampleUsedForTest = cleanValue(sampleUsedForTest);
        if (reportTime !== undefined) updateData.reportTime = cleanValue(reportTime);
        if (units !== undefined) updateData.units = cleanValue(units);
        if (referenceRange !== undefined) updateData.referenceRange = cleanValue(referenceRange);
        if (reportNote !== undefined) updateData.reportNote = String(reportNote || "").trim();
        if (specialNote !== undefined) {
            const sn = String(specialNote || "").trim();
            updateData.specialNote = sn === "-" ? "" : sn;
        }
        if (labPrice !== undefined) updateData.labPrice = cleanValue(labPrice);
        if (patientPrice !== undefined) updateData.patientPrice = cleanValue(patientPrice);
        if (req.body.doctorPricing !== undefined && Array.isArray(req.body.doctorPricing)) {
            updateData.doctorPricing = req.body.doctorPricing.map(dp => ({
                doctorId: dp.doctorId,
                labPrice: cleanValue(dp.labPrice),
                patientPrice: cleanValue(dp.patientPrice)
            }));
        }

        const sample = await Sample.findByIdAndUpdate(
            req.params.id,
            updateData,
            { returnDocument: 'after' }
        );

        if (!sample) {
            return res.status(404).json({ success: false, message: "Sample not found" });
        }

        res.status(200).json({ success: true, data: sample });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// @desc    Update doctor pricing for a sample
// @route   PUT /api/admin/samples/:id/doctor-pricing
exports.updateSampleDoctorPricing = async (req, res) => {
    try {
        const { doctorId, labPrice, patientPrice } = req.body;
        if (!doctorId) {
            return res.status(400).json({ success: false, message: "Doctor ID is required" });
        }

        const sample = await Sample.findById(req.params.id);
        if (!sample) {
            return res.status(404).json({ success: false, message: "Sample not found" });
        }

        if (!Array.isArray(sample.doctorPricing)) {
            sample.doctorPricing = [];
        }

        const existingIdx = sample.doctorPricing.findIndex(
            (dp) => String(dp.doctorId) === String(doctorId)
        );

        const cleanLab = cleanValue(labPrice);
        const cleanPatient = cleanValue(patientPrice);

        if (existingIdx > -1) {
            sample.doctorPricing[existingIdx].labPrice = cleanLab;
            sample.doctorPricing[existingIdx].patientPrice = cleanPatient;
        } else {
            sample.doctorPricing.push({
                doctorId,
                labPrice: cleanLab,
                patientPrice: cleanPatient
            });
        }

        await sample.save();

        res.status(200).json({
            success: true,
            data: sample,
            message: "Doctor pricing updated successfully"
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// @desc    Delete a sample
// @route   DELETE /api/admin/samples/:id
exports.deleteSample = async (req, res) => {
    try {
        const sample = await Sample.findByIdAndDelete(req.params.id);
        if (!sample) {
            return res.status(404).json({ success: false, message: "Sample not found" });
        }
        res.status(200).json({ success: true, message: "Sample deleted successfully" });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// @desc    Delete ALL samples
// @route   DELETE /api/admin/samples
exports.deleteAllSamples = async (req, res) => {
    try {
        const result = await Sample.deleteMany({});
        res.status(200).json({
            success: true,
            message: `Successfully deleted all ${result.deletedCount} samples`,
            deletedCount: result.deletedCount
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// @desc    Import samples from Excel JSON representation
// @route   POST /api/admin/samples/import
exports.importSamples = async (req, res) => {
    try {
        const { samples } = req.body;

        if (!samples || !Array.isArray(samples)) {
            return res.status(400).json({ success: false, message: "Invalid samples payload. Expected array." });
        }

        const preparedSamples = [];
        for (const item of samples) {
            // Check that the item has at least a test name or some key field, or else ignore empty rows
            const testName = item["Test Name"] || item.testName;
            if (!testName || String(testName).trim() === "") {
                continue;
            }

            preparedSamples.push({
                slno: cleanValue(item["Sl No"] || item.slno || item["slno"] || item["S.No"] || item["sno"]),
                organ: cleanValue(item["Organ"] || item.organ),
                category: cleanValue(item["Category"] || item.category),
                testName: cleanValue(testName),
                method: cleanValue(item["Method"] || item.method),
                container: cleanValue(item["Container"] || item.container),
                sampleUsedForTest: cleanValue(item["Sample Used for test"] || item.sampleUsedForTest || item["sampleUsedForTest"] || item["Sample Used"] || item["SampleUsed"]),
                reportTime: cleanValue(item["Report Time"] || item.reportTime || item["reportTime"] || item["ReportTime"]),
                units: cleanValue(item["Units"] || item["Unit"] || item.units || item.unit),
                referenceRange: cleanValue(item["Reference Range"] || item.referenceRange || item["referenceRange"] || item["ReferenceRange"]),
                reportNote: item["Report Note"] || item.reportNote ? String(item["Report Note"] || item.reportNote).trim() : "",
                specialNote: item["Special Note"] || item.specialNote ? String(item["Special Note"] || item.specialNote).trim() : "",
                labPrice: cleanValue(item["Lab Price"] || item.labPrice || item["labPrice"] || item["LabPrice"]),
                patientPrice: cleanValue(item["Patient Price"] || item.patientPrice || item["patientPrice"] || item["PatientPrice"]),
                createdBy: req.user.id
            });
        }

        if (preparedSamples.length === 0) {
            return res.status(400).json({ success: false, message: "No valid samples found in the import payload" });
        }

        const insertedDocs = await Sample.insertMany(preparedSamples);

        res.status(201).json({
            success: true,
            message: `Successfully imported ${insertedDocs.length} samples`,
            count: insertedDocs.length
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// Parse numeric price string into a JS number when valid, otherwise return fallback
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

// @desc    Export all tests with Lab Price, Patient Price, and dynamic columns for every active Doctor
// @route   GET /api/admin/samples/doctor-pricing/export
exports.exportDoctorPricingExcel = async (req, res) => {
    try {
        const [samples, doctors] = await Promise.all([
            Sample.find().sort({ createdAt: -1 }).lean(),
            Doctor.find({ isActive: { $ne: false } }).lean()
        ]);

        const workbook = new ExcelJS.Workbook();
        workbook.creator = "Medoraa Labs";
        workbook.created = new Date();

        const sheet = workbook.addWorksheet("Doctor Pricing", {
            views: [{ state: "frozen", xSplit: 2, ySplit: 2 }]
        });

        const baseHeaders = ["Sl No", "Test Name", "Lab Price", "Patient Price"];
        const totalCols = baseHeaders.length + doctors.length * 2;

        // Build Row 1 (Main headers + merged doctor group headers) & Row 2 (Lab/Patient sub-headers)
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
                    right: { style: "thin", color: { argb: "FFCBD5E1" } }
                };
            });
        });

        const palette = [
            { main: "FF1D4ED8", sub: "FFDBEAFE", subText: "FF1E3A8A" },
            { main: "FF0F766E", sub: "FFCCFBF1", subText: "FF134E4A" }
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
                    right: { style: "thin", color: { argb: "FFCBD5E1" } }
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
                    right: { style: "thin", color: { argb: "FFCBD5E1" } }
                };
            });
        });

        let maxTestNameLen = 22;

        samples.forEach((sample, sIdx) => {
            const row = sheet.getRow(3 + sIdx);
            const isEven = sIdx % 2 === 1;
            const testNameStr = sample.testName || "";
            if (testNameStr.length > maxTestNameLen) {
                maxTestNameLen = Math.min(52, testNameStr.length);
            }

            row.getCell(1).value = sample.slno || "-";
            row.getCell(2).value = testNameStr;
            row.getCell(3).value = parseExcelCellValue(sample.labPrice, "-");
            row.getCell(4).value = parseExcelCellValue(sample.patientPrice, "-");

            const pricingByDocId = new Map();
            if (Array.isArray(sample.doctorPricing)) {
                sample.doctorPricing.forEach((dp) => {
                    if (dp && dp.doctorId) {
                        pricingByDocId.set(String(dp.doctorId), dp);
                    }
                });
            }

            doctors.forEach((doc, dIdx) => {
                const startCol = baseHeaders.length + 1 + dIdx * 2;
                const dp = pricingByDocId.get(String(doc._id));
                row.getCell(startCol).value = dp ? parseExcelCellValue(dp.labPrice, "") : "";
                row.getCell(startCol + 1).value = dp ? parseExcelCellValue(dp.patientPrice, "") : "";
            });

            for (let col = 1; col <= totalCols; col++) {
                const cell = row.getCell(col);
                cell.alignment = {
                    vertical: "middle",
                    horizontal: col === 2 ? "left" : "center"
                };
                cell.font = {
                    size: 10,
                    bold: col === 2,
                    color: { argb: col <= 4 ? "FF0F172A" : "FF1E293B" }
                };
                if (isEven) {
                    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
                }
                cell.border = {
                    top: { style: "thin", color: { argb: "FFE2E8F0" } },
                    left: { style: "thin", color: { argb: "FFE2E8F0" } },
                    bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
                    right: { style: "thin", color: { argb: "FFE2E8F0" } }
                };
            }
        });

        sheet.getColumn(1).width = 10;
        sheet.getColumn(2).width = maxTestNameLen + 4;
        sheet.getColumn(3).width = 14;
        sheet.getColumn(4).width = 15;

        doctors.forEach((doc, idx) => {
            const startCol = baseHeaders.length + 1 + idx * 2;
            const docLabel = doc.doctorCode ? `${doc.doctorName} (${doc.doctorCode})` : doc.doctorName;
            const eachColWidth = Math.max(13, Math.ceil((docLabel.length + 4) / 2));
            sheet.getColumn(startCol).width = eachColWidth;
            sheet.getColumn(startCol + 1).width = eachColWidth;
        });

        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader(
            "Content-Disposition",
            'attachment; filename="samples_doctor_pricing.xlsx"'
        );

        await workbook.xlsx.write(res);
        res.end();
    } catch (err) {
        console.error("Error exporting doctor pricing Excel:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// @desc    Bulk update doctor pricing across multiple samples from uploaded Excel
// @route   PUT /api/admin/samples/doctor-pricing/bulk
exports.bulkUpdateSampleDoctorPricing = async (req, res) => {
    try {
        const { updates } = req.body;
        if (!Array.isArray(updates) || updates.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Updates array is required and cannot be empty"
            });
        }

        const sampleIds = Array.from(
            new Set(updates.map((u) => u && u.sampleId).filter(Boolean).map(String))
        );

        const sampleDocs = await Sample.find({ _id: { $in: sampleIds } });
        const sampleMap = new Map(sampleDocs.map((doc) => [String(doc._id), doc]));

        const bulkOps = [];
        let updatedRatesCount = 0;

        for (const item of updates) {
            if (!item || !item.sampleId || !Array.isArray(item.rates) || item.rates.length === 0) {
                continue;
            }
            const sample = sampleMap.get(String(item.sampleId));
            if (!sample) continue;

            const currentPricing = Array.isArray(sample.doctorPricing)
                ? sample.doctorPricing.map((dp) => ({
                      doctorId: dp.doctorId,
                      labPrice: dp.labPrice || "-",
                      patientPrice: dp.patientPrice || "-"
                  }))
                : [];

            let sampleModified = false;

            for (const rate of item.rates) {
                if (!rate || !rate.doctorId) continue;
                const docIdStr = String(rate.doctorId);
                const existingIdx = currentPricing.findIndex(
                    (dp) => String(dp.doctorId) === docIdStr
                );

                const prevLab = existingIdx > -1 ? currentPricing[existingIdx].labPrice : "-";
                const prevPatient = existingIdx > -1 ? currentPricing[existingIdx].patientPrice : "-";

                const nextLab = rate.labPrice !== undefined ? cleanValue(rate.labPrice) : prevLab;
                const nextPatient =
                    rate.patientPrice !== undefined ? cleanValue(rate.patientPrice) : prevPatient;

                if (existingIdx > -1) {
                    if (
                        currentPricing[existingIdx].labPrice !== nextLab ||
                        currentPricing[existingIdx].patientPrice !== nextPatient
                    ) {
                        currentPricing[existingIdx].labPrice = nextLab;
                        currentPricing[existingIdx].patientPrice = nextPatient;
                        sampleModified = true;
                        updatedRatesCount += 1;
                    }
                } else if (nextLab !== "-" || nextPatient !== "-") {
                    currentPricing.push({
                        doctorId: rate.doctorId,
                        labPrice: nextLab,
                        patientPrice: nextPatient
                    });
                    sampleModified = true;
                    updatedRatesCount += 1;
                }
            }

            if (sampleModified) {
                bulkOps.push({
                    updateOne: {
                        filter: { _id: sample._id },
                        update: { $set: { doctorPricing: currentPricing } }
                    }
                });
            }
        }

        if (bulkOps.length > 0) {
            await Sample.bulkWrite(bulkOps);
        }

        res.status(200).json({
            success: true,
            updatedSamplesCount: bulkOps.length,
            updatedRatesCount,
            message:
                bulkOps.length > 0
                    ? `Updated ${updatedRatesCount} doctor rate(s) across ${bulkOps.length} test(s)`
                    : "No doctor pricing changes were needed"
        });
    } catch (err) {
        console.error("Error bulk updating doctor pricing:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};
