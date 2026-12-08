import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, HeadingLevel, WidthType } from 'docx';
import type { Church } from '../types/church';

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
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
          return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
        })
        .join(',')
    )
    .join('\n');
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

export function exportToPdf(opts: ReportExportOptions): void {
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
    styles: { fontSize: 8.5, cellPadding: 2.5 },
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

  doc.save(`${opts.fileNameBase}.pdf`);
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
  triggerDownload(blob, `${opts.fileNameBase}.docx`);
}
