import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { encodePcm16Wav, resampleLinear } from './audioWav';

describe('audioWav PCM16 WAV encoder', () => {
  it('encodes valid 16 kHz mono PCM16 RIFF WAV headers and clamped samples', () => {
    const samples = new Float32Array([0, 0.5, -0.5, 2.5, -2.5]);
    const wav = encodePcm16Wav(samples, 16000);

    assert.equal(wav.byteLength, 44 + samples.length * 2);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    const tag = (offset: number) =>
      String.fromCharCode(wav[offset], wav[offset + 1], wav[offset + 2], wav[offset + 3]);

    assert.equal(tag(0), 'RIFF');
    assert.equal(view.getUint32(4, true), 36 + samples.length * 2);
    assert.equal(tag(8), 'WAVE');
    assert.equal(tag(12), 'fmt ');
    assert.equal(view.getUint32(16, true), 16);
    assert.equal(view.getUint16(20, true), 1); // PCM
    assert.equal(view.getUint16(22, true), 1); // Mono
    assert.equal(view.getUint32(24, true), 16000);
    assert.equal(view.getUint16(34, true), 16);
    assert.equal(tag(36), 'data');
    assert.equal(view.getUint32(40, true), samples.length * 2);

    assert.equal(view.getInt16(44, true), 0);
    assert.ok(view.getInt16(46, true) > 16000);
    assert.ok(view.getInt16(48, true) < -16000);
    assert.equal(view.getInt16(50, true), 32767); // clamped +2.5
    assert.equal(view.getInt16(52, true), -32768); // clamped -2.5
  });

  it('resamples 48 kHz audio down to 16 kHz linearly', () => {
    const src = new Float32Array(480);
    for (let i = 0; i < src.length; i++) {
      src[i] = i / 480;
    }
    const dst = resampleLinear(src, 48000, 16000);
    assert.equal(dst.length, 160);
    assert.ok(dst[0] >= 0 && dst[0] < 0.01);
    assert.ok(dst[159] > 0.98);
  });
});
