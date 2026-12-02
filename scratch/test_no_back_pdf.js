const assert = require("assert");
const { PDFDocument, PDFName } = require("../backend/node_modules/pdf-lib");
const { attachLetterheadAndDuplex, attachDuplexBackside } = require("../backend/services/pdfDuplexMerger");

async function run() {
  // Create a 2-page dummy report PDF with actual content
  const doc = await PDFDocument.create();
  const p1 = doc.addPage([595.28, 841.89]);
  p1.drawText("Page 1", { x: 50, y: 700, size: 12 });
  const p2 = doc.addPage([595.28, 841.89]);
  p2.drawText("Page 2", { x: 50, y: 700, size: 12 });
  const twoPageBytes = await doc.save();

  // 1. With letterhead + duplex=false (new pathology report default)
  const timing1 = { duplexRan: null, pageCount: null };
  const mergedNoDuplex = await attachLetterheadAndDuplex(twoPageBytes, { duplex: false, _timing: timing1 });
  const loaded1 = await PDFDocument.load(mergedNoDuplex);
  assert.strictEqual(loaded1.getPageCount(), 2, "Letterhead PDF with duplex=false should keep 2 pages (no back.pdf)");
  assert.strictEqual(timing1.duplexRan, false);
  const vp1 = loaded1.catalog.get(PDFName.of("ViewerPreferences"));
  assert.strictEqual(vp1.get(PDFName.of("Duplex")), undefined, "ViewerPreferences should not set Duplex when back.pdf is omitted");

  // 2. Without letterhead + duplex=false (no-header pathology report default)
  const timing2 = { duplexRan: null, pageCount: null };
  const plainNoDuplex = await attachDuplexBackside(twoPageBytes, { duplex: false, _timing: timing2 });
  const loaded2 = await PDFDocument.load(plainNoDuplex);
  assert.strictEqual(loaded2.getPageCount(), 2, "Plain PDF with duplex=false should keep 2 pages (no back.pdf)");
  assert.strictEqual(timing2.duplexRan, false);

  // 3. Receipts / explicit duplex=true still attach back.pdf if available
  const timing3 = { duplexRan: null, pageCount: null };
  const mergedWithDuplex = await attachLetterheadAndDuplex(twoPageBytes, { duplex: true, _timing: timing3 });
  const loaded3 = await PDFDocument.load(mergedWithDuplex);
  assert.strictEqual(loaded3.getPageCount(), 4, "Explicit duplex=true should still interleave back.pdf -> 4 pages");
  assert.strictEqual(timing3.duplexRan, true);

  console.log("NO BACK.PDF REPORT VERIFICATION PASSED!");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
