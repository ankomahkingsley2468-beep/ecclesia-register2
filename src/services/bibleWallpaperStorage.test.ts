import test from "node:test";
import assert from "node:assert/strict";
import { BIBLE_WALLPAPER_DISCOVERY, googleImagesSearchUrl } from "./bibleWallpaperStorage";

test("Christian wallpaper discovery offers twenty distinct search choices", () => {
  assert.equal(BIBLE_WALLPAPER_DISCOVERY.length, 20);
  assert.equal(new Set(BIBLE_WALLPAPER_DISCOVERY.map((item) => item.id)).size, 20);
  assert.equal(new Set(BIBLE_WALLPAPER_DISCOVERY.map((item) => item.search)).size, 20);
  assert.ok(BIBLE_WALLPAPER_DISCOVERY.some((item) => item.id === "cross-rocks"));
  assert.ok(BIBLE_WALLPAPER_DISCOVERY.some((item) => item.id === "jesus-glory"));
});

test("Google Images search URL encodes the user's selected wallpaper style", () => {
  const url = googleImagesSearchUrl("cross on mountain & sunrise");
  assert.ok(url.startsWith("https://www.google.com/search?tbm=isch&q="));
  assert.ok(url.includes(encodeURIComponent("cross on mountain & sunrise")));
});
