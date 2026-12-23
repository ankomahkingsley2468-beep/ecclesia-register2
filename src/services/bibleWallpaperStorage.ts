export type BibleWallpaperDiscovery = { id: string; label: string; search: string };

// Search shortcuts open Google Images. Results are selected and downloaded by the user;
// the app does not scrape or redistribute third-party images.
export const BIBLE_WALLPAPER_DISCOVERY: readonly BibleWallpaperDiscovery[] = [
  { id: "cross-rocks", label: "Cross among dark rocks", search: "Christian cross dark rocks dramatic sky wallpaper" },
  { id: "cross-storm", label: "Cross beneath storm clouds", search: "cross silhouette dramatic storm clouds Christian wallpaper" },
  { id: "cross-hill", label: "Cross on a sunny hill", search: "wooden cross hill trees blue sky Christian wallpaper" },
  { id: "cross-mountain", label: "Cross on a mountain", search: "cross on mountain glowing cloudy sky Christian wallpaper" },
  { id: "jesus-glory", label: "Jesus in radiant clouds", search: "Jesus Christ radiant clouds Christian wallpaper" },
  { id: "sunrise-cross", label: "Sunrise behind the cross", search: "cross sunrise golden light Christian wallpaper" },
  { id: "sunset-cross", label: "Cross at sunset", search: "cross silhouette sunset mountain Christian wallpaper" },
  { id: "wooden-cross", label: "Rustic wooden cross", search: "rustic wooden cross nature Christian wallpaper" },
  { id: "bible-light", label: "Open Bible in warm light", search: "open Bible warm sunlight Christian wallpaper" },
  { id: "bible-coffee", label: "Quiet Bible study", search: "Bible study peaceful morning table Christian wallpaper" },
  { id: "prayer-hands", label: "Hands in prayer", search: "hands praying soft light Christian wallpaper" },
  { id: "worship-sky", label: "Worship beneath the sky", search: "Christian worship silhouette sunset sky wallpaper" },
  { id: "olive-garden", label: "Olive garden peace", search: "olive garden biblical landscape Christian wallpaper" },
  { id: "galilee", label: "Sea of Galilee", search: "Sea of Galilee biblical landscape Christian wallpaper" },
  { id: "shepherd", label: "The Good Shepherd", search: "Good Shepherd Jesus sheep Christian art wallpaper" },
  { id: "crown-thorns", label: "Crown of thorns and light", search: "crown of thorns cross light Christian wallpaper" },
  { id: "empty-tomb", label: "Resurrection morning", search: "empty tomb resurrection sunrise Christian wallpaper" },
  { id: "dove", label: "Dove in the clouds", search: "white dove clouds Holy Spirit Christian wallpaper" },
  { id: "waterfall-cross", label: "Cross by flowing water", search: "cross waterfall forest Christian wallpaper" },
  { id: "night-cross", label: "Cross under a starry sky", search: "cross starry night sky Christian wallpaper" },
];

export function googleImagesSearchUrl(query: string): string {
  return "https://www.google.com/search?tbm=isch&q=" + encodeURIComponent(query.trim());
}

const DB_NAME = "ecclesia-bible-wallpapers";
const STORE = "images";
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("Image storage is unavailable on this device."));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open wallpaper storage."));
  });
}
export async function saveCustomBibleWallpaper(blob: Blob): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(blob, "selected");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Could not save the selected wallpaper."));
    tx.onabort = () => reject(tx.error || new Error("Wallpaper save was cancelled."));
  });
  db.close();
}
export async function loadCustomBibleWallpaper(): Promise<Blob | null> {
  const db = await openDb();
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).get("selected");
    request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
    request.onerror = () => reject(request.error || new Error("Could not load the saved wallpaper."));
  });
  db.close();
  return blob;
}
export async function clearCustomBibleWallpaper(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete("selected");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Could not remove the selected wallpaper."));
  });
  db.close();
}
