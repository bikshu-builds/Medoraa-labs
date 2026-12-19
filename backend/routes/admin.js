const express = require("express");
const router = express.Router();
const multer = require("multer");
const pdfUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        if (
            file.mimetype === "application/pdf" ||
            String(file.originalname || "").toLowerCase().endsWith(".pdf")
        ) {
            cb(null, true);
        } else {
            cb(new Error("Only PDF files are allowed"));
        }
    },
});
const {
    login,
    getDashboardData,
    getDoctors, getNextDoctorCode, addDoctor, updateDoctor, deleteDoctor,
    getHospitals, addHospital, updateHospital, deleteHospital,
    addAdmin,
    getAdmins,
    updateAdmin,
    deleteAdmin
} = require("../controllers/admin");
const {
    addRegistration,
    getRegistrations,
    getNextRegistrationNumber,
    updateRegistrationTests,
    updateRegistrationPayment,
    updateRegistrationAuthorization,
    updateRegistrationDemographics,
    transferRegistrationSample,
    transferSingleTest,
    downloadTransferredTestPdf,
    calculateTestFormulas,
    getRegistrationTestsConfig,
    downloadReportPDF,
    downloadTransferLabelPDF,
    downloadReceiptPDF,
    downloadReportHTML,
    downloadReceiptHTML,
    downloadBottleLabelHTML,
    deleteAllRegistrations,
    deleteRegistration
} = require("../controllers/registration");

// Samples Directory Routes
const {
    getSamples,
    addSample,
    updateSample,
    updateSampleDoctorPricing,
    deleteSample,
    deleteAllSamples,
    importSamples,
    exportDoctorPricingExcel,
    bulkUpdateSampleDoctorPricing
} = require("../controllers/sample");

// Profiles Directory Routes
const {
    getProfiles,
    getProfileById,
    createProfile,
    updateProfile,
    updateProfileDoctorPricing,
    deleteProfile,
    exportProfileDoctorPricingExcel,
    bulkUpdateProfileDoctorPricing
} = require("../controllers/profile");
const {
    getSettings,
    updateContainerAliases,
    updateDefaultReportHeading,
    uploadQrCode,
    deleteQrCode
} = require("../controllers/settings");

const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");

// Public Route
router.post("/login", login);

// Direct PDF Endpoints (accessible for browser print & mobile view)
router.get("/registrations/:id/pdf", downloadReportPDF);
router.get("/registrations/:id/transfer-label-pdf", downloadTransferLabelPDF);
router.get("/registrations/:id/receipt-pdf", downloadReceiptPDF);
router.get("/registrations/:id/report-html", downloadReportHTML);
router.get("/registrations/:id/receipt-html", downloadReceiptHTML);
router.get("/registrations/:id/bottle-label-html", downloadBottleLabelHTML);


// Protected Staff Routes (accessible by any logged in staff role)
router.use(authMiddleware);

router.get("/dashboard", getDashboardData);
router.get("/doctors", getDoctors);
router.get("/doctors/next-code", getNextDoctorCode);
router.get("/hospitals", getHospitals);
router.get("/admins", getAdmins);

// Registration Desk Routes
router.get("/registrations/next-id", getNextRegistrationNumber);
router.post("/registrations", addRegistration);
router.get("/registrations", getRegistrations);
router.delete("/registrations", deleteAllRegistrations);
router.delete("/registrations/:id", deleteRegistration);
router.put("/registrations/:id/tests", updateRegistrationTests);
router.put("/registrations/:id/payment", updateRegistrationPayment);
router.put("/registrations/:id/authorization", updateRegistrationAuthorization);
router.put("/registrations/:id/demographics", updateRegistrationDemographics);
router.post("/registrations/:id/tests/:testId/calculate", calculateTestFormulas);
router.get("/registrations/:id/tests-config", getRegistrationTestsConfig);
router.put("/registrations/:id/transfer-sample", transferRegistrationSample);
router.put("/registrations/:id/transfer-test", pdfUpload.single("pdf"), transferSingleTest);
router.get("/registrations/:id/transfer-pdf", downloadTransferredTestPdf);

// Samples Directory Routes
router.get("/samples", getSamples);
router.get("/samples/doctor-pricing/export", exportDoctorPricingExcel);
router.put("/samples/doctor-pricing/bulk", adminMiddleware, bulkUpdateSampleDoctorPricing);
router.post("/samples", addSample);
router.put("/samples/:id", updateSample);
router.put("/samples/:id/doctor-pricing", updateSampleDoctorPricing);
router.delete("/samples", deleteAllSamples);
router.delete("/samples/:id", deleteSample);
router.post("/samples/import", importSamples);

// Profiles Directory Routes
router.get("/profiles", getProfiles);
router.get("/profiles/:id/doctor-pricing/export", exportProfileDoctorPricingExcel);
router.put("/profiles/:id/doctor-pricing/bulk", adminMiddleware, bulkUpdateProfileDoctorPricing);
router.get("/profiles/:id", getProfileById);
router.post("/profiles", createProfile);
router.put("/profiles/:id", updateProfile);
router.put("/profiles/:id/doctor-pricing", updateProfileDoctorPricing);
router.delete("/profiles/:id", deleteProfile);

// Settings & Configuration Routes
router.get("/settings", getSettings);
router.put("/settings/container-aliases", updateContainerAliases);
router.put("/settings/default-report-heading", updateDefaultReportHeading);

// Admin-only Mutation Routes
router.use(adminMiddleware);

// Settings Mutations
router.post("/settings/qr-code", uploadQrCode);
router.delete("/settings/qr-code", deleteQrCode);

// Admin Account Management Mutations
router.post("/admins", addAdmin);
router.put("/admins/:id", updateAdmin);
router.delete("/admins/:id", deleteAdmin);

// Doctor Management Mutations
router.post("/doctors", addDoctor);
router.put("/doctors/:id", updateDoctor);
router.delete("/doctors/:id", deleteDoctor);

// Hospital Management Mutations
router.post("/hospitals", addHospital);
router.put("/hospitals/:id", updateHospital);
router.delete("/hospitals/:id", deleteHospital);

module.exports = router;
