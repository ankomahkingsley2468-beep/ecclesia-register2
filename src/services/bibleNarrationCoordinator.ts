/**
 * Platform-neutral routing contract for Bible narration.
 *
 * Native Android and Web Worker implementations are deliberately adapters;
 * this module does not invoke a device engine or claim that an uninstalled
 * model is available.
 */
export type NarratorEngine = "device-tts" | "tiny-voca-worker" | "sherpa-onnx";

export type NarratorAvailability =
  | "ready"
  | "not-installed"
  | "unsupported"
  | "error";

export interface NarratorVoice {
  id: string;
  label: string;
  presentation?: "female" | "male" | "neutral";
  language: string;
  accent?: string;
}

export interface NarratorDescriptor {
  id: string;
  label: string;
  engine: NarratorEngine;
  availability: NarratorAvailability;
  languages: readonly string[];
  voices: readonly NarratorVoice[];
  downloadBytes?: number;
  sourceUrl?: string;
  licence?: string;
}

export interface NarratorResolution {
  narrator: NarratorDescriptor | null;
  requestedId: string;
  selectedId: string | null;
  usedFallback: boolean;
  reason: "selected" | "default" | "unavailable" | "unsupported-language" | "fallback-unavailable";
}

/**
 * Resolve a user's narrator choice without silently selecting an unavailable
 * model. Device TTS is the default and fallback only when its adapter is ready.
 */
export function resolveBibleNarrator(options: {
  requestedId?: string | null;
  narrators: readonly NarratorDescriptor[];
  defaultId: string;
  language: string;
}): NarratorResolution {
  const { requestedId, narrators, defaultId, language } = options;
  const requested = requestedId ?? defaultId;
  const byId = new Map(narrators.map((narrator) => [narrator.id, narrator]));
  const requestedNarrator = byId.get(requested);

  const supportsLanguage = (narrator: NarratorDescriptor) =>
    narrator.languages.some((supported) =>
      supported.toLowerCase() === language.toLowerCase()
    );

  if (
    requestedNarrator &&
    requestedNarrator.availability === "ready" &&
    supportsLanguage(requestedNarrator)
  ) {
    return {
      narrator: requestedNarrator,
      requestedId: requested,
      selectedId: requestedNarrator.id,
      usedFallback: false,
      reason: requestedId ? "selected" : "default",
    };
  }

  const defaultNarrator = byId.get(defaultId);
  if (
    defaultNarrator &&
    defaultNarrator.availability === "ready" &&
    supportsLanguage(defaultNarrator)
  ) {
    const reason =
      requestedNarrator && requestedNarrator.availability === "ready"
        ? "unsupported-language"
        : requestedId
          ? "unavailable"
          : "default";
    return {
      narrator: defaultNarrator,
      requestedId: requested,
      selectedId: defaultNarrator.id,
      usedFallback: requested !== defaultId,
      reason,
    };
  }

  return {
    narrator: null,
    requestedId: requested,
    selectedId: null,
    usedFallback: false,
    reason: "fallback-unavailable",
  };
}
