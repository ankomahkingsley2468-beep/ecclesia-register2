import React, { useEffect, useState } from 'react';
import { BookOpen, ExternalLink, Sparkles, X } from 'lucide-react';

export interface FatherReference {
  label: string;
  url: string;
  kind: 'primary' | 'archive' | 'supplementary';
}

export interface FatherOfFaith {
  name: string;
  title: string;
  era: string;
  quote: string;
  bioSummary: string;
  historicalSignificance: string;
  ministryContribution: string;
  imageUrl: string;
  learnMoreUrl: string;
  learnMoreLabel: string;
  references: FatherReference[];
}

export const FATHERS_OF_FAITH: FatherOfFaith[] = [
  {
    name: 'Charles H. Spurgeon',
    title: 'The Prince of Preachers',
    era: '1834 – 1892 · London Revivalist',
    quote: 'The Word of God is like a lion. You do not have to defend it. Just let it loose.',
    bioSummary: 'Preached to over 10 million people at the Metropolitan Tabernacle in London without modern amplification, leaving behind over 3,500 published sermons.',
    historicalSignificance: 'Stood as a defining voice of Reformed Baptist preaching in Victorian Britain, shaping pastoral theology and expository preaching for generations.',
    ministryContribution: 'Founded the Pastors’ College, the Stockwell Orphanage, and colportage literature ministries that equipped ministers and cared for vulnerable children.',
    imageUrl: 'https://images.unsplash.com/photo-1544717305-2782549b5136?q=80&w=1600&auto=format&fit=crop',
    learnMoreUrl: 'https://www.spurgeon.org/',
    learnMoreLabel: 'The Spurgeon Library',
    references: [
      { label: 'The Spurgeon Library', url: 'https://www.spurgeon.org/', kind: 'primary' },
      { label: 'CCEL Archive', url: 'https://www.ccel.org/ccel/spurgeon', kind: 'archive' },
      { label: 'Wikipedia (Supplementary)', url: 'https://en.wikipedia.org/wiki/Charles_Spurgeon', kind: 'supplementary' },
    ],
  },
  {
    name: 'John Wesley',
    title: 'Apostle of Awakening',
    era: '1703 – 1791 · Methodist Reformation',
    quote: 'Give me one hundred preachers who fear nothing but sin and desire nothing but God.',
    bioSummary: 'Traveled over 250,000 miles on horseback across Britain and Ireland, organizing small fellowship societies that sparked spiritual renewal.',
    historicalSignificance: 'Co-founded the Methodist movement and transformed 18th-century church life by emphasizing personal holiness, lay leadership, and social compassion.',
    ministryContribution: 'Championed open-air preaching, hymnody, prison reform, education for the poor, and disciplined small-group accountability.',
    imageUrl: 'https://images.unsplash.com/photo-1507679799987-c73779587ccf?q=80&w=1600&auto=format&fit=crop',
    learnMoreUrl: 'https://www.ccel.org/ccel/wesley',
    learnMoreLabel: 'CCEL Wesley Archive',
    references: [
      { label: 'CCEL Wesley Archive', url: 'https://www.ccel.org/ccel/wesley', kind: 'primary' },
      { label: 'Wikipedia (Supplementary)', url: 'https://en.wikipedia.org/wiki/John_Wesley', kind: 'supplementary' },
    ],
  },
  {
    name: 'J. Hudson Taylor',
    title: 'Pioneer of Faith Missions',
    era: '1832 – 1905 · China Inland Mission',
    quote: "God's work done in God's way will never lack God's supplies.",
    bioSummary: 'British physician and missionary who spent 51 years in China, adopting local dress and customs to preach the gospel respectfully across inland provinces.',
    historicalSignificance: 'Pioneered the modern faith-mission model based on prayerful dependence rather than direct public fundraising appeals.',
    ministryContribution: 'Founded the China Inland Mission, mobilizing over 800 cross-cultural missionaries and establishing more than 125 schools and churches.',
    imageUrl: 'https://images.unsplash.com/photo-1469571486292-0ba58a3f068b?q=80&w=1600&auto=format&fit=crop',
    learnMoreUrl: 'https://www.bu.edu/missiology/missionary-biography/t-u-v/taylor-j-hudson-1832-1905/',
    learnMoreLabel: 'Boston Univ. Missiology',
    references: [
      { label: 'Boston Univ. Missiology', url: 'https://www.bu.edu/missiology/missionary-biography/t-u-v/taylor-j-hudson-1832-1905/', kind: 'primary' },
      { label: 'BDCC Biography', url: 'https://bdcconline.net/en/stories/taylor-james-hudson', kind: 'archive' },
      { label: 'CCEL Archive', url: 'https://www.ccel.org/ccel/taylor_h', kind: 'archive' },
      { label: 'Wikipedia (Supplementary)', url: 'https://en.wikipedia.org/wiki/Hudson_Taylor', kind: 'supplementary' },
    ],
  },
  {
    name: 'George Müller',
    title: 'Apostle of Prayer & Orphan Care',
    era: '1805 – 1898 · Bristol Orphanages',
    quote: 'The beginning of anxiety is the end of faith, and the beginning of true faith is the end of anxiety.',
    bioSummary: 'Christian evangelist and director of the Ashley Down orphanage in Bristol, caring for over 10,000 orphans without soliciting donations directly.',
    historicalSignificance: 'Became an enduring global testimony to answered prayer, transparent stewardship, and compassionate care for disadvantaged children.',
    ministryContribution: 'Established the Scriptural Knowledge Institution for Home and Abroad, supporting schools, Bible distribution, and missionary work worldwide.',
    imageUrl: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?q=80&w=1600&auto=format&fit=crop',
    learnMoreUrl: 'https://www.mullers.org/',
    learnMoreLabel: 'George Müller Trust',
    references: [
      { label: 'George Müller Charitable Trust', url: 'https://www.mullers.org/', kind: 'primary' },
      { label: 'Wholesome Words Biography', url: 'https://www.wholesomewords.org/biography/biorpmueller.html', kind: 'archive' },
      { label: 'Wikipedia (Supplementary)', url: 'https://en.wikipedia.org/wiki/George_M%C3%BCller', kind: 'supplementary' },
    ],
  },
  {
    name: 'D.L. Moody',
    title: 'Great Awakening Evangelist',
    era: '1837 – 1899 · Chicago & Global Crusades',
    quote: 'Faith takes God at His word. That is all faith is.',
    bioSummary: 'Former shoe clerk turned internationally known evangelist and publisher who led large revival campaigns across the United States and Britain.',
    historicalSignificance: 'Bridged Sunday school outreach, mass evangelism, and accessible Christian education during rapid urban growth in the 19th century.',
    ministryContribution: 'Founded Moody Church, Moody Bible Institute, Northfield schools, and the Bible Institute Colportage Association (later Moody Publishers).',
    imageUrl: 'https://images.unsplash.com/photo-1473177008842-ced8c8cd8623?q=80&w=1600&auto=format&fit=crop',
    learnMoreUrl: 'https://www.bu.edu/missiology/missionary-biography/l-m/moody-dwight-lyman-1837-1899/',
    learnMoreLabel: 'Boston Univ. Missiology',
    references: [
      { label: 'Boston Univ. Missiology', url: 'https://www.bu.edu/missiology/missionary-biography/l-m/moody-dwight-lyman-1837-1899/', kind: 'primary' },
      { label: 'CCEL Archive', url: 'https://www.ccel.org/ccel/moody', kind: 'archive' },
      { label: 'Wholesome Words Biography', url: 'https://www.wholesomewords.org/biography/biomoody.html', kind: 'archive' },
      { label: 'Wikipedia (Supplementary)', url: 'https://en.wikipedia.org/wiki/Dwight_L._Moody', kind: 'supplementary' },
    ],
  },
];

interface FathersOfFaithBackgroundProps {
  enabled?: boolean;
  className?: string;
  children?: React.ReactNode;
}

export const FathersOfFaithBackground: React.FC<FathersOfFaithBackgroundProps> = ({
  enabled = true,
  className = '',
  children,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedFather, setSelectedFather] = useState<FatherOfFaith | null>(null);

  useEffect(() => {
    if (!enabled || selectedFather) return;
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % FATHERS_OF_FAITH.length);
    }, 7000);
    return () => clearInterval(timer);
  }, [enabled, selectedFather]);

  const currentLeader = FATHERS_OF_FAITH[currentIndex];

  if (!enabled) {
    return (
      <div className={`relative min-h-screen bg-slate-50 dark:bg-slate-950 ${className}`}>
        {children}
      </div>
    );
  }

  return (
    <div className={`relative min-h-screen overflow-hidden bg-slate-950 ${className}`}>
      {/* Moving Background Image Slideshow */}
      <div className="absolute inset-0 z-0">
        {FATHERS_OF_FAITH.map((leader, idx) => (
          <div
            key={leader.name}
            className={`absolute inset-0 transition-opacity duration-1000 ease-in-out ${
              idx === currentIndex ? 'opacity-100 scale-105' : 'opacity-0 scale-100'
            } transform transition-transform duration-[8000ms]`}
          >
            <img
              src={leader.imageUrl}
              alt={leader.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover filter brightness-75 contrast-110"
            />
          </div>
        ))}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/70 to-indigo-950/60 mix-blend-multiply" />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-transparent to-slate-950/80" />
      </div>

      {/* Foreground Content */}
      <div className="relative z-10 min-h-screen flex flex-col justify-between">
        <div className="flex-1 flex flex-col">{children}</div>

        {/* Bottom Banner: Clickable Portrait & Educational Bio Trigger */}
        <aside
          aria-label="Fathers of Faith Tribute"
          className="bg-slate-900/85 dark:bg-slate-950/90 backdrop-blur-md border-t border-amber-500/30 px-6 py-3.5 text-white flex flex-col sm:flex-row items-center justify-between gap-4 shadow-2xl"
        >
          <button
            type="button"
            onClick={() => setSelectedFather(currentLeader)}
            className="flex items-center gap-3 min-w-0 text-left group focus:outline-none focus:ring-2 focus:ring-amber-400 rounded-lg p-1 -m-1"
            aria-label={`Read biography of ${currentLeader.name}`}
          >
            <div className="w-11 h-11 rounded-full overflow-hidden border-2 border-amber-400 shrink-0 shadow-lg group-hover:scale-105 transition-transform">
              <img src={currentLeader.imageUrl} alt={currentLeader.name} className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-amber-300 tracking-wide group-hover:underline">
                  {currentLeader.name}
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 font-mono hidden md:inline-block">
                  {currentLeader.era}
                </span>
              </div>
              <p className="text-xs text-slate-300 italic truncate max-w-xl">&ldquo;{currentLeader.quote}&rdquo;</p>
            </div>
          </button>

          <div className="shrink-0 flex items-center gap-3">
            <span className="hidden lg:inline-flex items-center gap-1 text-[11px] text-slate-400">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Christian Heritage Slide {currentIndex + 1} of {FATHERS_OF_FAITH.length}
            </span>
            <button
              type="button"
              onClick={() => setSelectedFather(currentLeader)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-all shadow-md hover:scale-105 whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Learn About {currentLeader.name.split(' ').slice(-1)[0]}
            </button>
          </div>
        </aside>
      </div>

      {/* Verified Educational Biography Modal */}
      {selectedFather && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="father-modal-title"
          onClick={() => setSelectedFather(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-amber-500/30 bg-slate-900 text-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-48 sm:h-56 overflow-hidden bg-slate-950">
              <img
                src={selectedFather.imageUrl}
                alt={selectedFather.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-80"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/50 to-transparent" />
              <button
                type="button"
                onClick={() => setSelectedFather(null)}
                aria-label="Close biography modal"
                className="absolute top-4 right-4 p-2 rounded-full bg-slate-950/70 hover:bg-slate-800 text-white"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="absolute bottom-4 left-6 right-6">
                <p className="text-[11px] font-mono text-amber-300 uppercase tracking-wider">{selectedFather.era}</p>
                <h2 id="father-modal-title" className="text-2xl font-bold text-white mt-0.5">
                  {selectedFather.name}
                </h2>
                <p className="text-xs text-slate-300">{selectedFather.title}</p>
              </div>
            </div>

            <div className="p-6 space-y-4 max-h-[60vh] overflow-y-auto">
              <blockquote className="border-l-4 border-amber-500 pl-4 italic text-sm text-amber-200">
                &ldquo;{selectedFather.quote}&rdquo;
              </blockquote>

              <div className="space-y-3 text-xs leading-relaxed text-slate-200">
                <div>
                  <h3 className="font-bold text-white text-xs uppercase tracking-wide mb-1">Short Biography</h3>
                  <p className="text-slate-300">{selectedFather.bioSummary}</p>
                </div>
                <div>
                  <h3 className="font-bold text-white text-xs uppercase tracking-wide mb-1">Historical Significance</h3>
                  <p className="text-slate-300">{selectedFather.historicalSignificance}</p>
                </div>
                <div>
                  <h3 className="font-bold text-white text-xs uppercase tracking-wide mb-1">Ministry &amp; Christian Heritage</h3>
                  <p className="text-slate-300">{selectedFather.ministryContribution}</p>
                </div>
              </div>

              <div className="pt-4 border-t border-white/10 space-y-3">
                <div>
                  <h3 className="font-bold text-slate-300 text-[10px] uppercase tracking-wider mb-1.5">
                    Authoritative Historical References
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {selectedFather.references.map((ref) => (
                      <a
                        key={ref.url}
                        href={ref.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                          ref.kind === 'primary'
                            ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40 hover:bg-amber-500/30'
                            : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                        }`}
                      >
                        {ref.label}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    {FATHERS_OF_FAITH.map((f, i) => (
                      <button
                        key={f.name}
                        type="button"
                        onClick={() => {
                          setCurrentIndex(i);
                          setSelectedFather(f);
                        }}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                          f.name === selectedFather.name
                            ? 'bg-amber-500 text-slate-950 font-bold'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {f.name.split(' ').slice(-1)[0]}
                      </button>
                    ))}
                  </div>
                  <a
                    href={selectedFather.learnMoreUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-md whitespace-nowrap"
                  >
                    Read at {selectedFather.learnMoreLabel}
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
