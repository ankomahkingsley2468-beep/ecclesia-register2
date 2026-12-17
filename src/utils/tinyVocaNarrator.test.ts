import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { limited, utterancesOf, wav } from '../vendor/tiny-voca/text.js';

const simplePhonemizer = {
  phonemize(text: string) {
    const ids = Array.from(text).map((char) => char.codePointAt(0) || 0);
    return {
      ids,
      stress: ids.map(() => 0),
      symbols: ids.map(() => 'AH'),
    };
  },
};

describe('tiny-voca offline narrator text pipeline', () => {
  it('splits long Bible text into utterances that fit the model token limit', () => {
    const text = 'The Lord is my shepherd and I shall not want. He makes me lie down in green pastures.';
    const utterances = utterancesOf(text, simplePhonemizer, 24);

    assert.ok(utterances.length > 1);
    assert.ok(utterances.every((item) => item.ids.length <= 24));
    assert.ok(utterances.every((item) => item.stress.length === item.ids.length));
  });

  it('normalizes an unpunctuated final phrase without dropping its final word', () => {
    const utterances = utterancesOf('The Lord is faithful', simplePhonemizer, 128);
    assert.equal(utterances.length, 1);
    assert.equal(utterances[0].ids.length, 'The Lord is faithful.'.length);
  });

  it('limits synthesized audio peaks to a safe PCM range', () => {
    const audio = limited(new Float32Array([0.2, 1.4, -1.2]));
    assert.ok(Math.max(...audio) <= 0.991);
    assert.ok(Math.min(...audio) >= -0.991);
  });

  it('writes a valid mono 24 kHz PCM16 WAV container', () => {
    const bytes = new Uint8Array(wav(new Float32Array([0, 0.25, -0.25]), 24000));
    const view = new DataView(bytes.buffer);
    const tag = (offset: number) =>
      String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);

    assert.equal(tag(0), 'RIFF');
    assert.equal(tag(8), 'WAVE');
    assert.equal(view.getUint16(22, true), 1);
    assert.equal(view.getUint32(24, true), 24000);
    assert.equal(view.getUint16(34, true), 16);
    assert.equal(view.getUint32(40, true), 6);
  });
});
