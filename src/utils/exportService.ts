import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { Church } from '../types/church';

export interface ReportExportOptions {
  title: string;
  periodLabel: string;
  church: Church;
  columns: string[];
  rows: (string | number)[][];
  summaryLines?: string[];
  fileNameBase: string;
  preparedBy?: string;
  includeSignatureBlock?: boolean;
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

function sanitizeFileBase(base: string): string {
  const cleaned = (base || 'church-report').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || 'church-report';
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' | null {
  const lower = dataUrl.slice(0, 40).toLowerCase();
  if (lower.startsWith('data:image/png')) return 'PNG';
  if (lower.startsWith('data:image/jpeg') || lower.startsWith('data:image/jpg')) return 'JPEG';
  if (lower.startsWith('data:image/webp')) return 'WEBP';
  return null;
}

function dataUrlToBytes(dataUrl: string): Uint8Array | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const base64 = dataUrl.slice(commaIdx + 1);
    if (typeof atob === 'function') {
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    return Uint8Array.from(Buffer.from(base64, 'base64'));
  } catch {
    return null;
  }
}

async function resolveLogoDataUrl(logoUrl?: string): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG' | 'WEBP'; bytes: Uint8Array } | null> {
  if (!logoUrl || !logoUrl.trim()) return null;
  const trimmed = logoUrl.trim();
  if (trimmed.startsWith('data:image/')) {
    const format = detectImageFormat(trimmed);
    const bytes = dataUrlToBytes(trimmed);
    if (!format || !bytes) return null;
    return { dataUrl: trimmed, format, bytes };
  }
  // Only fetch same-origin relative assets so offline/privacy boundaries stay intact
  if (typeof fetch === 'function' && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    try {
      const res = await fetch(trimmed);
      if (!res.ok) return null;
      const blob = await res.blob();
      const format: 'PNG' | 'JPEG' | 'WEBP' = blob.type.includes('jpeg') || blob.type.includes('jpg')
        ? 'JPEG'
        : blob.type.includes('webp')
        ? 'WEBP'
        : 'PNG';
      const arrBuf = await blob.arrayBuffer();
      const bytes = new Uint8Array(arrBuf);
      const reader = await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(typeof fr.result === 'string' ? fr.result : '');
        fr.onerror = () => reject(new Error('read failed'));
        fr.readAsDataURL(blob);
      });
      if (!reader.startsWith('data:image/')) return null;
      return { dataUrl: reader, format, bytes };
    } catch {
      return null;
    }
  }
  return null;
}

export function buildCsvContent(opts: ReportExportOptions): string {
  const headerMeta = [
    [`Church: ${opts.church.name} (${opts.church.churchCode})`],
    [`Report: ${opts.title}`],
    [`Period: ${opts.periodLabel}`],
    [`Generated: ${new Date().toLocaleString()}`],
    [],
    opts.columns,
    ...opts.rows,
  ];
  if (opts.summaryLines && opts.summaryLines.length > 0) {
    headerMeta.push([]);
    opts.summaryLines.forEach((line) => headerMeta.push([line]));
  }
  return headerMeta
    .map((row) =>
      row
        .map((cell) => {
          const str = String(cell ?? '');
          // Neutralize spreadsheet formula injection characters when exporting CSV
          const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
          return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
        })
        .join(',')
    )
    .join('\n');
}

export function exportToCsv(opts: ReportExportOptions): void {
  const csvContent = buildCsvContent(opts);
  triggerDownload(
    new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' }),
    `${sanitizeFileBase(opts.fileNameBase)}.csv`
  );
}

export function exportToExcel(opts: ReportExportOptions): void {
  const sheetData = [
    [`${opts.church.name} (${opts.church.churchCode})`],
    [opts.title, `Period: ${opts.periodLabel}`, `Generated: ${new Date().toLocaleDateString()}`],
    [],
    opts.columns,
    ...opts.rows.map((r) =>
      r.map((cell) => {
        if (typeof cell === 'number') return cell;
        const s = String(cell ?? '');
        return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      })
    ),
  ];
  if (opts.summaryLines && opts.summaryLines.length > 0) {
    sheetData.push([]);
    opts.summaryLines.forEach((line) => sheetData.push([line]));
  }
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  ws['!cols'] = opts.columns.map((c) => ({ wch: Math.max(14, Math.min(40, c.length + 6)) }));
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  triggerDownload(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `${sanitizeFileBase(opts.fileNameBase)}.xlsx`
  );
}

export function buildPdfDocument(
  opts: ReportExportOptions,
  logo?: { dataUrl: string; format: 'PNG' | 'JPEG' | 'WEBP' } | null
): jsPDF {
  const orientation = opts.columns.length > 6 ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Official branded header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setFillColor(245, 158, 11);
  doc.rect(0, 28, pageWidth, 1.2, 'F');

  let textX = 14;
  if (logo?.dataUrl) {
    try {
      doc.addImage(logo.dataUrl, logo.format === 'WEBP' ? 'PNG' : logo.format, 14, 5, 18, 18);
      textX = 36;
    } catch {
      // Keep clean text header if embedded logo decoding fails
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(opts.church.name || 'Ecclesia Register', textX, 13);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(226, 232, 240);
  doc.text(
    `${opts.church.location || ''}${opts.church.region ? `, ${opts.church.region}` : ''} · Tel: ${opts.church.contactNumber || 'N/A'}`,
    textX,
    18.5
  );
  doc.setTextColor(251, 191, 36);
  doc.text(`Official Record · Code: ${opts.church.churchCode || 'CHURCH'}`, textX, 23.5);

  // Document title block
  const startY = 39;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(opts.title, 14, startY);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Period: ${opts.periodLabel} · Generated: ${new Date().toLocaleString()}${opts.preparedBy ? ` · Prepared by: ${opts.preparedBy}` : ''}`,
    14,
    startY + 5.5
  );

  // Styled data table
  autoTable(doc, {
    startY: startY + 10,
    head: [opts.columns],
    body: opts.rows.length > 0 ? opts.rows.map((r) => r.map((c) => String(c ?? ''))) : [opts.columns.map(() => '—')],
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      overflow: 'linebreak',
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: 255,
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14, bottom: 22 },
  });

  let cursorY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 8 : startY + 26;

  // Summary box
  if (opts.summaryLines && opts.summaryLines.length > 0) {
    const boxHeight = opts.summaryLines.length * 6 + 6;
    if (cursorY + boxHeight > pageHeight - 28) {
      doc.addPage();
      cursorY = 20;
    }
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(14, cursorY, pageWidth - 28, boxHeight, 2, 2, 'FD');
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'bold');
    opts.summaryLines.forEach((line, idx) => {
      doc.text(line, 18, cursorY + 7 + idx * 5.8);
    });
    cursorY += boxHeight + 10;
  }

  // Optional signature block for formal church records
  if (opts.includeSignatureBlock !== false) {
    if (cursorY + 22 > pageHeight - 18) {
      doc.addPage();
      cursorY = 26;
    }
    doc.setDrawColor(148, 163, 184);
    doc.line(14, cursorY + 12, 74, cursorY + 12);
    doc.line(pageWidth - 74, cursorY + 12, pageWidth - 14, cursorY + 12);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text('Prepared / Recorded By (Signature & Date)', 14, cursorY + 16.5);
    doc.text('Approved By Pastor / Admin (Signature & Date)', pageWidth - 74, cursorY + 16.5);
  }

  // Page numbering footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, pageHeight - 12, pageWidth - 14, pageHeight - 12);
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`${opts.church.name} · Generated via Ecclesia Register`, 14, pageHeight - 7.5);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - 14, pageHeight - 7.5, { align: 'right' });
  }

  return doc;
}

export async function exportToPdf(opts: ReportExportOptions): Promise<void> {
  const logo = await resolveLogoDataUrl(opts.church.logoUrl);
  const doc = buildPdfDocument(opts, logo);
  doc.save(`${sanitizeFileBase(opts.fileNameBase)}.pdf`);
}

export function buildDocxDocument(
  opts: ReportExportOptions,
  logo?: { bytes: Uint8Array; format: 'PNG' | 'JPEG' | 'WEBP' } | null
): Document {
  const headerCells = opts.columns.map(
    (col) =>
      new TableCell({
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: '0F172A' },
        margins: { top: 100, bottom: 100, left: 120, right: 120 },
        children: [
          new Paragraph({
            children: [new TextRun({ text: col, bold: true, size: 19, color: 'FFFFFF' })],
          }),
        ],
      })
  );

  const safeRows = opts.rows.length > 0 ? opts.rows : [opts.columns.map(() => '—')];
  const bodyRows = safeRows.map(
    (row, rIdx) =>
      new TableRow({
        children: row.map(
          (cell) =>
            new TableCell({
              shading: rIdx % 2 === 1 ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' } : undefined,
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                new Paragraph({
                  children: [new TextRun({ text: String(cell ?? ''), size: 18, color: '0F172A' })],
                }),
              ],
            })
        ),
      })
  );

  const topChildren: Paragraph[] = [];
  if (logo?.bytes && logo.format !== 'WEBP') {
    try {
      topChildren.push(
        new Paragraph({
          children: [
            new ImageRun({
              type: logo.format === 'JPEG' ? 'jpg' : 'png',
              data: logo.bytes,
              transformation: { width: 56, height: 56 },
            }),
          ],
          spacing: { after: 120 },
        })
      );
    } catch {
      // ignore invalid image bytes
    }
  }

  topChildren.push(
    new Paragraph({
      text: opts.church.name || 'Ecclesia Register',
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 60 },
    }),
    new Paragraph({
      border: { bottom: { color: 'D97706', space: 4, style: BorderStyle.SINGLE, size: 12 } },
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: `${opts.church.location || ''}${opts.church.region ? `, ${opts.church.region}` : ''} · Tel: ${opts.church.contactNumber || 'N/A'} · Code: ${opts.church.churchCode || 'CHURCH'}`,
          size: 18,
          color: '64748B',
        }),
      ],
    }),
    new Paragraph({
      text: opts.title,
      heading: HeadingLevel.HEADING_2,
      spacing: { after: 80 },
    }),
    new Paragraph({
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: `Reporting Period: ${opts.periodLabel}  |  Generated: ${new Date().toLocaleString()}${opts.preparedBy ? `  |  Prepared By: ${opts.preparedBy}` : ''}`,
          size: 18,
          color: '475569',
        }),
      ],
    })
  );

  const trailingChildren: Paragraph[] = [];
  if (opts.summaryLines && opts.summaryLines.length > 0) {
    trailingChildren.push(new Paragraph({ text: '', spacing: { before: 160 } }));
    opts.summaryLines.forEach((line) => {
      trailingChildren.push(
        new Paragraph({
          spacing: { after: 60 },
          children: [new TextRun({ text: line, bold: true, size: 20, color: '0F172A' })],
        })
      );
    });
  }

  if (opts.includeSignatureBlock !== false) {
    trailingChildren.push(
      new Paragraph({ text: '', spacing: { before: 400 } }),
      new Paragraph({
        children: [
          new TextRun({ text: 'Prepared By: ____________________________        ', size: 18, color: '475569' }),
          new TextRun({ text: 'Approved By: ____________________________', size: 18, color: '475569' }),
        ],
      })
    );
  }

  return new Document({
    creator: opts.church.name || 'Ecclesia Register',
    title: opts.title,
    description: `${opts.title} (${opts.periodLabel})`,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 900, right: 900, bottom: 900, left: 900 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: `${opts.church.name} · Official Document`, size: 16, color: '94A3B8' }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: 'Page ', size: 16, color: '64748B' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '64748B' }),
                  new TextRun({ text: ' of ', size: 16, color: '64748B' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '64748B' }),
                ],
              }),
            ],
          }),
        },
        children: [
          ...topChildren,
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [new TableRow({ children: headerCells, tableHeader: true }), ...bodyRows],
          }),
          ...trailingChildren,
        ],
      },
    ],
  });
}

export async function exportToDocx(opts: ReportExportOptions): Promise<void> {
  const logo = await resolveLogoDataUrl(opts.church.logoUrl);
  const doc = buildDocxDocument(opts, logo);
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${sanitizeFileBase(opts.fileNameBase)}.docx`);
}
