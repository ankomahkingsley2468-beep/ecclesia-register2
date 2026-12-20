import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, HeadingLevel, WidthType } from 'docx';
import type { Church } from '../types/church';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

declare global {
  interface Window {
    EcclesiaDocuments?: {
      saveBase64: (base64Data: string, mimeType: string, fileName: string) => string;
      printHtml: (html: string, jobName: string) => string;
    };
  }
}

export interface ReportExportOptions {
  title: string;
  periodLabel: string;
  church: Church;
  columns: string[];
  rows: (string | number)[][];
  summaryLines?: string[];
  fileNameBase: string;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

async function saveOrDownload(blob: Blob, filename: string, mimeType: string): Promise<void> {
  if (blob.size === 0) throw new Error('The exported document is empty.');
  const nativeBridge = typeof window !== 'undefined' ? window.EcclesiaDocuments : undefined;
  if (nativeBridge?.saveBase64) {
    const result = nativeBridge.saveBase64(toBase64(await blob.arrayBuffer()), mimeType, filename);
    if (result.startsWith('ERROR:')) throw new Error(result.slice(6).trim());
    if (!result.startsWith('SAVED:')) throw new Error('Android did not confirm that the document was saved.');
    return;
  }
  triggerDownload(blob, filename);
}

export function exportToCsv(opts: ReportExportOptions): void {
  const headerMeta = [
    [`Church: ${opts.church.name} (${opts.church.churchCode})`],
    [`Report: ${opts.title}`],
    [`Period: ${opts.periodLabel}`],
    [`Generated: ${new Date().toLocaleString()}`],
    [],
    opts.columns,
    ...opts.rows,
  ];
  const csvContent = headerMeta
    .map((row) =>
      row
        .map((cell) => {
          const str = String(cell ?? '');
          return /[",\\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
        })
        .join(',')
    )
    .join('\\n');
  triggerDownload(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), `${opts.fileNameBase}.csv`);
}

export function exportToExcel(opts: ReportExportOptions): void {
  const sheetData = [
    [`${opts.church.name} (${opts.church.churchCode})`],
    [opts.title, `Period: ${opts.periodLabel}`, `Generated: ${new Date().toLocaleDateString()}`],
    [],
    opts.columns,
    ...opts.rows,
  ];
  if (opts.summaryLines && opts.summaryLines.length > 0) {
    sheetData.push([]);
    opts.summaryLines.forEach((line) => sheetData.push([line]));
  }
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  triggerDownload(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `${opts.fileNameBase}.xlsx`
  );
}

export async function exportToPdf(opts: ReportExportOptions): Promise<void> {
  const doc = new jsPDF({ orientation: opts.columns.length > 6 ? 'landscape' : 'portrait' });
  let startY = 18;

  if (opts.church.logoUrl && opts.church.logoUrl.startsWith('data:image/')) {
    try {
      doc.addImage(opts.church.logoUrl, 'PNG', 14, 10, 18, 18);
    } catch {
      // Ignore invalid image format
    }
  }

  const textX = opts.church.logoUrl && opts.church.logoUrl.startsWith('data:image/') ? 36 : 14;
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(opts.church.name, textX, 17);
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`${opts.church.location}, ${opts.church.region} · ${opts.church.contactNumber}`, textX, 23);

  startY = 34;
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(opts.title, 14, startY);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Period: ${opts.periodLabel} · Generated: ${new Date().toLocaleString()}`, 14, startY + 6);

  autoTable(doc, {
    startY: startY + 11,
    head: [opts.columns],
    body: opts.rows.map((r) => r.map((c) => String(c ?? ''))),
    styles: { fontSize: 8.5, cellPadding: 2.5, overflow: 'linebreak' },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  if (opts.summaryLines && opts.summaryLines.length > 0) {
    const finalY = (doc as any).lastAutoTable?.finalY || startY + 30;
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    opts.summaryLines.forEach((line, idx) => {
      doc.text(line, 14, finalY + 8 + idx * 5.5);
    });
  }

  await saveOrDownload(doc.output('blob'), `${opts.fileNameBase}.pdf`, 'application/pdf');
}

export async function exportToDocx(opts: ReportExportOptions): Promise<void> {
  const headerCells = opts.columns.map(
    (col) =>
      new TableCell({
        children: [new Paragraph({ children: [new TextRun({ text: col, bold: true, size: 18 })] })],
      })
  );
  const bodyRows = opts.rows.map(
    (row) =>
      new TableRow({
        children: row.map(
          (cell) =>
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: String(cell ?? ''), size: 18 })] })],
            })
        ),
      })
  );

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: opts.church.name, heading: HeadingLevel.HEADING_1 }),
          new Paragraph({
            children: [
              new TextRun({
                text: `${opts.church.location} · ${opts.church.contactNumber} · Code: ${opts.church.churchCode}`,
                size: 18,
                color: '64748B',
              }),
            ],
          }),
          new Paragraph({ text: opts.title, heading: HeadingLevel.HEADING_2 }),
          new Paragraph({
            children: [
              new TextRun({
                text: `Reporting Period: ${opts.periodLabel} | Generated: ${new Date().toLocaleString()}`,
                size: 18,
              }),
            ],
          }),
          new Paragraph({ text: '' }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [new TableRow({ children: headerCells }), ...bodyRows],
          }),
          ...(opts.summaryLines || []).map(
            (line) => new Paragraph({ children: [new TextRun({ text: line, bold: true, size: 20 })] })
          ),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  await saveOrDownload(blob, `${opts.fileNameBase}.docx`, DOCX_MIME);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);
}

export function buildPrintableDocumentHtml(opts: {
  title: string;
  church: Church;
  folder: string;
  content: string;
}): string {
  const churchName = escapeHtml(opts.church.name || 'Ecclesia Register');
  const title = escapeHtml(opts.title || 'Secretary Note');
  const location = escapeHtml([opts.church.location, opts.church.region].filter(Boolean).join(', '));
  const folder = escapeHtml(opts.folder || 'General');
  const content = escapeHtml(opts.content || '');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>
    @page{size:A4;margin:18mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#172033;font-size:12pt;line-height:1.55}
    header{border-bottom:2px solid #172033;padding-bottom:12px;margin-bottom:22px}h1{font-size:18pt;margin:0 0 4px}
    h2{font-size:15pt;margin:0 0 8px}.meta{color:#64748b;font-size:9pt}.content{white-space:pre-wrap;overflow-wrap:anywhere;margin-top:20px}
    @media screen{body{max-width:800px;margin:24px auto;padding:24px}}
  </style></head><body><header><h1>${churchName}</h1><div class="meta">${location}</div></header><h2>${title}</h2><div class="meta">${folder} · ${escapeHtml(new Date().toLocaleString())}</div><main class="content">${content}</main></body></html>`;
}

export function printSecretaryNote(opts: {
  title: string;
  church: Church;
  folder: string;
  content: string;
}): void {
  const html = buildPrintableDocumentHtml(opts);
  const nativeBridge = typeof window !== 'undefined' ? window.EcclesiaDocuments : undefined;
  if (nativeBridge?.printHtml) {
    const result = nativeBridge.printHtml(html, opts.title || 'Secretary Note');
    if (result.startsWith('ERROR:')) throw new Error(result.slice(6).trim());
    return;
  }

  const frame = document.createElement('iframe');
  frame.title = 'Secretary note print preview';
  frame.style.position = 'fixed';
  frame.style.right = '0';
  frame.style.bottom = '0';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  document.body.appendChild(frame);
  const printWindow = frame.contentWindow;
  if (!printWindow) {
    frame.remove();
    throw new Error('The print preview could not be opened.');
  }
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  frame.onload = () => {
    printWindow.focus();
    printWindow.print();
    window.setTimeout(() => frame.remove(), 1000);
  };
}
