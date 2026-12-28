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
            chapter: 1,
            verses: [
              { verse: 1, text: 'Blessed is the man that walketh not in the counsel of the ungodly, nor standeth in the way of sinners, nor sitteth in the seat of the scornful.' },
              { verse: 2, text: 'But his delight is in the law of the LORD; and in his law doth he meditate day and night.' },
              { verse: 3, text: 'And he shall be like a tree planted by the rivers of water, that bringeth forth his fruit in his season; his leaf also shall not wither; and whatsoever he doeth shall prosper.' },
            ],
          },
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
            chapter: 46,
            verses: [
              { verse: 1, text: 'God is our refuge and strength, a very present help in trouble.' },
              { verse: 2, text: 'Therefore will not we fear, though the earth be removed, and though the mountains be carried into the midst of the sea;' },
              { verse: 10, text: 'Be still, and know that I am God: I will be exalted among the heathen, I will be exalted in the earth.' },
              { verse: 11, text: 'The LORD of hosts is with us; the God of Jacob is our refuge. Selah.' },
            ],
          },
          {
            chapter: 91,
            verses: [
              { verse: 1, text: 'He that dwelleth in the secret place of the most High shall abide under the shadow of the Almighty.' },
              { verse: 2, text: 'I will say of the LORD, He is my refuge and my fortress: my God; in him will I trust.' },
              { verse: 4, text: 'He shall cover thee with his feathers, and under his wings shalt thou trust: his truth shall be thy shield and buckler.' },
              { verse: 11, text: 'For he shall give his angels charge over thee, to keep thee in all thy ways.' },
            ],
          },
          {
            chapter: 121,
            verses: [
              { verse: 1, text: 'I will lift up mine eyes unto the hills, from whence cometh my help.' },
              { verse: 2, text: 'My help cometh from the LORD, which made heaven and earth.' },
              { verse: 3, text: 'He will not suffer thy foot to be moved: he that keepeth thee will not slumber.' },
              { verse: 7, text: 'The LORD shall preserve thee from all evil: he shall preserve thy soul.' },
              { verse: 8, text: 'The LORD shall preserve thy going out and thy coming in from this time forth, and even for evermore.' },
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
              { verse: 7, text: 'Be not wise in thine own eyes: fear the LORD, and depart from evil.' },
            ],
          },
        ],
      },
      {
        name: 'Isaiah',
        testament: 'Old Testament',
        chapters: [
          {
            chapter: 40,
            verses: [
              { verse: 28, text: 'Hast thou not known? hast thou not heard, that the everlasting God, the LORD, the Creator of the ends of the earth, fainteth not, neither is weary? there is no searching of his understanding.' },
              { verse: 29, text: 'He giveth power to the faint; and to them that have no might he increaseth strength.' },
              { verse: 31, text: 'But they that wait upon the LORD shall renew their strength; they shall mount up with wings as eagles; they shall run, and not be weary; and they shall walk, and not faint.' },
            ],
          },
        ],
      },
      {
        name: 'Matthew',
        testament: 'New Testament',
        chapters: [
          {
            chapter: 5,
            verses: [
              { verse: 3, text: 'Blessed are the poor in spirit: for theirs is the kingdom of heaven.' },
              { verse: 4, text: 'Blessed are they that mourn: for they shall be comforted.' },
              { verse: 6, text: 'Blessed are they which do hunger and thirst after righteousness: for they shall be filled.' },
              { verse: 9, text: 'Blessed are the peacemakers: for they shall be called the children of God.' },
              { verse: 14, text: 'Ye are the light of the world. A city that is set on an hill cannot be hid.' },
            ],
          },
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
              { verse: 4, text: 'In him was life; and the life was the light of men.' },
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
              { verse: 1, text: 'There is therefore now no condemnation to them which are in Christ Jesus, who walk not after the flesh, but after the Spirit.' },
              { verse: 28, text: 'And we know that all things work together for good to them that love God, to them who are the called according to his purpose.' },
              { verse: 31, text: 'What shall we then say to these things? If God be for us, who can be against us?' },
            ],
          },
        ],
      },
      {
        name: '1 Corinthians',
        testament: 'New Testament',
        chapters: [
          {
            chapter: 13,
            verses: [
              { verse: 4, text: 'Charity suffereth long, and is kind; charity envieth not; charity vaunteth not itself, is not puffed up,' },
              { verse: 7, text: 'Beareth all things, believeth all things, hopeth all things, endureth all things.' },
              { verse: 8, text: 'Charity never faileth: but whether there be prophecies, they shall fail; whether there be tongues, they shall cease; whether there be knowledge, it shall vanish away.' },
              { verse: 13, text: 'And now abideth faith, hope, charity, these three; but the greatest of these is charity.' },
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
              { verse: 8, text: 'Finally, brethren, whatsoever things are true, whatsoever things are honest, whatsoever things are just, whatsoever things are pure, whatsoever things are lovely, whatsoever things are of good report; if there be any virtue, and if there be any praise, think on these things.' },
              { verse: 13, text: 'I can do all things through Christ which strengtheneth me.' },
            ],
          },
        ],
      },
      {
        name: 'Hebrews',
        testament: 'New Testament',
        chapters: [
          {
            chapter: 11,
            verses: [
              { verse: 1, text: 'Now faith is the substance of things hoped for, the evidence of things not seen.' },
              { verse: 6, text: 'But without faith it is impossible to please him: for he that cometh to God must believe that he is, and that he is a rewarder of them that diligently seek him.' },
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
