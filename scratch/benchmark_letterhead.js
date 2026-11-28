const { buildPathologyReportHTML, generatePathologyPDF, generateReceiptPDF } = require("../backend/services/pdfGenerator");
const { getLetterheadPdfBytes, resolveLetterheadPdfPath } = require("../backend/services/pdfDuplexMerger");
const { PDFDocument } = require("../backend/node_modules/pdf-lib");
const assert = require("assert");

async function benchmark() {
  process.env.PDF_TIMING = "true";
  console.log("===============================================================");
  console.log("Starting Benchmark & Verification for Letterhead PDF Pipeline");
  console.log("===============================================================");

  // 1. Verify letterhead file resolution & caching
  const letterheadPath = resolveLetterheadPdfPath();
  console.log("Letterhead path resolved to:", letterheadPath);
  assert.ok(letterheadPath.includes("medoraa_labs_perfect_a4_full_bleed.pdf"), "Path must contain correct filename");

  const bytes1 = getLetterheadPdfBytes();
  const bytes2 = getLetterheadPdfBytes();
  assert.strictEqual(bytes1, bytes2, "Letterhead bytes must be cached in-memory");
  console.log("Letterhead in-memory caching verified. Size:", (bytes1.length / 1024).toFixed(2), "KB");

  // Create mock records:
  // 1-page report
  const record1Page = {
    _id: "507f1f77bcf86cd799439001",
    registrationNumber: "REG-20261127-0001",
    patientName: "Alice Walker",
    age: { value: 28, type: "Years" },
    gender: "Female",
    referredBy: "Dr. Srinivas Rao",
    registrationDate: "27/11/2026",
    registrationTime: "09:30 AM",
    authorizationStatus: "AUTHORIZED",
    authorizedAt: "27/11/2026",
    authorizedBy: "Dr. Ravi Kumar Manyam",
    sampleReceived: "Blood (Serum)",
    tests: [{ _id: "607f1f77bcf86cd799439011", testName: "Lipid Profile", category: "BIOCHEMISTRY" }],
    testResults: [
      {
        testId: "607f1f77bcf86cd799439011",
        testName: "Lipid Profile",
        category: "BIOCHEMISTRY",
        resultValue: "Entered",
        inputValues: {
          cholesterol: "185",
          triglycerides: "140",
          hdl: "45",
          ldl: "112"
        },
        configSnapshot: {
          parameters: [
            { key: "cholesterol", name: "Total Cholesterol", unit: "mg/dL", referenceRange: "< 200" },
            { key: "triglycerides", name: "Triglycerides", unit: "mg/dL", referenceRange: "< 150" },
            { key: "hdl", name: "HDL Cholesterol", unit: "mg/dL", referenceRange: "> 40" },
            { key: "ldl", name: "LDL Cholesterol", unit: "mg/dL", referenceRange: "< 100" }
          ]
        }
      }
    ]
  };

  // Multi-page report (4 pages, across multiple categories)
  const record4Pages = {
    _id: "507f1f77bcf86cd799439004",
    registrationNumber: "REG-20261127-0004",
    patientName: "Robert Johnson",
    age: { value: 54, type: "Years" },
    gender: "Male",
    referredBy: "Dr. Harinath",
    registrationDate: "27/11/2026",
    registrationTime: "10:15 AM",
    authorizationStatus: "AUTHORIZED",
    authorizedAt: "27/11/2026",
    authorizedBy: "Dr. Ravi Kumar Manyam",
    sampleReceived: "Blood & Urine",
    tests: [],
    testResults: [
      // Category 1: CLINICAL PATHOLOGY (Complete Urine Examination with Subcategory)
      {
        testId: "607f1f77bcf86cd799439021",
        testName: "Complete Urine Examination",
        category: "CLINICAL PATHOLOGY",
        resultValue: "Entered",
        inputValues: {
          colour: "Pale yellow", reaction: "Acidic", transparency: "Clear", ph: "6.0",
          specificGravity: "1.015", albumin: "Nil", sugar: "Nil", ketones: "Negative",
          pusCells: "1-2", rbc: "Nil", epCells: "1-2"
        },
        configSnapshot: {
          parameters: [
            { key: "colour", name: "Colour", unit: "", referenceRange: "Pale to dark Yellow", subCategory: "" },
            { key: "reaction", name: "Reaction", unit: "", referenceRange: "Slightly Acidic", subCategory: "" },
            { key: "transparency", name: "Transparency", unit: "", referenceRange: "Clear", subCategory: "" },
            { key: "ph", name: "pH", unit: "", referenceRange: "4.5-8.0", subCategory: "" },
            { key: "specificGravity", name: "Specific Gravity", unit: "", referenceRange: "1.005 - 1.035", subCategory: "" },
            { key: "albumin", name: "Albumin", unit: "", referenceRange: "Negative", subCategory: "" },
            { key: "sugar", name: "Sugar", unit: "", referenceRange: "Nil", subCategory: "" },
            { key: "ketones", name: "Ketones", unit: "", referenceRange: "None", subCategory: "" },
            { key: "pusCells", name: "Pus Cells", unit: "", referenceRange: "Nil", subCategory: "Microscopic Examination" },
            { key: "rbc", name: "RBC", unit: "", referenceRange: "Nil", subCategory: "Microscopic Examination" },
            { key: "epCells", name: "E.P Cells", unit: "", referenceRange: "Nil", subCategory: "Microscopic Examination" }
          ]
        }
      },
      // Category 2: HAEMATOLOGY (Complete Blood Picture)
      {
        testId: "607f1f77bcf86cd799439022",
        testName: "Complete Blood Picture (CBP)",
        category: "HAEMATOLOGY",
        resultValue: "Entered",
        inputValues: {
          hb: "14.2", rbcCount: "4.8", wbcCount: "7500", platelets: "240000",
          neutrophils: "62", lymphocytes: "30", eosinophils: "5", monocytes: "3"
        },
        configSnapshot: {
          parameters: [
            { key: "hb", name: "Hemoglobin", unit: "g/dL", referenceRange: "13.0 - 17.0" },
            { key: "rbcCount", name: "Total RBC Count", unit: "mil/cumm", referenceRange: "4.5 - 5.5" },
            { key: "wbcCount", name: "Total WBC Count", unit: "cells/cumm", referenceRange: "4000 - 11000" },
            { key: "platelets", name: "Platelet Count", unit: "lakhs/cumm", referenceRange: "1.5 - 4.5" },
            { key: "neutrophils", name: "Neutrophils", unit: "%", referenceRange: "40 - 70" },
            { key: "lymphocytes", name: "Lymphocytes", unit: "%", referenceRange: "20 - 40" },
            { key: "eosinophils", name: "Eosinophils", unit: "%", referenceRange: "1 - 6" },
            { key: "monocytes", name: "Monocytes", unit: "%", referenceRange: "2 - 10" }
          ]
        }
      },
      // Category 3: BIOCHEMISTRY (Liver Function Test)
      {
        testId: "607f1f77bcf86cd799439023",
        testName: "Liver Function Test (LFT)",
        category: "BIOCHEMISTRY",
        resultValue: "Entered",
        inputValues: {
          bilirubinTotal: "0.8", bilirubinDirect: "0.2", sgot: "28", sgpt: "32", alp: "85", totalProtein: "7.1", albumin: "4.2"
        },
        configSnapshot: {
          parameters: [
            { key: "bilirubinTotal", name: "Total Bilirubin", unit: "mg/dL", referenceRange: "0.2 - 1.2" },
            { key: "bilirubinDirect", name: "Direct Bilirubin", unit: "mg/dL", referenceRange: "0.0 - 0.3" },
            { key: "sgot", name: "SGOT (AST)", unit: "U/L", referenceRange: "< 40" },
            { key: "sgpt", name: "SGPT (ALT)", unit: "U/L", referenceRange: "< 40" },
            { key: "alp", name: "Alkaline Phosphatase", unit: "U/L", referenceRange: "30 - 120" },
            { key: "totalProtein", name: "Total Protein", unit: "g/dL", referenceRange: "6.0 - 8.3" },
            { key: "albumin", name: "Serum Albumin", unit: "g/dL", referenceRange: "3.5 - 5.0" }
          ]
        }
      },
      // Category 4: SEROLOGY (Thyroid Profile)
      {
        testId: "607f1f77bcf86cd799439024",
        testName: "Thyroid Profile (Total)",
        category: "SEROLOGY & IMMUNOLOGY",
        resultValue: "Entered",
        inputValues: { t3: "1.2", t4: "8.5", tsh: "2.1" },
        configSnapshot: {
          parameters: [
            { key: "t3", name: "Total Triiodothyronine (T3)", unit: "ng/mL", referenceRange: "0.8 - 2.0" },
            { key: "t4", name: "Total Thyroxine (T4)", unit: "ug/dL", referenceRange: "5.1 - 14.1" },
            { key: "tsh", name: "Thyroid Stimulating Hormone (TSH)", unit: "uIU/mL", referenceRange: "0.27 - 4.20" }
          ]
        }
      }
    ]
  };

  console.log("\n--- TEST 1: 1-Page Report WITH Header & Duplex ---");
  const pdf1 = await generatePathologyPDF(record1Page, { includeHeaderFooter: true, duplex: true });
  const doc1 = await PDFDocument.load(pdf1);
  console.log("Test 1 Result: pages =", doc1.getPageCount(), ", size =", (pdf1.length / 1024).toFixed(1), "KB");
  assert.strictEqual(doc1.getPageCount(), 2, "1-page front + duplex back should be 2 pages");

  console.log("\n--- TEST 2: 1-Page Report WITH Header, NO Duplex ---");
  const pdf2 = await generatePathologyPDF(record1Page, { includeHeaderFooter: true, duplex: false });
  const doc2 = await PDFDocument.load(pdf2);
  console.log("Test 2 Result: pages =", doc2.getPageCount(), ", size =", (pdf2.length / 1024).toFixed(1), "KB");
  assert.strictEqual(doc2.getPageCount(), 1, "1-page front without duplex should be 1 page");

  console.log("\n--- TEST 3: 4-Page Report WITH Header & Duplex (Matching User Benchmark) ---");
  const pdf3 = await generatePathologyPDF(record4Pages, { includeHeaderFooter: true, duplex: true });
  const doc3 = await PDFDocument.load(pdf3);
  console.log("Test 3 Result: pages =", doc3.getPageCount(), ", size =", (pdf3.length / 1024).toFixed(1), "KB");
  assert.strictEqual(doc3.getPageCount(), 8, "4-page front + 4 duplex backs should be 8 pages");

  console.log("\n--- TEST 4: 4-Page Report WITH Header, NO Duplex ---");
  const pdf4 = await generatePathologyPDF(record4Pages, { includeHeaderFooter: true, duplex: false });
  const doc4 = await PDFDocument.load(pdf4);
  console.log("Test 4 Result: pages =", doc4.getPageCount(), ", size =", (pdf4.length / 1024).toFixed(1), "KB");
  assert.strictEqual(doc4.getPageCount(), 4, "4-page front without duplex should be 4 pages");

  console.log("\n--- TEST 5: Excluded Documents - Pathology Report WITHOUT Header (Pre-printed stationery) ---");
  const pdf5 = await generatePathologyPDF(record1Page, { includeHeaderFooter: false, duplex: false });
  const doc5 = await PDFDocument.load(pdf5);
  console.log("Test 5 Result: pages =", doc5.getPageCount(), ", size =", (pdf5.length / 1024).toFixed(1), "KB");
  assert.strictEqual(doc5.getPageCount(), 1);

  console.log("\n--- TEST 6: Excluded Documents - Patient Receipt PDF ---");
  const receiptPdf = await generateReceiptPDF(record1Page, { includeHeaderFooter: true, duplex: false });
  const receiptDoc = await PDFDocument.load(receiptPdf);
  console.log("Test 6 Result: Receipt pages =", receiptDoc.getPageCount(), ", size =", (receiptPdf.length / 1024).toFixed(1), "KB");
  assert.strictEqual(receiptDoc.getPageCount(), 1);

  console.log("\n===============================================================");
  console.log("ALL BENCHMARK & VERIFICATION CHECKS COMPLETED SUCCESSFULLY!");
  console.log("===============================================================");
  process.exit(0);
}

benchmark().catch((err) => {
  console.error("Benchmark failed with error:", err);
  process.exit(1);
});
