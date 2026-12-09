import React, { useEffect, useState } from 'react';
import { ExternalLink, Sparkles } from 'lucide-react';

export interface FatherOfFaith {
  name: string;
  title: string;
  era: string;
  quote: string;
  bioSummary: string;
  imageUrl: string;
  learnMoreUrl: string;
}

export const FATHERS_OF_FAITH: FatherOfFaith[] = [
  {
    name: 'Charles H. Spurgeon',
    title: 'The Prince of Preachers',
    era: '1834 – 1892 · London Revivalist',
    quote: 'The Word of God is like a lion. You do not have to defend it. Just let it loose.',
    bioSummary: 'Preached to over 10 million people without amplification, founding orphanages and a pastors college that impacted global Christianity.',
    imageUrl: 'https://images.unsplash.com/photo-1544717305-2782549b5136?q=80&w=1600&auto=format&fit=crop',
    learnMoreUrl: 'https://www.christianhistoryinstitute.org/study/module/charles-spurgeon',
  },
  {
    name: 'John Wesley',
    title: 'Apostle of Awakening',
    era: '1703 – 1791 · Methodist Reformation',
    quote: 'Give me one hundred preachers who fear nothing but sin and desire nothing but God.',
    bioSummary: 'Traveled over 250,000 horseback miles across Britain, sparking social transformation, hymnody, and spiritual renewal.',
    imageUrl: 'https://images.unsplash.com/photo-1507679799987-c73779587ccf?q=80&w=1600&auto=format&fit=crop',
    learnMoreUrl: 'https://www.christianhistoryinstitute.org/study/module/john-wesley',
  },
  {
    name: 'J. Hudson Taylor',
    title: 'Pioneer of Faith Missions',
    era: '1832 – 1905 · China Inland Mission',
    quote: 'God\'s work done in God\'s way will never lack God\'s supplies.',
    bioSummary: 'Adopted native Chinese dress and relied entirely on unprompted prayer for financial provision, mobilizing hundreds of cross-cultural missionaries.',
    imageUrl: 'https://images.unsplash.com/photo-1469571486292-0ba58a3f068b?q=80&w=1600&auto=format&fit=crop',
    learnMoreUrl: 'https://www.christianhistoryinstitute.org/study/module/hudson-taylor',
  },
  {
    name: 'George Müller',
    title: 'Apostle of Prayer & Orphan Care',
    era: '1805 – 1898 · Bristol Orphanages',
    quote: 'The beginning of anxiety is the end of faith, and the beginning of true faith is the end of anxiety.',
    bioSummary: 'Cared for over 10,000 orphans without ever asking a single human being for financial donations, depending solely on answered prayer.',
    imageUrl: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?q=80&w=1600&auto=format&fit=crop',
    learnMoreUrl: 'https://www.christianhistoryinstitute.org/study/module/george-muller',
  },
  {
    name: 'D.L. Moody',
    title: 'Great Awakening Evangelist',
    era: '1837 – 1899 · Chicago & Global Crusades',
    quote: 'Faith takes God at His word. That is all faith is.',
    bioSummary: 'Humble shoe salesman transformed into a global evangelist who founded Moody Bible Institute and Christian publishing networks.',
    imageUrl: 'https://images.unsplash.com/photo-1473177008842-ced8c8cd8623?q=80&w=1600&auto=format&fit=crop',
    learnMoreUrl: 'https://www.christianhistoryinstitute.org/study/module/dl-moody',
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

  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % FATHERS_OF_FAITH.length);
    }, 7000);
    return () => clearInterval(timer);
  }, [enabled]);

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
        {/* Youthful Christian Glowing Gradient Overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/70 to-indigo-950/60 mix-blend-multiply" />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-transparent to-slate-950/80" />
      </div>

      {/* Foreground Content */}
      <div className="relative z-10 min-h-screen flex flex-col justify-between">
        <div className="flex-1 flex flex-col">{children}</div>

        {/* Bottom Banner: Father of Faith Tribute & External Bio Link */}
        <aside
          aria-label="Fathers of Faith Tribute"
          className="bg-slate-900/85 dark:bg-slate-950/90 backdrop-blur-md border-t border-amber-500/30 px-6 py-3.5 text-white flex flex-col sm:flex-row items-center justify-between gap-4 shadow-2xl"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-amber-400 shrink-0 shadow-lg">
              <img src={currentLeader.imageUrl} alt={currentLeader.name} className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-amber-300 tracking-wide">{currentLeader.name}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 font-mono hidden md:inline-block">
                  {currentLeader.era}
                </span>
              </div>
              <p className="text-xs text-slate-300 italic truncate max-w-xl">"{currentLeader.quote}"</p>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-3">
            <span className="hidden lg:inline-flex items-center gap-1 text-[11px] text-slate-400">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Christian Heritage Slide {currentIndex + 1} of {FATHERS_OF_FAITH.length}
            </span>
            <a
              href={currentLeader.learnMoreUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-all shadow-md hover:scale-105 whitespace-nowrap"
            >
              Click me if you want to learn more about this father of faith
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </aside>
      </div>
    </div>
  );
};
