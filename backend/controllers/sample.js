const Sample = require("../models/Sample");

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
