export type BibleAppearance = {
  themeId: string;
  background: string;
  gradientEnd: string;
  gradientPosition: number;
  opacity: number;
  wallpaper: string;
  customBackground: string;
  fontId: string;
  fontSize: number;
  textColor: string;
};
export type BibleFontOption = { id: string; label: string; family: string; category: "Serif" | "Sans" | "Display" | "Traditional" };

export const BIBLE_SOLID_THEMES = [
  { id: "paper", label: "Paper", color: "#fffdf7" },
  { id: "forest", label: "Forest green", color: "#173d32" },
  { id: "ocean", label: "Ocean blue", color: "#142f50" },
  { id: "sky", label: "Sky blue", color: "#dceef8" },
  { id: "sage", label: "Sage", color: "#dce8d8" },
  { id: "mint", label: "Mint", color: "#d9f2e6" },
  { id: "lavender", label: "Lavender", color: "#e9e2f5" },
  { id: "rose", label: "Rose", color: "#f4e0e4" },
  { id: "sand", label: "Sand", color: "#eadcc5" },
  { id: "charcoal", label: "Charcoal", color: "#20252c" },
  { id: "midnight", label: "Midnight", color: "#101827" },
  { id: "plum", label: "Plum", color: "#40233f" },
] as const;

// These are distinct CSS/system font families; Android WebView uses the device's
// installed font fallback where a named desktop family is unavailable.
export const BIBLE_READING_FONTS: readonly BibleFontOption[] = [
  { id: "serif", label: "Classic Serif", family: "serif", category: "Serif" },
  { id: "sans", label: "Clean Sans", family: "sans-serif", category: "Sans" },
  { id: "system", label: "System", family: "system-ui, sans-serif", category: "Sans" },
  { id: "georgia", label: "Georgia", family: "Georgia, serif", category: "Serif" },
  { id: "times", label: "Times New Roman", family: "'Times New Roman', serif", category: "Traditional" },
  { id: "palatino", label: "Palatino", family: "Palatino, 'Book Antiqua', serif", category: "Serif" },
  { id: "garamond", label: "Garamond", family: "Garamond, serif", category: "Traditional" },
  { id: "bookman", label: "Bookman", family: "'Bookman Old Style', serif", category: "Serif" },
  { id: "baskerville", label: "Baskerville", family: "Baskerville, serif", category: "Traditional" },
  { id: "arial", label: "Arial", family: "Arial, sans-serif", category: "Sans" },
  { id: "helvetica", label: "Helvetica", family: "Helvetica, Arial, sans-serif", category: "Sans" },
  { id: "verdana", label: "Verdana", family: "Verdana, sans-serif", category: "Sans" },
  { id: "tahoma", label: "Tahoma", family: "Tahoma, sans-serif", category: "Sans" },
  { id: "trebuchet", label: "Trebuchet", family: "'Trebuchet MS', sans-serif", category: "Sans" },
  { id: "courier", label: "Courier New", family: "'Courier New', monospace", category: "Display" },
  { id: "monospace", label: "Monospace", family: "monospace", category: "Display" },
  { id: "cursive", label: "Cursive", family: "cursive", category: "Display" },
  { id: "fantasy", label: "Fantasy", family: "fantasy", category: "Display" },
  { id: "condensed", label: "Condensed Sans", family: "'Arial Narrow', 'Roboto Condensed', sans-serif", category: "Sans" },
  { id: "rounded", label: "Rounded", family: "'Arial Rounded MT Bold', 'Trebuchet MS', sans-serif", category: "Display" },
];

export const BIBLE_WALLPAPERS = [
  { id: "sunrise", label: "Morning light", background: "linear-gradient(145deg, #f7d9a5 0%, #f5eee0 48%, #d8e7e6 100%)" },
  { id: "mountain", label: "Mountain peace", background: "linear-gradient(165deg, #9db7c4 0%, #d9e2df 46%, #617b79 100%)" },
  { id: "olive", label: "Olive garden", background: "linear-gradient(145deg, #dce5d1 0%, #a9b99b 52%, #536d55 100%)" },
  { id: "cross", label: "Cross in the light", background: "linear-gradient(155deg, #172b46 0%, #7e8b9a 50%, #f0d9a9 100%)" },
] as const;

export const DEFAULT_BIBLE_APPEARANCE: BibleAppearance = {
  themeId: "paper", background: "#fffdf7", gradientEnd: "#dceef8",
  gradientPosition: 50, opacity: 100, wallpaper: "sunrise",
  customBackground: "#fffdf7", fontId: "serif", fontSize: 18, textColor: "#20242b",
};

export function normalizeBibleAppearance(value: unknown): BibleAppearance {
  const input = value && typeof value === "object" ? value as Partial<BibleAppearance> : {};
  const validFont = BIBLE_READING_FONTS.some((font) => font.id === input.fontId);
  const validTheme = BIBLE_SOLID_THEMES.some((theme) => theme.id === input.themeId) ||
    ["gradient", "wallpaper", "custom"].includes(input.themeId || "");
  const validWallpaper = BIBLE_WALLPAPERS.some((item) => item.id === input.wallpaper);
  const color = (candidate: unknown, fallback: string) =>
    typeof candidate === "string" && /^#[0-9a-f]{6}$/i.test(candidate) ? candidate : fallback;
  return {
    themeId: validTheme ? input.themeId! : DEFAULT_BIBLE_APPEARANCE.themeId,
    background: color(input.background, DEFAULT_BIBLE_APPEARANCE.background),
    gradientEnd: color(input.gradientEnd, DEFAULT_BIBLE_APPEARANCE.gradientEnd),
    gradientPosition: typeof input.gradientPosition === "number" ? Math.min(100, Math.max(0, input.gradientPosition)) : 50,
    opacity: typeof input.opacity === "number" ? Math.min(100, Math.max(0, input.opacity)) : 100,
    wallpaper: validWallpaper ? input.wallpaper! : DEFAULT_BIBLE_APPEARANCE.wallpaper,
    customBackground: color(input.customBackground, DEFAULT_BIBLE_APPEARANCE.customBackground),
    fontId: validFont ? input.fontId! : DEFAULT_BIBLE_APPEARANCE.fontId,
    fontSize: typeof input.fontSize === "number" ? Math.min(32, Math.max(14, input.fontSize)) : DEFAULT_BIBLE_APPEARANCE.fontSize,
    textColor: color(input.textColor, DEFAULT_BIBLE_APPEARANCE.textColor),
  };
}

export function bibleBackgroundStyle(appearance: BibleAppearance): { background: string; backgroundColor: string } {
  const alpha = Math.min(1, Math.max(0.1, appearance.opacity / 100));
  const overlay = `rgba(255,255,255,${(1 - alpha).toFixed(2)})`;
  if (appearance.themeId === "gradient") {
    return { background: `linear-gradient(135deg, ${overlay}, ${overlay}), linear-gradient(135deg, ${appearance.background}, ${appearance.gradientEnd} ${appearance.gradientPosition}%)`, backgroundColor: appearance.background };
  }
  if (appearance.themeId === "wallpaper") {
    const wallpaper = BIBLE_WALLPAPERS.find((item) => item.id === appearance.wallpaper) || BIBLE_WALLPAPERS[0];
    const cross = appearance.wallpaper === "cross"
      ? "linear-gradient(90deg, transparent 47%, rgba(255,255,255,.32) 47%, rgba(255,255,255,.32) 53%, transparent 53%), linear-gradient(0deg, transparent 57%, rgba(255,255,255,.32) 57%, rgba(255,255,255,.32) 62%, transparent 62%), "
      : "";
    return { background: `linear-gradient(0deg, ${overlay}, ${overlay}), ${cross}${wallpaper.background}`, backgroundColor: appearance.background };
  }
  const solid = BIBLE_SOLID_THEMES.find((item) => item.id === appearance.themeId);
  const base = appearance.themeId === "custom" ? appearance.customBackground : solid?.color || appearance.background;
  return { background: `linear-gradient(0deg, ${base}${Math.round(alpha * 255).toString(16).padStart(2, "0")}, ${base}${Math.round(alpha * 255).toString(16).padStart(2, "0")})`, backgroundColor: base };
}
