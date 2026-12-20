import test from 'node:test';
import assert from 'node:assert/strict';
import { exportToDocx, exportToPdf, buildPrintableDocumentHtml, printSecretaryNote } from './exportService';
import type { Church } from '../types/church';

const church = {
  id: 'church-test',
  churchCode: 'CH-GH-00001',
  name: 'Grace Chapel',
  logoUrl: '',
  contactNumber: '0200000000',
  email: '',
  location: 'Kumasi',
  region: 'Ashanti',
  district: 'Kumasi',
  country: 'Ghana',
  denomination: 'Christian',
  foundingDate: '',
  pastorName: 'Pastor Test',
  adminName: 'Admin Test',
  currency: 'GHS',
  welcomeIntro: '',
  requireApprovalForInvites: false,
  version: 1,
  createdAt: '',
  updatedAt: '',
} as Church;

test('PDF export produces a real PDF and uses the Android document bridge', async () => {
  let saved: { base64: string; mime: string; name: string } | null = null;
  (globalThis as any).window = {
    EcclesiaDocuments: {
      saveBase64: (base64: string, mime: string, name: string) => {
        saved = { base64, mime, name };
        return 'SAVED: Downloads/Ecclesia Register/' + name;
      },
    },
  };
  await exportToPdf({
    title: 'Counsel meeting',
    periodLabel: 'General',
    church,
    columns: ['Note Content'],
    rows: [['The meeting started at noon.']],
    fileNameBase: 'secretary-note',
  });
  assert.ok(saved);
  const result = saved as unknown as { base64: string; mime: string; name: string };
  assert.equal(result.mime, 'application/pdf');
  assert.equal(result.name, 'secretary-note.pdf');
  const bytes = Buffer.from(result.base64, 'base64');
  assert.equal(bytes.subarray(0, 5).toString('ascii'), '%PDF-');
});

test('Word export produces a DOCX package with the correct MIME type and extension', async () => {
  let saved: { base64: string; mime: string; name: string } | null = null;
  (globalThis as any).window = {
    EcclesiaDocuments: {
      saveBase64: (base64: string, mime: string, name: string) => {
        saved = { base64, mime, name };
        return 'SAVED: Downloads/Ecclesia Register/' + name;
      },
    },
  };
  await exportToDocx({
    title: 'Counsel meeting',
    periodLabel: 'General',
    church,
    columns: ['Note Content'],
    rows: [['The meeting started at noon.']],
    fileNameBase: 'secretary-note',
  });
  assert.ok(saved);
  const result = saved as unknown as { base64: string; mime: string; name: string };
  assert.equal(result.mime, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(result.name, 'secretary-note.docx');
  assert.equal(Buffer.from(result.base64, 'base64').subarray(0, 2).toString('ascii'), 'PK');
});

test('print document escapes user content and Android print bridge receives a complete document', () => {
  const html = buildPrintableDocumentHtml({
    title: 'Notes <today>',
    church,
    folder: 'General',
    content: 'Text <script>alert(1)</script> & more',
  });
  assert.match(html, /Notes &lt;today&gt;/);
  assert.match(html, /Text &lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; more/);
  assert.doesNotMatch(html, /<script>/);

  let printed: { html: string; name: string } | null = null;
  (globalThis as any).window = {
    EcclesiaDocuments: {
      printHtml: (documentHtml: string, name: string) => {
        printed = { html: documentHtml, name };
        return 'PRINT_REQUESTED';
      },
    },
  };
  printSecretaryNote({ title: 'Counsel meeting', church, folder: 'General', content: 'Meeting notes' });
  assert.ok(printed);
  assert.match((printed as any).html, /Meeting notes/);
  assert.equal((printed as any).name, 'Counsel meeting');
});
