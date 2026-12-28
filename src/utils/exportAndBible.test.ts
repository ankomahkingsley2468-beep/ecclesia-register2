import test from 'node:test';
import assert from 'node:assert/strict';
import { Packer } from 'docx';
import { buildCsvContent, buildDocxDocument, buildPdfDocument } from './exportService';
import {
  BIBLE_FONT_OPTIONS,
  BIBLE_GRADIENT_PRESETS,
  BIBLE_SOLID_THEMES,
  BIBLE_WALLPAPERS,
  DEFAULT_BIBLE_APPEARANCE,
  resolveBibleReaderStyle,
  sanitizeBibleAppearance,
} from '../data/bibleThemes';
import { sanitizeImportedTranslation } from '../data/biblePlans';
import type { Church } from '../types/church';

const TEST_CHURCH: Church = {
  id: 'ch_test',
  churchCode: 'CH-GH-9999',
  name: 'Grace Chapel International',
  logoUrl: '',
  contactNumber: '+233 24 000 0000',
  email: 'info@grace.org',
  location: 'Airport Residential',
  region: 'Greater Accra',
  district: 'Accra Metro',
  country: 'Ghana',
  denomination: 'Charismatic',
  foundingDate: '2011-03-14',
  pastorName: 'Rev. Boateng',
  adminName: 'Akosua Mensah',
  currency: 'GHS',
  requireApprovalForInvites: true,
  welcomeIntro: 'Welcome',
  version: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

test('exportService produces genuine PDF with %PDF- magic header and embedded metadata', () => {
  const doc = buildPdfDocument({
    title: 'Monthly Financial Statement',
    periodLabel: 'December 2026',
    church: TEST_CHURCH,
    columns: ['Date', 'Category', 'Amount'],
    rows: [
      ['2026-12-07', 'Tithes', 'GHS 1,200.00'],
      ['2026-12-14', 'Offering', 'GHS 850.00'],
    ],
    summaryLines: ['Total Income: GHS 2,050.00'],
    fileNameBase: 'test-finance',
  });
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  const header = Buffer.from(bytes.slice(0, 5)).toString('ascii');
  assert.equal(header, '%PDF-');
  assert.ok(bytes.byteLength > 1500, 'PDF should contain substantive formatted content');
  assert.equal(doc.getNumberOfPages(), 1);
});

test('exportService produces valid DOCX OOXML ZIP archive with PK signature', async () => {
  const doc = buildDocxDocument({
    title: 'Council Meeting Minutes',
    periodLabel: '2026-12-18',
    church: TEST_CHURCH,
    columns: ['Section', 'Details'],
    rows: [
      ['Venue', 'Main Sanctuary'],
      ['Decisions', 'Approved outreach budget'],
    ],
    summaryLines: ['Status: Approved'],
    fileNameBase: 'test-minutes',
  });
  const buf = await Packer.toBuffer(doc);
  assert.equal(buf[0], 0x50, 'DOCX must start with ZIP signature P');
  assert.equal(buf[1], 0x4b, 'DOCX must start with ZIP signature K');
  assert.ok(buf.byteLength > 2000, 'DOCX buffer should be non-trivial OOXML package');
});

test('exportService buildCsvContent neutralizes formula injection and escapes quotes', () => {
  const csv = buildCsvContent({
    title: 'Member Export',
    periodLabel: 'All',
    church: TEST_CHURCH,
    columns: ['Name', 'Notes'],
    rows: [
      ['=CMD|calc!A0', 'Said "Amen"'],
      ['+1234', 'Normal, note'],
    ],
    fileNameBase: 'members',
  });
  assert.ok(csv.includes("'=CMD|calc!A0"), 'Should prefix dangerous leading = with quote');
  assert.ok(csv.includes("'+1234"), 'Should prefix leading + with quote');
  assert.ok(csv.includes('"Said ""Amen"""'), 'Should escape embedded quotes per RFC 4180');
});

test('Bible themes system ships 12+ solid themes, gradients, Christian wallpapers, and 20+ fonts', () => {
  assert.ok(BIBLE_SOLID_THEMES.length >= 12, `Expected >= 12 solid themes, got ${BIBLE_SOLID_THEMES.length}`);
  assert.ok(BIBLE_GRADIENT_PRESETS.length >= 6, `Expected >= 6 gradient presets, got ${BIBLE_GRADIENT_PRESETS.length}`);
  assert.ok(BIBLE_WALLPAPERS.length >= 5, `Expected >= 5 wallpapers, got ${BIBLE_WALLPAPERS.length}`);
  assert.ok(BIBLE_FONT_OPTIONS.length >= 20, `Expected >= 20 fonts, got ${BIBLE_FONT_OPTIONS.length}`);
});

test('sanitizeBibleAppearance safely recovers from corrupt settings objects', () => {
  const recovered = sanitizeBibleAppearance({
    backgroundMode: 'invalid-mode',
    solidThemeId: 'nonexistent',
    fontSize: 999,
    backgroundOpacity: -5,
    customGradientFrom: 'not-a-hex',
  });
  assert.equal(recovered.backgroundMode, DEFAULT_BIBLE_APPEARANCE.backgroundMode);
  assert.equal(recovered.solidThemeId, DEFAULT_BIBLE_APPEARANCE.solidThemeId);
  assert.equal(recovered.fontSize, 32);
  assert.equal(recovered.backgroundOpacity, 0.1);
  assert.equal(recovered.customGradientFrom, DEFAULT_BIBLE_APPEARANCE.customGradientFrom);

  const style = resolveBibleReaderStyle(recovered);
  assert.ok(style.fontFamily.length > 0);
  assert.ok(style.textColor.startsWith('#'));
});

test('sanitizeImportedTranslation rejects malformed Bible JSON and keeps valid imports', () => {
  assert.equal(sanitizeImportedTranslation(null), null);
  assert.equal(sanitizeImportedTranslation({ id: 'BAD', name: 'Bad', books: [] }), null);
  assert.equal(
    sanitizeImportedTranslation({ id: 'EMPTY', name: 'Empty', books: [{ name: 'Psalms', chapters: [] }] }),
    null
  );

  const valid = sanitizeImportedTranslation({
    id: 'CUSTOM_TEST',
    name: 'Custom Test Edition',
    language: 'English',
    books: [
      {
        name: 'Psalms',
        testament: 'Old Testament',
        chapters: [{ chapter: 23, verses: [{ verse: 1, text: 'The Lord is my shepherd.' }] }],
      },
    ],
  });
  assert.ok(valid !== null);
  assert.equal(valid.books[0].chapters[0].verses[0].text, 'The Lord is my shepherd.');
});
