const { buildPathologyReportHTML, generatePathologyPDF } = require("c:/Users/madal/Desktop/Medoraa labs/backend/services/pdfGenerator");
const assert = require("assert");

async function runTest() {
  console.log("=== Testing Sub-Categories in Pathology Report ===");

  const mockRecord = {
    _id: "507f1f77bcf86cd799439011",
    registrationNumber: "REG-20261127-0099",
    patientName: "John Doe",
    age: { value: 35, type: "Years" },
    gender: "Male",
    referredBy: "Dr. Harinath",
    registrationDate: "27/11/2026",
    registrationTime: "11:30 AM",
    authorizationStatus: "AUTHORIZED",
    authorizedAt: "27/11/2026",
    authorizedBy: "Dr. Ravi Kumar Manyam",
    sampleReceived: "Urine",
    tests: [{ _id: "607f1f77bcf86cd799439022", testName: "Complete Urine Examination", category: "CLINICAL PATHOLOGY", method: "Automated Urine Analyzer" }],
    testResults: [
      {
        testId: "607f1f77bcf86cd799439022",
        testName: "Complete Urine Examination",
        category: "CLINICAL PATHOLOGY",
        method: "Chromatographic Blotting ; Automated Urine Analyzer",
        resultValue: "Entered",
        inputValues: {
          colour: "Pale yellow",
          reaction: "Acidic",
          transparency: "Slightly turbid",
          ph: "6.0",
          specificGravity: "1.010",
          albumin: "Nil",
          sugar: "Nil",
          ketones: "Negative",
          bileSalts: "Negative",
          bilePigments: "Negative",
          urobilinogen: "Negative",
          rbc: "Nil",
          pusCells: "1-2",
          epCells: "2-3",
          pusCasts: "Negative",
          crystals: "Negative",
          others: "Negative"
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
            { key: "bileSalts", name: "Bile Salts", unit: "", referenceRange: "Negative", subCategory: "" },
            { key: "bilePigments", name: "Bile Pigments", unit: "", referenceRange: "Negative", subCategory: "" },
            { key: "urobilinogen", name: "Urobilinogen", unit: "", referenceRange: "Negative", subCategory: "" },
            // Sub-category
            { key: "rbc", name: "RBC", unit: "", referenceRange: "Nil", subCategory: "Microscopic Examination" },
            { key: "pusCells", name: "Pus Cells", unit: "", referenceRange: "Nil", subCategory: "Microscopic Examination" },
            { key: "epCells", name: "E.P Cells", unit: "", referenceRange: "Nil", subCategory: "Microscopic Examination" },
            { key: "pusCasts", name: "Pus Casts", unit: "", referenceRange: "Negative", subCategory: "Microscopic Examination" },
            { key: "crystals", name: "Crystals", unit: "", referenceRange: "Negative", subCategory: "Microscopic Examination" },
            { key: "others", name: "Others", unit: "", referenceRange: "Negative", subCategory: "Microscopic Examination" }
          ]
        }
      }
    ]
  };

  const html = buildPathologyReportHTML(mockRecord, { includeHeaderFooter: true });

  // 1. Verify First Side Heading (Test Name)
  assert.ok(html.includes("Complete Urine Examination"), "Must include Test Name");
  assert.ok(html.includes("class=\"test-main-heading\""), "Must include test-main-heading class");

  // 2. Verify Second Side Heading (Sub-Category Heading)
  assert.ok(html.includes("Microscopic Examination"), "Must include Sub-Category Heading");
  assert.ok(html.includes("class=\"subcategory-heading\""), "Must include subcategory-heading class");

  // 3. Verify Parameters under main group
  assert.ok(html.includes("Colour"), "Must include Colour");
  assert.ok(html.includes("Pale yellow"), "Must include observed value Pale yellow");
  assert.ok(html.includes("Pale to dark Yellow"), "Must include reference range");

  // 4. Verify Parameters under sub-category
  assert.ok(html.includes("Pus Cells"), "Must include Pus Cells");
  assert.ok(html.includes("1-2"), "Must include Pus Cells observed value 1-2");
  assert.ok(html.includes("Pus Casts"), "Must include Pus Casts");

  // 5. Verify Table Headers
  assert.ok(html.includes("Test Name</th>"), "Must have Test Name header");
  assert.ok(html.includes("Observed Value</th>"), "Must have Observed Value header");
  assert.ok(html.includes("Reference Range</th>"), "Must have Reference Range header");

  console.log("HTML validation PASSED!");

  // 6. Test PDF generation
  console.log("Generating test PDF...");
  const pdfBuffer = await generatePathologyPDF(mockRecord, { includeHeaderFooter: true });
  assert.ok(pdfBuffer && pdfBuffer.length > 1000, "PDF buffer must be valid");
  console.log(`PDF generated successfully! Size: ${(pdfBuffer.length / 1024).toFixed(1)} KB`);

  console.log("=== ALL SUB-CATEGORY TESTS PASSED! ===");
  process.exit(0);
}

runTest().catch((err) => {
  console.error("Test FAILED:", err);
  process.exit(1);
});
