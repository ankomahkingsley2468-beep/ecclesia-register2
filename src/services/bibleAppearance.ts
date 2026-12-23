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
  { id: "abel", label: "Abel", family: '"Bible-Abel", serif', category: "Sans" },
  { id: "assistant", label: "Assistant", family: '"Bible-Assistant", sans-serif', category: "Sans" },
  { id: "cabin", label: "Cabin", family: '"Bible-Cabin", sans-serif', category: "Sans" },
  { id: "figtree", label: "Figtree", family: '"Bible-Figtree", sans-serif', category: "Sans" },
  { id: "karla", label: "Karla", family: '"Bible-Karla", sans-serif', category: "Sans" },
  { id: "manrope", label: "Manrope", family: '"Bible-Manrope", sans-serif', category: "Sans" },
  { id: "nunito", label: "Nunito", family: '"Bible-Nunito", sans-serif', category: "Sans" },
  { id: "quicksand", label: "Quicksand", family: '"Bible-Quicksand", sans-serif', category: "Sans" },
  { id: "rubik", label: "Rubik", family: '"Bible-Rubik", sans-serif', category: "Sans" },
  { id: "varela", label: "Varela", family: '"Bible-Varela", sans-serif', category: "Sans" },
  { id: "zilla", label: "Zilla Slab", family: '"Bible-ZillaSlab", serif', category: "Serif" },
  { id: "dmsans", label: "DM Sans", family: '"Bible-DMSans", sans-serif', category: "Sans" },
  { id: "urbanist", label: "Urbanist", family: '"Bible-Urbanist", sans-serif', category: "Sans" },
  { id: "jost", label: "Jost", family: '"Bible-Jost", sans-serif', category: "Sans" },
  { id: "lora", label: "Lora", family: '"Bible-Lora", serif', category: "Serif" },
  { id: "crimson", label: "Crimson Text", family: '"Bible-CrimsonText", serif', category: "Traditional" },
  { id: "baskerville", label: "Libre Baskerville", family: '"Bible-LibreBaskerville", serif', category: "Serif" },
  { id: "playfair", label: "Playfair Display", family: '"Bible-PlayfairDisplay", serif', category: "Display" },
  { id: "bitter", label: "Bitter", family: '"Bible-Bitter", serif', category: "Serif" },
  { id: "cardo", label: "Cardo", family: '"Bible-Cardo", serif', category: "Traditional" },
];

export const BIBLE_WALLPAPERS = [
  { id: "sunrise", label: "Morning light", background: "linear-gradient(145deg, #f7d9a5 0%, #f5eee0 48%, #d8e7e6 100%)" },
  { id: "mountain", label: "Mountain peace", background: "linear-gradient(165deg, #9db7c4 0%, #d9e2df 46%, #617b79 100%)" },
  { id: "olive", label: "Olive garden", background: "linear-gradient(145deg, #dce5d1 0%, #a9b99b 52%, #536d55 100%)" },
  { id: "cross", label: "Cross in the light", background: "linear-gradient(155deg, #172b46 0%, #7e8b9a 50%, #f0d9a9 100%)" },
  { id: "open-bible", label: "Open Bible", background: "radial-gradient(ellipse at 50% 78%, #fff9e9 0%, #d7c7a7 35%, transparent 36%), linear-gradient(145deg, #4a5b70 0%, #c2b49b 100%)" },
  { id: "peace", label: "Peaceful creation", background: "linear-gradient(180deg, #b6d4df 0%, #edf1df 48%, #78967b 100%)" },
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
    ["gradient", "wallpaper", "custom", "custom-image"].includes(input.themeId || "");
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

function toRgba(hex: string, alpha: number): string {
  const value = hex.replace("#", "");
  const red = parseInt(value.slice(0, 2), 16);
  const green = parseInt(value.slice(2, 4), 16);
  const blue = parseInt(value.slice(4, 6), 16);
  return `rgba(${red},${green},${blue},${Math.min(1, Math.max(0, alpha)).toFixed(2)})`;
}

export function bibleContrastRatio(textHex: string, backgroundHex: string): number {
  const luminance = (hex: string) => {
    const value = hex.replace("#", "");
    const channels = [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16) / 255)
      .map((channel) => channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4));
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const first = luminance(textHex);
  const second = luminance(backgroundHex);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

export function bibleBackgroundStyle(appearance: BibleAppearance, customWallpaperUrl?: string | null): { background: string; backgroundColor: string } {
  const alpha = appearance.opacity / 100;
  if (appearance.themeId === "gradient") {
    return {
      background: `linear-gradient(135deg, ${toRgba(appearance.background, alpha)}, ${toRgba(appearance.gradientEnd, alpha)} ${appearance.gradientPosition}%)`,
      backgroundColor: "transparent",
    };
  }
  if (appearance.themeId === "custom-image" && customWallpaperUrl) {
    const overlay = (1 - alpha).toFixed(2);
    return { background: `linear-gradient(rgba(255,255,255,${overlay}), rgba(255,255,255,${overlay})), url("${customWallpaperUrl}") center / cover no-repeat`, backgroundColor: "#fffdf7" };
  }
  if (appearance.themeId === "wallpaper") {
    const wallpaper = BIBLE_WALLPAPERS.find((item) => item.id === appearance.wallpaper) || BIBLE_WALLPAPERS[0];
    const cross = appearance.wallpaper === "cross"
      ? "linear-gradient(90deg, transparent 47%, rgba(255,255,255,.32) 47%, rgba(255,255,255,.32) 53%, transparent 53%), linear-gradient(0deg, transparent 57%, rgba(255,255,255,.32) 57%, rgba(255,255,255,.32) 62%, transparent 62%), "
      : "";
    return {
      background: `linear-gradient(0deg, rgba(255,255,255,${(1 - alpha).toFixed(2)}), rgba(255,255,255,${(1 - alpha).toFixed(2)})), ${cross}${wallpaper.background}`,
      backgroundColor: "transparent",
    };
  }
  const solid = BIBLE_SOLID_THEMES.find((item) => item.id === appearance.themeId);
  const base = appearance.themeId === "custom" ? appearance.customBackground : solid?.color || appearance.background;
  return { background: `linear-gradient(0deg, ${toRgba(base, alpha)}, ${toRgba(base, alpha)})`, backgroundColor: "transparent" };
}
