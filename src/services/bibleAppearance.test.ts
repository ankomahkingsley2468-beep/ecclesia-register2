import test from "node:test";
import assert from "node:assert/strict";
import {
  BIBLE_READING_FONTS, BIBLE_SOLID_THEMES, BIBLE_WALLPAPERS,
  DEFAULT_BIBLE_APPEARANCE, normalizeBibleAppearance, bibleBackgroundStyle, bibleContrastRatio
} from "./bibleAppearance";

test("Bible appearance catalogue provides twelve solid themes and twenty bundled fonts", () => {
  assert.equal(BIBLE_SOLID_THEMES.length, 12);
  assert.equal(BIBLE_READING_FONTS.length, 20);
  assert.equal(new Set(BIBLE_READING_FONTS.map((font) => font.id)).size, 20);
  assert.ok(BIBLE_READING_FONTS.every((font) => font.family.startsWith('"Bible-')));
  assert.ok(BIBLE_SOLID_THEMES.some((theme) => theme.color === "#173d32"));
  assert.ok(BIBLE_SOLID_THEMES.some((theme) => theme.color === "#142f50"));
});

test("appearance normalization clamps ranges and rejects unknown options", () => {
  const normalized = normalizeBibleAppearance({
    themeId: "gradient", gradientPosition: 120, opacity: -10,
    fontId: "unknown-font", fontSize: 100, background: "red"
  });
  assert.equal(normalized.gradientPosition, 100);
  assert.equal(normalized.opacity, 0);
  assert.equal(normalized.fontId, DEFAULT_BIBLE_APPEARANCE.fontId);
  assert.equal(normalized.fontSize, 32);
  assert.equal(normalized.background, DEFAULT_BIBLE_APPEARANCE.background);
});

test("wallpaper selection resolves to a local background without network URLs", () => {
  assert.ok(BIBLE_WALLPAPERS.length >= 6);
  const result = bibleBackgroundStyle({ ...DEFAULT_BIBLE_APPEARANCE, themeId: "wallpaper", wallpaper: "cross" });
  assert.match(result.background, /^linear-gradient/);
  assert.doesNotMatch(result.background, /https?:/);
  assert.equal(normalizeBibleAppearance({ opacity: 0 }).opacity, 0);
});

test("gradient settings produce the selected blend and colour values", () => {
  const result = bibleBackgroundStyle({
    ...DEFAULT_BIBLE_APPEARANCE, themeId: "gradient",
    background: "#123456", gradientEnd: "#abcdef", gradientPosition: 65
  });
  assert.match(result.background, /rgba\(18,52,86,1\.00\)/);
  assert.match(result.background, /rgba\(171,205,239,1\.00\) 65%/);
});

test("text contrast helper flags low contrast and accepts readable black on white", () => {
  assert.equal(bibleContrastRatio("#000000", "#ffffff"), 21);
  assert.ok(bibleContrastRatio("#777777", "#ffffff") < 4.5);
});


test("custom gallery wallpaper uses the selected local image with a readability overlay", () => {
  const normalized = normalizeBibleAppearance({ themeId: "custom-image", opacity: 72 });
  assert.equal(normalized.themeId, "custom-image");
  const result = bibleBackgroundStyle(normalized, "blob:ecclesia-gallery-wallpaper");
  assert.match(result.background, /linear-gradient\(rgba\(255,255,255,0\.28\)/);
  assert.match(result.background, /blob:ecclesia-gallery-wallpaper/);
  assert.doesNotMatch(result.background, /https?:/);
});
