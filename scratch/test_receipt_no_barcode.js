const assert = require("assert");
const { buildReceiptHTML } = require("../backend/services/pdfGenerator");

const mockRecord = {
  registrationNumber: "REG-20261202-0001",
  patientName: "John Doe",
  age: { value: 35, type: "Years" },
  gender: "Male",
  mobileNumber: "9876543210",
  referredBy: "Self",
  registrationDate: "02-12-2026",
  registrationTime: "10:00 AM",
  tests: [{ _id: "t1", testName: "CBC", category: "HEMATOLOGY", patientPrice: "400" }],
  subtotal: 400,
  discount: 0,
  totalAmount: 400,
  paidAmount: 400,
  paymentMethod: "Cash"
};

const html = buildReceiptHTML(mockRecord, false, { includeHeaderFooter: true });

assert.ok(html.includes("Total Net Amount:"), "Receipt totals summary should still render");
assert.ok(html.includes("AUTHORIZED SIGNATURE"), "Receipt signatures should still render");
assert.ok(!html.includes("barcode-section"), "Receipt should not render barcode-section");
assert.ok(!html.includes("* REG-20261202-0001 *"), "Receipt should not render barcode text");
assert.ok(!html.includes("<svg"), "Receipt should not render Code128 SVG");

console.log("RECEIPT NO BARCODE VERIFICATION PASSED!");
