const Settings = require("../models/Settings");
const { cleanContainerAliasesMap } = require("../utils/containerAlias");

// @desc    Get lab settings (including UPI QR Code & Container Aliases)
// @route   GET /api/admin/settings
exports.getSettings = async (req, res) => {
    try {
        let settings = await Settings.findOne();
        if (!settings) {
            settings = await Settings.create({
                upiQrCode: "",
                upiId: "",
                containerAliases: {},
                defaultReportHeading: "Blood Test",
            });
        }
        const dataObj = settings.toObject ? settings.toObject() : { ...settings };
        if (!dataObj.defaultReportHeading || String(dataObj.defaultReportHeading).trim() === "") {
            dataObj.defaultReportHeading = "Blood Test";
        }
        res.status(200).json({ success: true, data: dataObj });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// @desc    Update global container display aliases/nicknames
// @route   PUT /api/admin/settings/container-aliases
exports.updateContainerAliases = async (req, res) => {
    try {
        const rawAliases = req.body?.containerAliases ?? req.body?.aliases;
        if (!rawAliases || typeof rawAliases !== "object" || Array.isArray(rawAliases)) {
            return res.status(400).json({
                success: false,
                message: "containerAliases object map is required",
            });
        }

        const cleanedAliases = cleanContainerAliasesMap(rawAliases);

        let settings = await Settings.findOne();
        if (!settings) {
            settings = new Settings({ upiQrCode: "", upiId: "", containerAliases: cleanedAliases });
        } else {
            settings.containerAliases = cleanedAliases;
            settings.markModified("containerAliases");
        }

        if (req.user && req.user.id) {
            settings.updatedBy = req.user.id;
        }

        await settings.save();

        res.status(200).json({
            success: true,
            message: "Container display nicknames saved successfully",
            data: settings.containerAliases || {},
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// @desc    Update global default report heading for tests without a parent test heading
// @route   PUT /api/admin/settings/default-report-heading
exports.updateDefaultReportHeading = async (req, res) => {
    try {
        const rawHeading = req.body?.defaultReportHeading;
        const cleaned = String(rawHeading ?? "").trim();
        if (!cleaned) {
            return res.status(400).json({
                success: false,
                message: "Default report heading cannot be empty",
            });
        }

        let settings = await Settings.findOne();
        if (!settings) {
            settings = new Settings({
                upiQrCode: "",
                upiId: "",
                containerAliases: {},
                defaultReportHeading: cleaned,
            });
        } else {
            settings.defaultReportHeading = cleaned;
        }

        if (req.user && req.user.id) {
            settings.updatedBy = req.user.id;
        }

        await settings.save();

        res.status(200).json({
            success: true,
            message: "Default report heading saved successfully",
            data: { defaultReportHeading: settings.defaultReportHeading },
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// @desc    Upload / Update UPI QR Code image
// @route   POST /api/admin/settings/qr-code
exports.uploadQrCode = async (req, res) => {
    try {
        const { upiQrCode, upiId } = req.body;

        if (!upiQrCode) {
            return res.status(400).json({ success: false, message: "QR Code image data is required" });
        }

        let settings = await Settings.findOne();
        if (!settings) {
            settings = new Settings({});
        }

        settings.upiQrCode = upiQrCode;
        if (upiId !== undefined) {
            settings.upiId = upiId;
        }
        if (req.user && req.user.id) {
            settings.updatedBy = req.user.id;
        }

        await settings.save();

        res.status(200).json({
            success: true,
            message: "UPI QR Code updated successfully",
            data: settings
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// @desc    Delete UPI QR Code image
// @route   DELETE /api/admin/settings/qr-code
exports.deleteQrCode = async (req, res) => {
    try {
        let settings = await Settings.findOne();
        if (settings) {
            settings.upiQrCode = "";
            if (req.user && req.user.id) {
                settings.updatedBy = req.user.id;
            }
            await settings.save();
        }
        res.status(200).json({
            success: true,
            message: "UPI QR Code deleted successfully",
            data: settings || { upiQrCode: "", upiId: "" }
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};
