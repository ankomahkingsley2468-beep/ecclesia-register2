export const BUNDLED_BIBLE_FILES = {
  KJV: 'kjv',
  WEB: 'web',
  ASV: 'asv',
  BBE: 'bbe',
  TWI_ASANTE: 'twi_asante',
} as const;

export type BundledBibleId = keyof typeof BUNDLED_BIBLE_FILES;

export interface BundledBibleSelection {
  id: BundledBibleId;
  file: (typeof BUNDLED_BIBLE_FILES)[BundledBibleId];
}

/**
 * Resolve the smallest bundled corpus set needed for the current reader view.
 * Imported/custom translations and the starter Twi sample do not trigger a
 * bundled full-corpus download.
 */
export function selectBundledBibleFiles(
  primaryId: string,
  compareMode: boolean,
  compareId: string,
): BundledBibleSelection[] {
  const ids = [...new Set([primaryId, ...(compareMode ? [compareId] : [])])];
  return ids.flatMap((id) => {
    if (!Object.prototype.hasOwnProperty.call(BUNDLED_BIBLE_FILES, id)) return [];
    const bundledId = id as BundledBibleId;
    return [{ id: bundledId, file: BUNDLED_BIBLE_FILES[bundledId] }];
  });
}
