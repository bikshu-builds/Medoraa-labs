const assert = require("assert");
const { buildReceiptHTML } = require("../backend/services/pdfGenerator");

const mockRecord = {
  registrationNumber: "26120116305",
  patientName: "Y. Devaki Devi",
  age: { value: 77, type: "Years" },
  gender: "Female",
  mobileNumber: "9876543210",
  referredBy: "Dr A. Purnanand. DM Cardiology",
  sampleDrawnBy: "Medoraa Labs",
  registrationDate: "01-12-2026",
  registrationTime: "10:00 AM",
  tests: [{ _id: "t1", testName: "CBC", category: "HEMATOLOGY", container: "Na-ci-Blood", patientPrice: "400" }],
  subtotal: 400,
  discount: 0,
  totalAmount: 400,
  paidAmount: 400,
  paymentMethod: "Cash"
};

const html = buildReceiptHTML(mockRecord, false, { includeHeaderFooter: true });

assert.ok(html.includes("patient-info-table"), "Receipt should render 3x3 patient-info-table");
assert.ok(html.includes("Patient Name:</span> <span class=\"patient-info-value\">Y. Devaki Devi</span>"));
assert.ok(html.includes("Age:</span> <span class=\"patient-info-value\">77 Years</span>"));
assert.ok(html.includes("Gender:</span> <span class=\"patient-info-value\">Female</span>"));
assert.ok(html.includes("Referred By Dr.:</span> <span class=\"patient-info-value\">Dr A. Purnanand. DM Cardiology</span>"));
assert.ok(html.includes("Sample Date:</span> <span class=\"patient-info-value\" style=\"white-space: nowrap;\">01-12-2026</span>"));
assert.ok(html.includes("Report Date:</span> <span class=\"patient-info-value\" style=\"white-space: nowrap;\">01-12-2026</span>"));
assert.ok(html.includes("Sample Drawn By:</span> <span class=\"patient-info-value\">Medoraa Labs</span>"));
assert.ok(html.includes("Sample Type:</span> <span class=\"patient-info-value\">Na-ci-Blood</span>"));
assert.ok(html.includes("Sample ID:</span> <span class=\"patient-info-value\" style=\"white-space: nowrap;\">26120116305</span>"));
assert.ok(!html.includes("patient-card"), "Old rounded patient-card should be removed from receipt");
assert.ok(html.includes("Total Net Amount:"), "Receipt totals summary should still render");
assert.ok(html.includes("AUTHORIZED SIGNATURE"), "Receipt signatures should still render");
assert.ok(!html.includes("barcode-section"), "Receipt should not render barcode-section");
assert.ok(!html.includes("* 26120116305 *"), "Receipt should not render barcode text");
assert.ok(!html.includes("<svg"), "Receipt should not render Code128 SVG");

console.log("RECEIPT NO BARCODE VERIFICATION PASSED!");
