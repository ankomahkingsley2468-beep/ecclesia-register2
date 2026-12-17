import { readGGUF, TinyVoca } from '../vendor/tiny-voca/tiny-voca.js';
import { fromGGUF } from '../vendor/tiny-voca/dizione/engine.js';
import { limited, utterancesOf } from '../vendor/tiny-voca/text.js';

type RequestMessage =
  | { type: 'load'; modelUrl: string }
  | { type: 'play'; verses: string[]; voice: string; speed: number }
  | { type: 'next' }
  | { type: 'seek'; index: number }
  | { type: 'stop' };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<RequestMessage>) => void) | null;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
};

let voca: InstanceType<typeof TinyVoca> | null = null;
let phonemizer: Awaited<ReturnType<typeof fromGGUF>> | null = null;
let verseQueue: string[] = [];
let verseIndex = 0;
let voice = 'M2';
let speed = 1;
let runId = 0;
let loaded = false;

async function loadModel(modelUrl: string) {
  if (loaded) {
    scope.postMessage({ type: 'ready', voices: voca?.voices ?? [] });
    return;
  }
  const response = await fetch(modelUrl, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Narrator model request failed (HTTP ${response.status}).`);
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== 7_988_384) throw new Error('Narrator model size did not match its pinned manifest.');
  const file = readGGUF(bytes);
  const model = new TinyVoca(file);
  const words = await fromGGUF(file);
  voca = model;
  phonemizer = words;
  loaded = true;
  scope.postMessage({ type: 'ready', voices: model.voices, modelBytes: bytes.byteLength });
}

function generateNext(expectedRun: number) {
  if (!voca || !phonemizer) throw new Error('The neural narrator has not been loaded.');
  if (expectedRun !== runId) return;
  if (verseIndex >= verseQueue.length) {
    scope.postMessage({ type: 'complete', runId });
    return;
  }

  const currentIndex = verseIndex;
  const utterances = utterancesOf(
    verseQueue[currentIndex],
    phonemizer,
    voca.config.max_tokens - 12
  );
  const chunks = utterances.map(({ ids, stress }, seed) =>
    limited(voca!.synthesize(ids, stress, { voice: voice === 'F2' ? 0 : 1, speed, seed: currentIndex * 100 + seed }).audio)
  );
  const sampleCount = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const combined = new Float32Array(sampleCount);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.length;
  }
  scope.postMessage({
    type: 'verse-audio',
    runId,
    verseIndex: currentIndex,
    sampleRate: voca.config.sample_rate,
    samples: combined.buffer,
  }, [combined.buffer]);
}

scope.onmessage = (event) => {
  const message = event.data;
  try {
    if (message.type === 'load') {
      void loadModel(message.modelUrl).catch((error) => {
        scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Could not load the narrator model.' });
      });
      return;
    }
    if (message.type === 'stop') {
      runId += 1;
      verseQueue = [];
      verseIndex = 0;
      scope.postMessage({ type: 'stopped' });
      return;
    }
    if (message.type === 'play') {
      if (!loaded) throw new Error('Download and install the offline narrator model first.');
      runId += 1;
      verseQueue = message.verses.filter((verse) => verse.trim().length > 0);
      verseIndex = 0;
      voice = message.voice === 'F2' ? 'F2' : 'M2';
      speed = Math.min(1.5, Math.max(0.8, Number(message.speed) || 1));
      generateNext(runId);
      return;
    }
    if (message.type === 'next') {
      verseIndex += 1;
      generateNext(runId);
      return;
    }
    if (message.type === 'seek') {
      runId += 1;
      verseIndex = Math.max(0, Math.min(verseQueue.length - 1, Math.trunc(message.index)));
      generateNext(runId);
    }
  } catch (error) {
    scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Neural narration failed.' });
  }
};
