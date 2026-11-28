const fs = require('fs');
const path = require('path');
const { PDFDocument } = require(path.resolve('backend/node_modules/pdf-lib'));

async function inspect() {
  const filePath = path.resolve('backend/public/medoraa_labs_perfect_a4_full_bleed.pdf');
  console.log('File path:', filePath);
  console.log('Exists:', fs.existsSync(filePath));
  
  const stat = fs.statSync(filePath);
  console.log('File size:', (stat.size / 1024).toFixed(1), 'KB (' + stat.size + ' bytes)');

  const bytes = fs.readFileSync(filePath);
  const doc = await PDFDocument.load(bytes);
  console.log('Page count:', doc.getPageCount());
  
  const page = doc.getPage(0);
  const width = page.getWidth();
  const height = page.getHeight();
  console.log(`Page dimensions: ${width} x ${height} points`);
  console.log(`In millimeters: ${(width * 25.4 / 72).toFixed(2)} mm x ${(height * 25.4 / 72).toFixed(2)} mm`);
  
  // Standard A4 is 210mm x 297mm (595.276 x 841.890 points)
  const isA4Width = Math.abs(width - 595.276) < 1;
  const isA4Height = Math.abs(height - 841.890) < 1;
  console.log('Is exact A4:', isA4Width && isA4Height);
}

inspect().catch(console.error);
