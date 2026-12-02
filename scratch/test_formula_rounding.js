const assert = require("assert");
const { evaluateFormulaChain, validateFormulaChain } = require("../backend/utils/formulaParser");

const formulas = [
  { outputKey: "vldl", outputName: "VLDL", unit: "-", expression: "triglycerides / 5" },
  { outputKey: "cholRatio", outputName: "Chol/HDL", unit: "-", expression: "total / hdl" },
  { outputKey: "ldlNeg", outputName: "LDL Neg", unit: "-", expression: "hdl + vldl - total" },
  { outputKey: "ldlRatioNeg", outputName: "LDL/HDL Neg", unit: "-", expression: "ldlNeg / hdl" },
  { outputKey: "roundDown", outputName: "Round Down", unit: "-", expression: "a" },
  { outputKey: "roundUp", outputName: "Round Up", unit: "-", expression: "b" },
  { outputKey: "negRoundUp", outputName: "Neg Round Up", unit: "-", expression: "-c" },
  { outputKey: "normalSub", outputName: "Normal Sub", unit: "-", expression: "total - hdl - vldl" }
];

const val = validateFormulaChain(formulas, ["triglycerides", "total", "hdl", "a", "b", "c"]);
assert.ok(val.isValid, val.error);

const res = evaluateFormulaChain(
  formulas,
  { triglycerides: 210, total: 188, hdl: 45, a: 2.244, b: 2.277, c: 2.277 },
  val.executionOrder
);

assert.strictEqual(res.outputs.vldl.value, 42);
assert.strictEqual(res.outputs.cholRatio.value, 4.2);
assert.strictEqual(res.outputs.ldlNeg.value, 101);
assert.strictEqual(res.outputs.ldlRatioNeg.value, 2.2);
assert.strictEqual(res.outputs.roundDown.value, 2.2);
assert.strictEqual(res.outputs.roundUp.value, 2.3);
assert.strictEqual(res.outputs.negRoundUp.value, 2.3);
assert.strictEqual(res.outputs.normalSub.value, 101);

console.log("ALL FORMULA ROUNDING & NON-NEGATIVE ASSERTIONS PASSED!");
