import test from 'node:test';
import assert from 'node:assert/strict';
import { auditBibleCompleteness, type BibleTranslation } from '../data/bibleData';

const sample: BibleTranslation = {
  id: 'SAMPLE',
  name: 'Incomplete sample',
  language: 'English',
  licenseNote: 'Test only',
  books: [
    { name: 'Genesis', testament: 'Old Testament', chapters: [{ chapter: 1, verses: [{ verse: 1, text: 'In the beginning' }, { verse: 2, text: 'The earth' }] }] },
    { name: 'Psalms', testament: 'Old Testament', chapters: [{ chapter: 23, verses: [{ verse: 1, text: 'The Lord' }] }] },
  ],
};

test('Bible completeness audit identifies missing books and chapters', () => {
  const report = auditBibleCompleteness(sample);
  assert.equal(report.totalBooks, 66);
  assert.equal(report.presentBooks, 2);
  assert.ok(report.missingBooks.includes('Exodus'));
  assert.ok(report.missingChapters.includes('Genesis 2'));
  assert.equal(report.isStructurallyComplete, false);
});

test('Bible completeness audit detects gaps in verse numbering', () => {
  const translation: BibleTranslation = {
    ...sample,
    books: [{ name: 'Genesis', testament: 'Old Testament', chapters: [{ chapter: 1, verses: [{ verse: 1, text: 'First' }, { verse: 3, text: 'Third' }] }] }],
  };
  const report = auditBibleCompleteness(translation);
  assert.ok(report.chaptersWithVerseGaps.includes('Genesis 1'));
  assert.equal(report.isStructurallyComplete, false);
});
