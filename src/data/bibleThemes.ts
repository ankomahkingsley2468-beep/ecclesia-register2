export type BibleBackgroundMode = 'solid' | 'gradient' | 'wallpaper';

export interface BibleSolidTheme {
  id: string;
  name: string;
  bg: string;
  text: string;
  muted: string;
  accent: string;
  border: string;
  isDark: boolean;
}

export interface BibleGradientPreset {
  id: string;
  name: string;
  from: string;
  to: string;
  angle: number;
  text: string;
  muted: string;
  accent: string;
  border: string;
  isDark: boolean;
}

export interface BibleWallpaper {
  id: string;
  name: string;
  description: string;
  cssBackground: string;
  baseBg: string;
  text: string;
  muted: string;
  accent: string;
  border: string;
  isDark: boolean;
  overlayColor: string;
}

export interface BibleFontOption {
  id: string;
  label: string;
  category: 'Serif' | 'Sans-Serif' | 'Monospace' | 'Humanist';
  family: string;
  googleFont?: string;
}

export interface BibleAppearanceSettings {
  backgroundMode: BibleBackgroundMode;
  solidThemeId: string;
  gradientPresetId: string;
  customGradientFrom: string;
  customGradientTo: string;
  customGradientAngle: number;
  wallpaperId: string;
  backgroundOpacity: number;
  fontId: string;
  fontSize: number;
  lineHeight: number;
  useCustomTextColor: boolean;
  customTextColor: string;
}

export const BIBLE_APPEARANCE_STORAGE_KEY = 'ecclesia_bible_appearance_v1';

// 14 carefully calibrated solid color themes for comfortable scripture reading
export const BIBLE_SOLID_THEMES: BibleSolidTheme[] = [
  { id: 'ivory', name: 'Crisp Ivory', bg: '#FFFFFF', text: '#0F172A', muted: '#475569', accent: '#B45309', border: '#E2E8F0', isDark: false },
  { id: 'parchment', name: 'Classic Parchment', bg: '#FAF4E8', text: '#2C2418', muted: '#6B5B45', accent: '#9A6324', border: '#E6D8C0', isDark: false },
  { id: 'sepia', name: 'Warm Sepia', bg: '#F2E5CF', text: '#3B2B1C', muted: '#755B41', accent: '#8B4513', border: '#DBC6A5', isDark: false },
  { id: 'sand', name: 'Soft Sand', bg: '#F4EFE6', text: '#252320', muted: '#645D53', accent: '#7C5A33', border: '#DDD4C6', isDark: false },
  { id: 'linen', name: 'Alabaster Linen', bg: '#F7F5F0', text: '#1F2421', muted: '#59615B', accent: '#2D6A4F', border: '#DCD8CF', isDark: false },
  { id: 'sage', name: 'Sage Sanctuary', bg: '#EEF4EF', text: '#162920', muted: '#4B6356', accent: '#1F6F50', border: '#CBDACD', isDark: false },
  { id: 'mist', name: 'Sky Mist', bg: '#EFF5FA', text: '#122233', muted: '#475D73', accent: '#1D5E96', border: '#CDDEEC', isDark: false },
  { id: 'lavender', name: 'Quiet Lavender', bg: '#F4F1FA', text: '#231C35', muted: '#5C5175', accent: '#6446A8', border: '#DDD4EE', isDark: false },
  { id: 'rose', name: 'Dawn Rose', bg: '#FAF2F2', text: '#311E20', muted: '#6F4F52', accent: '#9F3A4B', border: '#E8D5D6', isDark: false },
  { id: 'slate', name: 'Cathedral Slate', bg: '#1E293B', text: '#F1F5F9', muted: '#CBD5E1', accent: '#FBBF24', border: '#334155', isDark: true },
  { id: 'navy', name: 'Midnight Navy', bg: '#0F1B2D', text: '#E8EFF8', muted: '#9FB3CC', accent: '#F59E0B', border: '#1E314E', isDark: true },
  { id: 'forest', name: 'Evening Olive', bg: '#15221B', text: '#E6EFEA', muted: '#9FB8AA', accent: '#E0B85A', border: '#263B30', isDark: true },
  { id: 'velvet', name: 'Royal Velvet', bg: '#1F182D', text: '#F0EBF8', muted: '#B6A8CE', accent: '#F0BE5C', border: '#362A4F', isDark: true },
  { id: 'obsidian', name: 'Obsidian OLED', bg: '#0B0D10', text: '#EAECEF', muted: '#9CA3AF', accent: '#FBBF24', border: '#1F242C', isDark: true },
];

// 8 gradient presets plus full custom angle/colors support
export const BIBLE_GRADIENT_PRESETS: BibleGradientPreset[] = [
  { id: 'morning_gold', name: 'Morning Gold', from: '#FFFDF7', to: '#F4E6CC', angle: 135, text: '#2C2418', muted: '#6B5B45', accent: '#9A6324', border: '#E5D3B3', isDark: false },
  { id: 'still_waters', name: 'Still Waters', from: '#F2F9FC', to: '#DBEAF4', angle: 145, text: '#132436', muted: '#46617B', accent: '#1D5E96', border: '#C2D9EB', isDark: false },
  { id: 'green_pastures', name: 'Green Pastures', from: '#F4FAF4', to: '#DCECE0', angle: 135, text: '#182C21', muted: '#4A6656', accent: '#1F6F50', border: '#C3DBC9', isDark: false },
  { id: 'dawn_grace', name: 'Dawn of Grace', from: '#FDF4F2', to: '#F2DFD5', angle: 150, text: '#341F21', muted: '#704E51', accent: '#9F3A4B', border: '#E3CAC4', isDark: false },
  { id: 'vespers', name: 'Evening Vespers', from: '#1D293B', to: '#0F172A', angle: 160, text: '#F1F5F9', muted: '#B8C4D4', accent: '#FBBF24', border: '#334155', isDark: true },
  { id: 'starlight', name: 'Starlight Psalm', from: '#162038', to: '#0D1324', angle: 135, text: '#E9EEF8', muted: '#9DB0CE', accent: '#F59E0B', border: '#25365C', isDark: true },
  { id: 'cedar_night', name: 'Cedar of Lebanon', from: '#17261E', to: '#0E1712', angle: 155, text: '#E7F0EB', muted: '#9EB7A9', accent: '#E5BE62', border: '#263E31', isDark: true },
  { id: 'royal_dusk', name: 'Royal Dusk', from: '#281E3B', to: '#141021', angle: 140, text: '#F1ECF9', muted: '#B5A6CF', accent: '#F4C160', border: '#3E2F5C', isDark: true },
];

// 6 offline-safe Christian wallpapers (1 bundled sanctuary photograph + 5 vector/CSS patterns)
export const BIBLE_WALLPAPERS: BibleWallpaper[] = [
  {
    id: 'sanctuary_photo',
    name: 'Sanctuary Light',
    description: 'Warm cathedral sanctuary photography (bundled offline).',
    cssBackground: 'url("/src/assets/images/church_sanctuary_hero_1796714700383.jpg") center / cover no-repeat',
    baseBg: '#1C1917',
    text: '#F8FAFC',
    muted: '#E2E8F0',
    accent: '#FBBF24',
    border: 'rgba(255,255,255,0.2)',
    isDark: true,
    overlayColor: '15, 23, 42',
  },
  {
    id: 'stained_glass',
    name: 'Stained Glass Glow',
    description: 'Soft ambient light inspired by chapel windows.',
    cssBackground:
      'radial-gradient(circle at 18% 18%, rgba(245, 158, 11, 0.28), transparent 46%), radial-gradient(circle at 82% 24%, rgba(59, 130, 246, 0.22), transparent 48%), radial-gradient(circle at 50% 85%, rgba(16, 185, 129, 0.18), transparent 52%), linear-gradient(160deg, #1E293B 0%, #0F172A 100%)',
    baseBg: '#0F172A',
    text: '#F1F5F9',
    muted: '#CBD5E1',
    accent: '#FBBF24',
    border: '#334155',
    isDark: true,
    overlayColor: '15, 23, 42',
  },
  {
    id: 'cross_lattice',
    name: 'Subtle Cross Weave',
    description: 'Quiet parchment lattice with delicate cross motifs.',
    cssBackground:
      'radial-gradient(rgba(154, 99, 36, 0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(154, 99, 36, 0.06) 1px, transparent 1px), linear-gradient(rgba(154, 99, 36, 0.06) 1px, transparent 1px), #FAF4E8',
    baseBg: '#FAF4E8',
    text: '#2C2418',
    muted: '#6B5B45',
    accent: '#9A6324',
    border: '#E5D5BC',
    isDark: false,
    overlayColor: '250, 244, 232',
  },
  {
    id: 'olive_dawn',
    name: 'Olive Mount Dawn',
    description: 'Peaceful morning horizon in gentle greens and gold.',
    cssBackground:
      'radial-gradient(ellipse at 50% 0%, rgba(251, 191, 36, 0.28), transparent 55%), linear-gradient(180deg, #FDFBF3 0%, #E7F1E7 58%, #CFE0D2 100%)',
    baseBg: '#EEF4EF',
    text: '#162920',
    muted: '#455F52',
    accent: '#1F6F50',
    border: '#C6D9CA',
    isDark: false,
    overlayColor: '245, 249, 244',
  },
  {
    id: 'archways',
    name: 'Stone Archways',
    description: 'Warm sandstone arches evoking historic chapels.',
    cssBackground:
      'repeating-radial-gradient(circle at 50% 100%, rgba(120, 80, 40, 0.06) 0, rgba(120, 80, 40, 0.06) 2px, transparent 2px, transparent 36px), linear-gradient(180deg, #F8F3EA 0%, #EDE2CF 100%)',
    baseBg: '#F4ECE0',
    text: '#2D2419',
    muted: '#6A5842',
    accent: '#8B5A2B',
    border: '#DECDB4',
    isDark: false,
    overlayColor: '248, 243, 234',
  },
  {
    id: 'night_sky',
    name: 'Psalms Night Sky',
    description: 'Quiet starry backdrop for evening devotionals.',
    cssBackground:
      'radial-gradient(1.5px 1.5px at 20% 30%, rgba(255,255,255,0.55), transparent), radial-gradient(1.5px 1.5px at 72% 18%, rgba(251,191,36,0.6), transparent), radial-gradient(1px 1px at 42% 62%, rgba(255,255,255,0.45), transparent), radial-gradient(1.5px 1.5px at 84% 74%, rgba(255,255,255,0.45), transparent), radial-gradient(1px 1px at 14% 78%, rgba(251,191,36,0.4), transparent), linear-gradient(170deg, #0D1B2A 0%, #16243E 50%, #09121E 100%)',
    baseBg: '#0D1B2A',
    text: '#EEF2F8',
    muted: '#A8B8CE',
    accent: '#FBBF24',
    border: '#253954',
    isDark: true,
    overlayColor: '13, 27, 42',
  },
];

// 22 readable fonts (all backed by clean offline fallbacks)
export const BIBLE_FONT_OPTIONS: BibleFontOption[] = [
  { id: 'georgia', label: 'Georgia Classic', category: 'Serif', family: 'Georgia, "Times New Roman", serif' },
  { id: 'palatino', label: 'Palatino Scripture', category: 'Serif', family: '"Palatino Linotype", "Book Antiqua", Palatino, serif' },
  { id: 'garamond', label: 'EB Garamond', category: 'Serif', family: '"EB Garamond", Garamond, Georgia, serif', googleFont: 'EB+Garamond:ital,wght@0,400;0,600;1,400' },
  { id: 'merriweather', label: 'Merriweather', category: 'Serif', family: '"Merriweather", Georgia, serif', googleFont: 'Merriweather:ital,wght@0,400;0,700;1,400' },
  { id: 'lora', label: 'Lora Devotional', category: 'Serif', family: '"Lora", Georgia, serif', googleFont: 'Lora:ital,wght@0,400;0,600;1,400' },
  { id: 'libre_baskerville', label: 'Libre Baskerville', category: 'Serif', family: '"Libre Baskerville", Baskerville, Georgia, serif', googleFont: 'Libre+Baskerville:ital,wght@0,400;0,700;1,400' },
  { id: 'crimson_pro', label: 'Crimson Pro', category: 'Serif', family: '"Crimson Pro", Georgia, serif', googleFont: 'Crimson+Pro:ital,wght@0,400;0,600;1,400' },
  { id: 'source_serif', label: 'Source Serif 4', category: 'Serif', family: '"Source Serif 4", Georgia, serif', googleFont: 'Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400' },
  { id: 'literata', label: 'Literata Reading', category: 'Serif', family: '"Literata", Georgia, serif', googleFont: 'Literata:ital,opsz,wght@0,7..72,400;0,7..72,600;1,7..72,400' },
  { id: 'pt_serif', label: 'PT Serif', category: 'Serif', family: '"PT Serif", Georgia, serif', googleFont: 'PT+Serif:ital,wght@0,400;0,700;1,400' },
  { id: 'bitter', label: 'Bitter Slab', category: 'Serif', family: '"Bitter", Georgia, serif', googleFont: 'Bitter:wght@400;600' },
  { id: 'times', label: 'Times Traditional', category: 'Serif', family: '"Times New Roman", Times, serif' },
  { id: 'dm_sans', label: 'DM Sans', category: 'Sans-Serif', family: '"DM Sans", system-ui, -apple-system, sans-serif' },
  { id: 'plus_jakarta', label: 'Plus Jakarta Sans', category: 'Sans-Serif', family: '"Plus Jakarta Sans", system-ui, sans-serif' },
  { id: 'inter', label: 'Inter Clean', category: 'Sans-Serif', family: '"Inter", system-ui, -apple-system, sans-serif', googleFont: 'Inter:wght@400;600' },
  { id: 'open_sans', label: 'Open Sans', category: 'Humanist', family: '"Open Sans", system-ui, sans-serif', googleFont: 'Open+Sans:wght@400;600' },
  { id: 'nunito', label: 'Nunito Soft', category: 'Humanist', family: '"Nunito", system-ui, sans-serif', googleFont: 'Nunito:wght@400;600' },
  { id: 'atkinson', label: 'Atkinson Hyperlegible', category: 'Humanist', family: '"Atkinson Hyperlegible", system-ui, sans-serif', googleFont: 'Atkinson+Hyperlegible:wght@400;700' },
  { id: 'lato', label: 'Lato Balanced', category: 'Humanist', family: '"Lato", system-ui, sans-serif', googleFont: 'Lato:wght@400;700' },
  { id: 'source_sans', label: 'Source Sans 3', category: 'Sans-Serif', family: '"Source Sans 3", system-ui, sans-serif', googleFont: 'Source+Sans+3:wght@400;600' },
  { id: 'verdana', label: 'Verdana Wide', category: 'Humanist', family: 'Verdana, Geneva, sans-serif' },
  { id: 'jetbrains_mono', label: 'JetBrains Mono Study', category: 'Monospace', family: '"JetBrains Mono", ui-monospace, monospace' },
];

export const DEFAULT_BIBLE_APPEARANCE: BibleAppearanceSettings = {
  backgroundMode: 'solid',
  solidThemeId: 'parchment',
  gradientPresetId: 'morning_gold',
  customGradientFrom: '#FFFDF7',
  customGradientTo: '#F4E6CC',
  customGradientAngle: 135,
  wallpaperId: 'cross_lattice',
  backgroundOpacity: 0.85,
  fontId: 'georgia',
  fontSize: 17,
  lineHeight: 1.75,
  useCustomTextColor: false,
  customTextColor: '#2C2418',
};

function isHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

function clamp(num: unknown, min: number, max: number, fallback: number): number {
  const n = Number(num);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeBibleAppearance(raw: unknown): BibleAppearanceSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_BIBLE_APPEARANCE };
  const r = raw as Partial<BibleAppearanceSettings>;
  const mode: BibleBackgroundMode =
    r.backgroundMode === 'solid' || r.backgroundMode === 'gradient' || r.backgroundMode === 'wallpaper'
      ? r.backgroundMode
      : DEFAULT_BIBLE_APPEARANCE.backgroundMode;
  const solidThemeId = BIBLE_SOLID_THEMES.some((t) => t.id === r.solidThemeId)
    ? (r.solidThemeId as string)
    : DEFAULT_BIBLE_APPEARANCE.solidThemeId;
  const gradientPresetId =
    r.gradientPresetId === 'custom' || BIBLE_GRADIENT_PRESETS.some((g) => g.id === r.gradientPresetId)
      ? (r.gradientPresetId as string)
      : DEFAULT_BIBLE_APPEARANCE.gradientPresetId;
  const wallpaperId = BIBLE_WALLPAPERS.some((w) => w.id === r.wallpaperId)
    ? (r.wallpaperId as string)
    : DEFAULT_BIBLE_APPEARANCE.wallpaperId;
  const fontId = BIBLE_FONT_OPTIONS.some((f) => f.id === r.fontId)
    ? (r.fontId as string)
    : DEFAULT_BIBLE_APPEARANCE.fontId;

  return {
    backgroundMode: mode,
    solidThemeId,
    gradientPresetId,
    customGradientFrom: isHexColor(r.customGradientFrom)
      ? r.customGradientFrom
      : DEFAULT_BIBLE_APPEARANCE.customGradientFrom,
    customGradientTo: isHexColor(r.customGradientTo)
      ? r.customGradientTo
      : DEFAULT_BIBLE_APPEARANCE.customGradientTo,
    customGradientAngle: clamp(r.customGradientAngle, 0, 360, DEFAULT_BIBLE_APPEARANCE.customGradientAngle),
    wallpaperId,
    backgroundOpacity: clamp(r.backgroundOpacity, 0.1, 1, DEFAULT_BIBLE_APPEARANCE.backgroundOpacity),
    fontId,
    fontSize: clamp(r.fontSize, 12, 32, DEFAULT_BIBLE_APPEARANCE.fontSize),
    lineHeight: clamp(r.lineHeight, 1.3, 2.3, DEFAULT_BIBLE_APPEARANCE.lineHeight),
    useCustomTextColor: Boolean(r.useCustomTextColor),
    customTextColor: isHexColor(r.customTextColor)
      ? r.customTextColor
      : DEFAULT_BIBLE_APPEARANCE.customTextColor,
  };
}

export function loadBibleAppearance(): BibleAppearanceSettings {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_BIBLE_APPEARANCE };
  try {
    const raw = localStorage.getItem(BIBLE_APPEARANCE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BIBLE_APPEARANCE };
    return sanitizeBibleAppearance(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_BIBLE_APPEARANCE };
  }
}

export function saveBibleAppearance(settings: BibleAppearanceSettings): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(BIBLE_APPEARANCE_STORAGE_KEY, JSON.stringify(sanitizeBibleAppearance(settings)));
  } catch {
    // ignore storage quota errors
  }
}

export function isColorDark(hex: string): boolean {
  if (!isHexColor(hex)) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.5;
}

export function resolveBibleReaderStyle(settings: BibleAppearanceSettings): {
  background: string;
  overlayBg?: string;
  textColor: string;
  mutedColor: string;
  accentColor: string;
  borderColor: string;
  isDark: boolean;
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
} {
  const font = BIBLE_FONT_OPTIONS.find((f) => f.id === settings.fontId) || BIBLE_FONT_OPTIONS[0];
  let background = '#FAF4E8';
  let overlayBg: string | undefined;
  let textColor = '#2C2418';
  let mutedColor = '#6B5B45';
  let accentColor = '#9A6324';
  let borderColor = '#E6D8C0';
  let isDark = false;

  if (settings.backgroundMode === 'solid') {
    const theme = BIBLE_SOLID_THEMES.find((t) => t.id === settings.solidThemeId) || BIBLE_SOLID_THEMES[1];
    background = theme.bg;
    textColor = theme.text;
    mutedColor = theme.muted;
    accentColor = theme.accent;
    borderColor = theme.border;
    isDark = theme.isDark;
  } else if (settings.backgroundMode === 'gradient') {
    if (settings.gradientPresetId === 'custom') {
      background = `linear-gradient(${settings.customGradientAngle}deg, ${settings.customGradientFrom}, ${settings.customGradientTo})`;
      isDark = isColorDark(settings.customGradientFrom) || isColorDark(settings.customGradientTo);
      textColor = isDark ? '#F1F5F9' : '#1E293B';
      mutedColor = isDark ? '#CBD5E1' : '#475569';
      accentColor = isDark ? '#FBBF24' : '#9A6324';
      borderColor = isDark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.14)';
    } else {
      const preset =
        BIBLE_GRADIENT_PRESETS.find((g) => g.id === settings.gradientPresetId) || BIBLE_GRADIENT_PRESETS[0];
      background = `linear-gradient(${preset.angle}deg, ${preset.from}, ${preset.to})`;
      textColor = preset.text;
      mutedColor = preset.muted;
      accentColor = preset.accent;
      borderColor = preset.border;
      isDark = preset.isDark;
    }
  } else {
    const wp = BIBLE_WALLPAPERS.find((w) => w.id === settings.wallpaperId) || BIBLE_WALLPAPERS[2];
    background = wp.cssBackground;
    // Lower opacity shows more of the wallpaper; higher opacity improves text readability veil
    const veilAlpha = Math.min(0.92, Math.max(0.08, settings.backgroundOpacity));
    overlayBg = `rgba(${wp.overlayColor}, ${veilAlpha.toFixed(2)})`;
    textColor = wp.text;
    mutedColor = wp.muted;
    accentColor = wp.accent;
    borderColor = wp.border;
    isDark = wp.isDark;
  }

  return {
    background,
    overlayBg,
    textColor: settings.useCustomTextColor ? settings.customTextColor : textColor,
    mutedColor,
    accentColor,
    borderColor,
    isDark,
    fontFamily: font.family,
    fontSize: settings.fontSize,
    lineHeight: settings.lineHeight,
  };
}

const loadedGoogleFonts = new Set<string>();

export function ensureGoogleFontLoaded(font: BibleFontOption): void {
  if (!font.googleFont || typeof document === 'undefined' || loadedGoogleFonts.has(font.id)) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const linkId = `ecclesia-font-${font.id}`;
  if (document.getElementById(linkId)) {
    loadedGoogleFonts.add(font.id);
    return;
  }
  const link = document.createElement('link');
  link.id = linkId;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${font.googleFont}&display=swap`;
  document.head.appendChild(link);
  loadedGoogleFonts.add(font.id);
}
