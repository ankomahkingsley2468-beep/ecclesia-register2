import type { BibleTranslation } from './bibleData';

export interface ReadingPlanDay {
  day: number;
  title: string;
  book: string;
  chapter: number;
  reflection: string;
}

export interface BibleReadingPlan {
  id: string;
  name: string;
  durationLabel: string;
  description: string;
  days: ReadingPlanDay[];
}

export const BIBLE_READING_PLANS: BibleReadingPlan[] = [
  {
    id: 'psalms_comfort',
    name: 'Psalms of Comfort & Peace',
    durationLabel: '5 Days',
    description: 'Anchor your mornings in God’s refuge, guidance, and faithful care.',
    days: [
      { day: 1, title: 'The Blessed Way', book: 'Psalms', chapter: 1, reflection: 'Where can you delight more deeply in Scripture today?' },
      { day: 2, title: 'The Lord My Shepherd', book: 'Psalms', chapter: 23, reflection: 'Rest in the assurance that God leads and restores your soul.' },
      { day: 3, title: 'Stillness in Trouble', book: 'Psalms', chapter: 46, reflection: 'Bring one anxious concern before God and practice stillness.' },
      { day: 4, title: 'Under His Wings', book: 'Psalms', chapter: 91, reflection: 'Declare God as your refuge over your household and church.' },
      { day: 5, title: 'Help from the Lord', book: 'Psalms', chapter: 121, reflection: 'Thank the Lord who keeps your going out and coming in.' },
    ],
  },
  {
    id: 'foundations_faith',
    name: 'Foundations of Faith',
    durationLabel: '5 Days',
    description: 'Essential passages tracing creation, redemption, peace, and persevering faith.',
    days: [
      { day: 1, title: 'In the Beginning', book: 'Genesis', chapter: 1, reflection: 'Reflect on God speaking light into formless places.' },
      { day: 2, title: 'The Word Made Flesh', book: 'John', chapter: 1, reflection: 'Praise Christ, full of grace and truth.' },
      { day: 3, title: 'Love That Saves', book: 'John', chapter: 3, reflection: 'Who needs to hear the hope of John 3:16 this week?' },
      { day: 4, title: 'More Than Conquerors', book: 'Romans', chapter: 8, reflection: 'Entrust a difficult season to God’s faithful purpose.' },
      { day: 5, title: 'Living by Faith', book: 'Hebrews', chapter: 11, reflection: 'Name one step of obedience you will take in faith.' },
    ],
  },
  {
    id: 'wisdom_prayer',
    name: 'Wisdom, Love & Strength',
    durationLabel: '5 Days',
    description: 'Practical guidance for Christian leadership, unity, and prayerful living.',
    days: [
      { day: 1, title: 'Trust & Direction', book: 'Proverbs', chapter: 3, reflection: 'Submit today’s major decision to the Lord.' },
      { day: 2, title: 'Renewed Strength', book: 'Isaiah', chapter: 40, reflection: 'Wait patiently upon the Lord for fresh endurance.' },
      { day: 3, title: 'The Beatitudes', book: 'Matthew', chapter: 5, reflection: 'Practice peacemaking and quiet light in your community.' },
      { day: 4, title: 'The Way of Love', book: '1 Corinthians', chapter: 13, reflection: 'Choose one expression of patience and kindness today.' },
      { day: 5, title: 'Peace That Guards', book: 'Philippians', chapter: 4, reflection: 'Turn one worry into thanksgiving and prayer.' },
    ],
  },
];

export const READING_PLAN_STORAGE_KEY = 'ecclesia_bible_reading_progress_v1';

export function loadReadingPlanProgress(): Record<string, number[]> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(READING_PLAN_STORAGE_KEY) || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const safe: Record<string, number[]> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (Array.isArray(val)) {
        safe[key] = val.filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
      }
    }
    return safe;
  } catch {
    return {};
  }
}

export function saveReadingPlanProgress(progress: Record<string, number[]>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(READING_PLAN_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // ignore quota issues
  }
}

/**
 * Safely validates and normalizes user-imported Bible translation JSON so
 * malformed files can never crash the scripture reader.
 */
export function sanitizeImportedTranslation(raw: unknown): BibleTranslation | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 48) : '';
  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 120) : '';
  const language = typeof obj.language === 'string' && obj.language.trim() ? obj.language.trim() : 'Custom';
  const licenseNote =
    typeof obj.licenseNote === 'string' && obj.licenseNote.trim()
      ? obj.licenseNote.trim()
      : 'Authorized Local Import';

  if (!id || !name || !Array.isArray(obj.books)) return null;

  const cleanBooks = obj.books
    .map((b: any) => {
      if (!b || typeof b.name !== 'string' || !Array.isArray(b.chapters)) return null;
      const testament: 'Old Testament' | 'New Testament' =
        b.testament === 'New Testament' ? 'New Testament' : 'Old Testament';
      const chapters = b.chapters
        .map((c: any) => {
          if (!c || !Number.isFinite(Number(c.chapter)) || !Array.isArray(c.verses)) return null;
          const verses = c.verses
            .filter((v: any) => v && Number.isFinite(Number(v.verse)) && typeof v.text === 'string' && v.text.trim())
            .map((v: any) => ({ verse: Number(v.verse), text: v.text.trim() }));
          if (verses.length === 0) return null;
          return { chapter: Number(c.chapter), verses };
        })
        .filter(Boolean);
      if (chapters.length === 0) return null;
      return { name: b.name.trim(), testament, chapters };
    })
    .filter(Boolean);

  if (cleanBooks.length === 0) return null;

  return {
    id,
    name,
    language,
    licenseNote,
    books: cleanBooks as BibleTranslation['books'],
  };
}
