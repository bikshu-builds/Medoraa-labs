const assert = require("assert");
const { buildPathologyReportHTML } = require("../backend/services/pdfGenerator");

const mockRecord = {
  registrationNumber: "26120116305",
  patientName: "Y. Devaki Devi",
  age: { value: 77, type: "Years" },
  gender: "Female",
  referredBy: "Dr A. Purnanand. DM Cardiology (Ref: DOC001)",
  sampleDrawnBy: "Medoraa Labs",
  registrationDate: "01-12-2026",
  authorizedAt: "01/12/2026 05:30 PM",
  tests: [{ _id: "t1", testName: "Blood Sugar", category: "BIOCHEMISTRY", container: "Na-ci-Blood" }],
  testResults: [
    {
      testId: "t1",
      testName: "Blood Sugar",
      category: "BIOCHEMISTRY",
      resultValue: "105",
      unit: "mg/dL",
      referenceRange: "70 - 100"
    },
    {
      testId: "t2",
      testName: "Lipid Profile",
      category: "BIOCHEMISTRY",
      resultValue: "Triglycerides: 150 | VLDL: 30",
      inputValues: { triglycerides: "150" },
      configSnapshot: {
        parameters: [
          { key: "triglycerides", name: "Triglycerides", unit: "mg/dL", referenceRange: "< 150" }
        ]
      },
      calculatedOutputs: [
        { key: "vldl", name: "VLDL Cholesterol", value: 30, unit: "mg/dL", referenceRange: "< 30" }
      ]
    }
  ]
};

const html = buildPathologyReportHTML(mockRecord, { includeHeaderFooter: true });

assert.ok(html.includes("patient-info-table"), "Should render 3x3 patient-info-table");
assert.ok(html.includes("Patient Name:</span> <span class=\"patient-info-value\">Y. Devaki Devi</span>"));
assert.ok(html.includes("Age:</span> <span class=\"patient-info-value\">77 Years</span>"));
assert.ok(html.includes("Gender:</span> <span class=\"patient-info-value\">Female</span>"));
assert.ok(html.includes("Referred By Dr.:</span> <span class=\"patient-info-value\">Dr A. Purnanand. DM Cardiology</span>"));
assert.ok(html.includes("Sample Date:</span> <span class=\"patient-info-value\" style=\"white-space: nowrap;\">01-12-2026</span>"));
assert.ok(html.includes("Report Date:</span> <span class=\"patient-info-value\" style=\"white-space: nowrap;\">01-12-2026</span>"));
assert.ok(html.includes("Sample Drawn By:</span> <span class=\"patient-info-value\">Medoraa Labs</span>"));
assert.ok(html.includes("Sample Type:</span> <span class=\"patient-info-value\">Na-ci-Blood</span>"));
assert.ok(html.includes("Sample ID:</span> <span class=\"patient-info-value\" style=\"white-space: nowrap;\">26120116305</span>"));
assert.ok(html.includes("align-items: flex-end;") && html.includes("text-align: right;"), "Signature section should be right-aligned");
assert.ok(html.includes('<div class="sig-role">Biochemist</div>'), "Designation should be Biochemist");
assert.ok(!html.includes("Biochemist &amp; Pathologist"), "Old Pathologist title should not appear");
assert.ok(html.includes('<td class="result-val">105</td>'), "Single parameter observed value should not include unit");
assert.ok(html.includes('<td class="result-val">150</td>'), "Dynamic parameter observed value should not include unit");
assert.ok(html.includes('<td class="result-val">30</td>'), "Calculated output observed value should not include unit");
assert.ok(!html.includes("#312e81"), "Calculated test row should not have indigo highlight");
assert.ok(html.includes("padding: 0 17mm;"), "Report content should align with letterhead 17mm left and right margins");
assert.ok(html.includes("text-align: center;") && html.includes("text-decoration: underline;"), "Main category heading should be centered and underlined");
assert.ok(html.includes('class="test-subheading"') && html.includes('>Lipid Profile</div>'), "Test name second heading should render under main category heading");
assert.ok(html.includes(".test-subheading {") && html.includes("text-align: left;"), "Second heading should be left aligned");
assert.ok(html.includes('text-align: center;">Observed Value</th>'), "Observed Value header should be centered");
assert.ok(html.includes(".results-table td.result-val") && html.includes("text-align: center;"), "Observed Value cells should be centered");
assert.ok(html.includes("background: #f8fafc;"), "Table header row should have light #f8fafc background");
assert.ok(!html.includes("Na-ci-Blood | Test Method :-"), "Container should not appear beside Test Method");
assert.ok(html.includes('<div class="test-method-line">Test Method :-'), "Test Method line should render without container prefix");

console.log("PATHOLOGY REPORT HEADER & SIGNATURE VERIFICATION PASSED!");
