const { buildPathologyReportHTML } = require("../backend/services/pdfGenerator");
const assert = require("assert");

function testMultiReferenceRanges() {
  console.log("=== Testing Multiple Reference Ranges in Pathology PDF ===");

  const mockRecord = {
    registrationNumber: "REG-20261128-0001",
    patientName: "Jane Doe",
    age: { value: 30, type: "Years" },
    gender: "Female",
    referredBy: "Dr. Sharma",
    registrationDate: "28/11/2026",
    registrationTime: "10:00 AM",
    tests: [
      { _id: "test1", testName: "Thyroid Panel", category: "BIOCHEMISTRY" },
      { _id: "test2", testName: "Serum Iron", category: "BIOCHEMISTRY" }
    ],
    testResults: [
      {
        testId: "test1",
        testName: "Thyroid Panel",
        category: "BIOCHEMISTRY",
        resultValue: "Entered",
        inputValues: {
          tsh: "2.5",
          ft4: "1.2"
        },
        configSnapshot: {
          parameters: [
            {
              key: "tsh",
              name: "TSH",
              unit: "uIU/mL",
              referenceRange: "Adults: 0.4 - 4.0\nPregnancy (1st Tri): 0.1 - 2.5\nPregnancy (2nd Tri): 0.2 - 3.0",
              referenceRanges: [
                "Adults: 0.4 - 4.0",
                "Pregnancy (1st Tri): 0.1 - 2.5",
                "Pregnancy (2nd Tri): 0.2 - 3.0"
              ],
              subCategory: ""
            },
            {
              key: "ft4",
              name: "Free T4",
              unit: "ng/dL",
              referenceRange: "0.8 - 1.8",
              referenceRanges: ["0.8 - 1.8"],
              subCategory: ""
            }
          ]
        }
      },
      {
        testId: "test2",
        testName: "Serum Iron",
        category: "BIOCHEMISTRY",
        resultValue: "95",
        unit: "ug/dL",
        referenceRanges: ["Male: 65 - 175", "Female: 50 - 170"]
      }
    ]
  };

  const html = buildPathologyReportHTML(mockRecord, { includeHeaderFooter: true });

  console.log("Checking HTML content...");
  assert.ok(html.includes("Adults: 0.4 - 4.0<br/>Pregnancy (1st Tri): 0.1 - 2.5<br/>Pregnancy (2nd Tri): 0.2 - 3.0"), "Should format multiple reference ranges with <br/> line breaks for dynamic parameters");
  assert.ok(html.includes("Male: 65 - 175<br/>Female: 50 - 170"), "Should format multiple reference ranges with <br/> line breaks for single-parameter tests");
  assert.ok(html.includes("0.8 - 1.8"), "Single range Free T4 should be present");
  assert.ok(html.includes("TSH"), "TSH param should be present");

  console.log("=== MULTI REFERENCE RANGE VERIFICATION PASSED! ===");
}

testMultiReferenceRanges();
