const assert = require("assert");

function calculatePayment(subtotal, discount, rawPaidInput) {
  const finalDiscount = Math.min(subtotal, Math.max(0, discount));
  const totalAmount = Math.max(0, subtotal - finalDiscount);
  
  // Logic updated: If no amount is entered (empty/blank), default to 0 paid so it shows as full DUE
  const finalPaidAmount =
    rawPaidInput && String(rawPaidInput).trim() !== ""
      ? Math.min(totalAmount, Math.max(0, parseFloat(rawPaidInput) || 0))
      : 0;

  const paymentStatus =
    totalAmount === 0
      ? "PAID"
      : finalPaidAmount >= totalAmount
        ? "PAID"
        : finalPaidAmount > 0
          ? "PARTIAL"
          : "PENDING";

  const due = Math.max(0, totalAmount - finalPaidAmount);

  return { totalAmount, finalPaidAmount, paymentStatus, due };
}

console.log("=== Testing Registration Billing & Due Calculation ===");

// Case 1: No amount entered (blank/empty) for total 1000
const test1 = calculatePayment(1000, 0, "");
console.log("Case 1 (Blank input):", test1);
assert.strictEqual(test1.finalPaidAmount, 0, "When blank, paid must be 0");
assert.strictEqual(test1.due, 1000, "When blank, due must be full amount (1000)");
assert.strictEqual(test1.paymentStatus, "PENDING", "When unpaid, status must be PENDING (DUE)");

// Case 2: Partial amount entered (400 out of 1000)
const test2 = calculatePayment(1000, 0, "400");
console.log("Case 2 (Partial input):", test2);
assert.strictEqual(test2.finalPaidAmount, 400);
assert.strictEqual(test2.due, 600, "Due should be 600");
assert.strictEqual(test2.paymentStatus, "PARTIAL");

// Case 3: Full amount entered (1000 out of 1000)
const test3 = calculatePayment(1000, 0, "1000");
console.log("Case 3 (Full payment):", test3);
assert.strictEqual(test3.finalPaidAmount, 1000);
assert.strictEqual(test3.due, 0);
assert.strictEqual(test3.paymentStatus, "PAID");

// Case 4: Zero total amount (free test or 100% discount)
const test4 = calculatePayment(500, 500, "");
console.log("Case 4 (100% discount / free):", test4);
assert.strictEqual(test4.totalAmount, 0);
assert.strictEqual(test4.due, 0);
assert.strictEqual(test4.paymentStatus, "PAID");

console.log("=== ALL TEST CASES PASSED SUCCESSFULLY! ===");
