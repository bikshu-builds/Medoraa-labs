const assert = require("assert");
const { buildPathologyReportHTML, getBrowser } = require("../backend/services/pdfGenerator");

async function run() {
  const lftParams = [
    "Bilirubin-Total",
    "Bilirubin- Direct",
    "SGOT (AST)",
    "SGPT",
    "ALP",
    "Total Proteins",
    "Albumin-Serum",
    "globulin",
    "Bilirubin-Indirect",
    "ag/ratio"
  ].map((n, i) => ({
    key: "p" + i,
    name: n,
    unit: "mg/dl",
    referenceRange: i === 0 ? "0.5-1.1 mg/dl" : "-"
  }));

  const lftVals = {};
  lftParams.forEach((p, i) => {
    lftVals[p.key] = String(((i + 1) * 0.5).toFixed(1));
  });

  const lipidParams = [
    "Triglycerides",
    "Cholesterol-Total",
    "HDL-Cholesterol",
    "VLDL",
    "LDL"
  ].map((n, i) => ({ key: "l" + i, name: n, unit: "mg/dl", referenceRange: "10-100 mg/dl" }));
  const lipidVals = {};
  lipidParams.forEach((p, i) => { lipidVals[p.key] = String((i + 1) * 20); });

  const recordData = {
    registrationNumber: "REG-20261203-0006",
    patientName: "patient",
    age: { value: 46, type: "Years" },
    gender: "Male",
    referredBy: "Dr.Harinath Garu.,MBBS,MD,GEN.,",
    sampleDrawnBy: "Medoraa Labs",
    registrationDate: "03-12-2026",
    authorizedAt: "3/12/2026 05:30 PM",
    testResults: [
      { testId: "t1", testName: "Sodium", category: "BIOCHEMISTRY", resultValue: "140", referenceRange: "135-145 mEq/L" },
      { testId: "t2", testName: "Potassium", category: "BIOCHEMISTRY", resultValue: "4.2", referenceRange: "3.5-5.1 mEq/L" },
      { testId: "t3", testName: "Iron", category: "BIOCHEMISTRY", resultValue: "50.2", referenceRange: "Males: 59-158 ug/dL; Females: 37-145 ug/dL." },
      {
        testId: "t4",
        testName: "LIPID PROFILE",
        category: "BIOCHEMISTRY",
        method: "Enzyme Kinetic Assay",
        resultValue: "Entered",
        inputValues: lipidVals,
        configSnapshot: { parameters: lipidParams }
      },
      {
        testId: "t5",
        testName: "LFT-LARGE (BILIRUBIN-TOTAL, DIRECT, INDIRECT, SGOT, SGPT, ALP, AG RATIO)",
        category: "BIOCHEMISTRY",
        method: "Enzyme Kinetic Assay",
        resultValue: "Entered",
        inputValues: lftVals,
        configSnapshot: { parameters: lftParams }
      },
      (() => {
        const cbcParams = Array.from({ length: 24 }, (_, i) => ({
          key: "cbc" + i,
          name: `CBC Parameter ${i + 1}`,
          unit: "g/dL",
          referenceRange: i % 3 === 0 ? "Males: 13.0-18.0; Females: 11.6-16.0" : "10 - 50"
        }));
        const cbcVals = {};
        cbcParams.forEach((p, i) => { cbcVals[p.key] = String(10 + i); });
        return {
          testId: "t6",
          testName: "COMPLETE BLOOD PICTURE (CBP)",
          category: "HEMATOLOGY",
          method: "Automated Hematology Analyzer",
          resultValue: "Entered",
          inputValues: cbcVals,
          configSnapshot: { parameters: cbcParams }
        };
      })()
    ]
  };

  const b = await getBrowser();
  const p = await b.newPage();
  await p.setViewport({ width: 794, height: 1123 });

  for (const forPdf of [false, true]) {
    const html = buildPathologyReportHTML(recordData, { includeHeaderFooter: true, forPdf });
    await p.setContent(html, { waitUntil: "domcontentloaded" });

    const checks = await p.evaluate(() => {
      const pages = Array.from(document.querySelectorAll(".report-page"));
      return pages.map((pg, idx) => {
        const sig = pg.querySelector(".signature-section");
        const footer = pg.querySelector(".report-page-footer-banner, .letterhead-clearance-bottom");
        const sigBottom = sig ? sig.getBoundingClientRect().bottom : 0;
        const footerTop = footer ? footer.getBoundingClientRect().top : 0;
        return { page: idx + 1, sigBottom, footerTop, gap: footerTop - sigBottom };
      });
    });

    console.log(`OVERLAP_CHECKS (forPdf=${forPdf}):`, JSON.stringify(checks));
    assert.ok(checks.length >= 2, `Should split onto at least 2 pages for forPdf=${forPdf}`);
    checks.forEach((c) => {
      assert.ok(c.gap >= 12, `forPdf=${forPdf} Page ${c.page} signature too close/overlapping footer! gap=${c.gap}`);
    });

    if (!forPdf) {
      const pages = await p.$$(".report-page");
      for (let i = 0; i < pages.length; i++) {
        await pages[i].screenshot({ path: `scratch/multipage_p${i + 1}.png` });
      }
    }
  }
  await b.close();
  console.log("MULTIPAGE_FOOTER_CLEARANCE_PASSED");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
