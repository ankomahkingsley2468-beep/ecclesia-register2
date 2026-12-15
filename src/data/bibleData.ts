export interface BibleVerse {
  verse: number;
  text: string;
}

export interface BibleChapter {
  chapter: number;
  verses: BibleVerse[];
}

export interface BibleBook {
  name: string;
  testament: 'Old Testament' | 'New Testament';
  chapters: BibleChapter[];
}

export interface BibleTranslation {
  id: string;
  name: string;
  language: string;
  licenseNote: string;
  books: BibleBook[];
}

export const DEFAULT_BIBLE_TRANSLATIONS: BibleTranslation[] = [
  {
    id: 'KJV',
    name: 'King James Version (English)',
    language: 'English',
    licenseNote: 'Public Domain (Authorized Offline Bundle)',
    books: [
      {
        name: 'Genesis',
        testament: 'Old Testament',
        chapters: [
          {
            chapter: 1,
            verses: [
              { verse: 1, text: 'In the beginning God created the heaven and the earth.' },
              { verse: 2, text: 'And the earth was without form, and void; and darkness was upon the face of the deep. And the Spirit of God moved upon the face of the waters.' },
              { verse: 3, text: 'And God said, Let there be light: and there was light.' },
              { verse: 4, text: 'And God saw the light, that it was good: and God divided the light from the darkness.' },
              { verse: 5, text: 'And God called the light Day, and the darkness he called Night. And the evening and the morning were the first day.' },
            ],
          },
        ],
      },
      {
        name: 'Psalms',
        testament: 'Old Testament',
        chapters: [
          {
            chapter: 23,
            verses: [
              { verse: 1, text: 'The LORD is my shepherd; I shall not want.' },
              { verse: 2, text: 'He maketh me to lie down in green pastures: he leadeth me beside the still waters.' },
              { verse: 3, text: 'He restoreth my soul: he leadeth me in the paths of righteousness for his name\'s sake.' },
              { verse: 4, text: 'Yea, though I walk through the valley of the shadow of death, I will fear no evil: for thou art with me; thy rod and thy staff they comfort me.' },
              { verse: 5, text: 'Thou preparest a table before me in the presence of mine enemies: thou anointest my head with oil; my cup runneth over.' },
              { verse: 6, text: 'Surely goodness and mercy shall follow me all the days of my life: and I will dwell in the house of the LORD for ever.' },
            ],
          },
          {
            chapter: 91,
            verses: [
              { verse: 1, text: 'He that dwelleth in the secret place of the most High shall abide under the shadow of the Almighty.' },
              { verse: 2, text: 'I will say of the LORD, He is my refuge and my fortress: my God; in him will I trust.' },
            ],
          },
        ],
      },
      {
        name: 'Proverbs',
        testament: 'Old Testament',
        chapters: [
          {
            chapter: 3,
            verses: [
              { verse: 5, text: 'Trust in the LORD with all thine heart; and lean not unto thine own understanding.' },
              { verse: 6, text: 'In all thy ways acknowledge him, and he shall direct thy paths.' },
            ],
          },
        ],
      },
      {
        name: 'Matthew',
        testament: 'New Testament',
        chapters: [
          {
            chapter: 28,
            verses: [
              { verse: 18, text: 'And Jesus came and spake unto them, saying, All power is given unto me in heaven and in earth.' },
              { verse: 19, text: 'Go ye therefore, and teach all nations, baptizing them in the name of the Father, and of the Son, and of the Holy Ghost:' },
              { verse: 20, text: 'Teaching them to observe all things whatsoever I have commanded you: and, lo, I am with you alway, even unto the end of the world. Amen.' },
            ],
          },
        ],
      },
      {
        name: 'John',
        testament: 'New Testament',
        chapters: [
          {
            chapter: 1,
            verses: [
              { verse: 1, text: 'In the beginning was the Word, and the Word was with God, and the Word was God.' },
              { verse: 14, text: 'And the Word was made flesh, and dwelt among us, (and we beheld his glory, the glory as of the only begotten of the Father,) full of grace and truth.' },
            ],
          },
          {
            chapter: 3,
            verses: [
              { verse: 16, text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.' },
              { verse: 17, text: 'For God sent not his Son into the world to condemn the world; but that the world through him might be saved.' },
            ],
          },
        ],
      },
      {
        name: 'Acts',
        testament: 'New Testament',
        chapters: [
          {
            chapter: 1,
            verses: [
              { verse: 8, text: 'But ye shall receive power, after that the Holy Ghost is come upon you: and ye shall be witnesses unto me both in Jerusalem, and in all Judaea, and in Samaria, and unto the uttermost part of the earth.' },
            ],
          },
        ],
      },
      {
        name: 'Romans',
        testament: 'New Testament',
        chapters: [
          {
            chapter: 8,
            verses: [
              { verse: 28, text: 'And we know that all things work together for good to them that love God, to them who are the called according to his purpose.' },
            ],
          },
        ],
      },
      {
        name: 'Philippians',
        testament: 'New Testament',
        chapters: [
          {
            chapter: 4,
            verses: [
              { verse: 6, text: 'Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God.' },
              { verse: 7, text: 'And the peace of God, which passeth all understanding, shall keep your hearts and minds through Christ Jesus.' },
              { verse: 13, text: 'I can do all things through Christ which strengtheneth me.' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'WEB',
    name: 'World English Bible (WEB)',
    language: 'English',
    licenseNote: 'Public Domain (Modern English Offline Edition)',
    books: [
      {
        name: 'Genesis',
        testament: 'Old Testament',
        chapters: [
          {
            chapter: 1,
            verses: [
              { verse: 1, text: 'In the beginning, God created the heavens and the earth.' },
              { verse: 2, text: 'The earth was formless and empty. Darkness was on the surface of the deep. God\'s Spirit was hovering over the surface of the waters.' },
              { verse: 3, text: 'God said, "Let there be light," and there was light.' },
            ],
          },
        ],
      },
      {
        name: 'Psalms',
        testament: 'Old Testament',
        chapters: [
          {
            chapter: 23,
            verses: [
              { verse: 1, text: 'Yahweh is my shepherd. I shall not want.' },
              { verse: 2, text: 'He makes me to lie down in green pastures. He leads me beside still waters.' },
              { verse: 3, text: 'He restores my soul. He guides me in the paths of righteousness for his name\'s sake.' },
              { verse: 4, text: 'Even though I walk through the valley of the shadow of death, I will fear no evil, for you are with me. Your rod and your staff, they comfort me.' },
            ],
          },
        ],
      },
      {
        name: 'John',
        testament: 'New Testament',
        chapters: [
          {
            chapter: 3,
            verses: [
              { verse: 16, text: 'For God so loved the world, that he gave his one and only Son, that whoever believes in him should not perish, but have eternal life.' },
              { verse: 17, text: 'For God didn\'t send his Son into the world to judge the world, but that the world should be saved through him.' },
            ],
          },
        ],
      },
      {
        name: 'Philippians',
        testament: 'New Testament',
        chapters: [
          {
            chapter: 4,
            verses: [
              { verse: 13, text: 'I can do all things through Christ, who strengthens me.' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'ASV',
    name: 'American Standard Version (ASV)',
    language: 'English',
    licenseNote: 'Public Domain (1901 Standard Offline Edition)',
    books: [
      {
        name: 'Genesis',
        testament: 'Old Testament',
        chapters: [
          {
            chapter: 1,
            verses: [
              { verse: 1, text: 'In the beginning God created the heavens and the earth.' },
              { verse: 2, text: 'And the earth was waste and void; and darkness was upon the face of the deep: and the Spirit of God was brooding upon the face of the waters.' },
            ],
          },
        ],
      },
      {
        name: 'Psalms',
        testament: 'Old Testament',
        chapters: [
          {
            chapter: 23,
            verses: [
              { verse: 1, text: 'Jehovah is my shepherd; I shall not want.' },
              { verse: 2, text: 'He maketh me to lie down in green pastures; He leadeth me beside still waters.' },
              { verse: 3, text: 'He restoreth my soul: He guideth me in the paths of righteousness for his name\'s sake.' },
            ],
          },
        ],
      },
      {
        name: 'John',
        testament: 'New Testament',
        chapters: [
          {
            chapter: 3,
            verses: [
              { verse: 16, text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth on him should not perish, but have eternal life.' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'BBE',
    name: 'Bible in Basic English (BBE)',
    language: 'English',
    licenseNote: 'Public Domain (Simplified 1,000-Word Vocabulary Edition)',
    books: [
      {
        name: 'Genesis',
        testament: 'Old Testament',
        chapters: [
          {
            chapter: 1,
            verses: [
              { verse: 1, text: 'At the first God made the heaven and the earth.' },
              { verse: 2, text: 'And the earth was waste and without form; and dark was on the face of the deep: and the Spirit of God was moving on the face of the waters.' },
            ],
          },
        ],
      },
      {
        name: 'Psalms',
        testament: 'Old Testament',
        chapters: [
          {
            chapter: 23,
            verses: [
              { verse: 1, text: 'The Lord is my shepherd; I have no wants.' },
              { verse: 2, text: 'He makes me rest in green fields: he takes me near quiet waters.' },
            ],
          },
        ],
      },
      {
        name: 'John',
        testament: 'New Testament',
        chapters: [
          {
            chapter: 3,
            verses: [
              { verse: 16, text: 'For God had such love for the world that he gave his only Son, so that whoever has faith in him may not come to destruction, but have eternal life.' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'TWI_PUBLIC_SAMPLE',
    name: 'Akan / Asante Twi (Licensed Import Ready)',
    language: 'Akan / Twi',
    licenseNote: 'Verified Starter Passages · Import full authorized Akan/Twi JSON bundle for complete 66-book offline edition',
    books: [
      {
        name: 'Genesis',
        testament: 'Old Testament',
        chapters: [
          {
            chapter: 1,
            verses: [
              { verse: 1, text: 'Mfiase no Onyankopɔn bɔɔ ɔsoro ne asase.' },
              { verse: 2, text: 'Na asase no da hɔ kwa a hwee nni so, na esum wɔ ebunu ani, na Onyankopɔn honhom butuw nsu no ani.' },
              { verse: 3, text: 'Na Onyankopɔn kae sɛ: Hann mmra! Na hann bae.' },
            ],
          },
        ],
      },
      {
        name: 'Psalms',
        testament: 'Old Testament',
        chapters: [
          {
            chapter: 23,
            verses: [
              { verse: 1, text: 'Awurade ne me hwɛfo, hwee renhia me.' },
              { verse: 2, text: 'Ɔma meda adidibea frɔmfrɔm, ogya me kɔ nsu a ɛho dwo ho.' },
              { verse: 3, text: 'Odwudwo me kra, ogya me kɔ trenee akwan so, ne din nti.' },
              { verse: 4, text: 'Sɛ menam owu sunsuma bon mu mpo a, merensuro bɔne biara, efisɛ wo ne me wɔ hɔ; w\'abaa ne wo poma na ɛkyekye me werɛ.' },
              { verse: 6, text: 'Ampa ara sɛ papa ne adɔe bɛdi m\'akyi me nkwa nna nyinaa, na mɛtena Awurade fi nna nyinaa.' },
            ],
          },
        ],
      },
      {
        name: 'John',
        testament: 'New Testament',
        chapters: [
          {
            chapter: 3,
            verses: [
              { verse: 16, text: 'Na sɛnea Onyankopɔn dɔɔ wiase ni, sɛ ɔde ne Ba a ɔwoo no koro no mae, na obiara a ogye no di no anyera, na wanya daa nkwa.' },
            ],
          },
        ],
      },
      {
        name: 'Philippians',
        testament: 'New Testament',
        chapters: [
          {
            chapter: 4,
            verses: [
              { verse: 13, text: 'Metumi ade nyinaa yɛ wɔ nea ɔhyɛ me den no mu.' },
            ],
          },
        ],
      },
    ],
  },
];


export interface BibleCompletenessReport {
  totalBooks: number;
  presentBooks: number;
  missingBooks: string[];
  missingChapters: string[];
  chaptersWithVerseGaps: string[];
  duplicateBooks: string[];
  isStructurallyComplete: boolean;
}

// Canonical Protestant 66-book structure. This checks book/chapter coverage and
// verse-number continuity; it does not replace source-level verse-count/licensing verification.
export const CANONICAL_BIBLE_CHAPTERS: ReadonlyArray<readonly [string, number]> = [
  ['Genesis', 50], ['Exodus', 40], ['Leviticus', 27], ['Numbers', 36], ['Deuteronomy', 34],
  ['Joshua', 24], ['Judges', 21], ['Ruth', 4], ['1 Samuel', 31], ['2 Samuel', 24],
  ['1 Kings', 22], ['2 Kings', 25], ['1 Chronicles', 29], ['2 Chronicles', 36], ['Ezra', 10],
  ['Nehemiah', 13], ['Esther', 10], ['Job', 42], ['Psalms', 150], ['Proverbs', 31],
  ['Ecclesiastes', 12], ['Song of Solomon', 8], ['Isaiah', 66], ['Jeremiah', 52],
  ['Lamentations', 5], ['Ezekiel', 48], ['Daniel', 12], ['Hosea', 14], ['Joel', 3],
  ['Amos', 9], ['Obadiah', 1], ['Jonah', 4], ['Micah', 7], ['Nahum', 3],
  ['Habakkuk', 3], ['Zephaniah', 3], ['Haggai', 2], ['Zechariah', 14], ['Malachi', 4],
  ['Matthew', 28], ['Mark', 16], ['Luke', 24], ['John', 21], ['Acts', 28],
  ['Romans', 16], ['1 Corinthians', 16], ['2 Corinthians', 13], ['Galatians', 6],
  ['Ephesians', 6], ['Philippians', 4], ['Colossians', 4], ['1 Thessalonians', 5],
  ['2 Thessalonians', 3], ['1 Timothy', 6], ['2 Timothy', 4], ['Titus', 3],
  ['Philemon', 1], ['Hebrews', 13], ['James', 5], ['1 Peter', 5], ['2 Peter', 3],
  ['1 John', 5], ['2 John', 1], ['3 John', 1], ['Jude', 1], ['Revelation', 22],
];

export function auditBibleCompleteness(translation: BibleTranslation): BibleCompletenessReport {
  const byName = new Map<string, BibleBook[]>();
  for (const book of translation.books) {
    const key = book.name.trim().toLocaleLowerCase();
    byName.set(key, [...(byName.get(key) || []), book]);
  }
  const missingBooks: string[] = [];
  const missingChapters: string[] = [];
  const chaptersWithVerseGaps: string[] = [];
  for (const [name, chapterCount] of CANONICAL_BIBLE_CHAPTERS) {
    const matches = byName.get(name.toLocaleLowerCase()) || [];
    if (matches.length === 0) {
      missingBooks.push(name);
      continue;
    }
    const book = matches[0];
    const chapterMap = new Map(book.chapters.map((chapter) => [chapter.chapter, chapter]));
    for (let chapterNumber = 1; chapterNumber <= chapterCount; chapterNumber += 1) {
      const chapter = chapterMap.get(chapterNumber);
      if (!chapter) {
        missingChapters.push(name + ' ' + chapterNumber);
        continue;
      }
      const verseNumbers = [...new Set(chapter.verses.map((verse) => verse.verse))].sort((a, b) => a - b);
      if (verseNumbers.length === 0 || verseNumbers.some((verse, index) => verse !== index + 1)) {
        chaptersWithVerseGaps.push(name + ' ' + chapterNumber);
      }
    }
  }
  const duplicateBooks = [...byName.entries()].filter(([, books]) => books.length > 1).map(([, books]) => books[0].name);
  const presentBooks = CANONICAL_BIBLE_CHAPTERS.length - missingBooks.length;
  return {
    totalBooks: CANONICAL_BIBLE_CHAPTERS.length,
    presentBooks,
    missingBooks,
    missingChapters,
    chaptersWithVerseGaps,
    duplicateBooks,
    isStructurallyComplete: missingBooks.length === 0 && missingChapters.length === 0 && chaptersWithVerseGaps.length === 0 && duplicateBooks.length === 0,
  };
}

export function searchBibleVerses(
  translation: BibleTranslation,
  query: string
): { book: string; chapter: number; verse: number; text: string }[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: { book: string; chapter: number; verse: number; text: string }[] = [];
  for (const b of translation.books) {
    for (const c of b.chapters) {
      for (const v of c.verses) {
        if (
          v.text.toLowerCase().includes(q) ||
          `${b.name.toLowerCase()} ${c.chapter}:${v.verse}`.includes(q)
        ) {
          hits.push({ book: b.name, chapter: c.chapter, verse: v.verse, text: v.text });
        }
      }
    }
  }
  return hits;
}
