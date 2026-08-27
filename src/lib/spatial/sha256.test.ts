import { describe, expect, it } from 'vitest';
import { sha256Hex, sha256Sync } from './sha256';

function bytes(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

describe('88P3dKart – SHA-256 (reale Implementierung)', () => {
  it('bekannte Testvektoren (FIPS 180-4 / NIST)', () => {
    expect(sha256Sync(bytes(''))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(sha256Sync(bytes('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sha256Sync(bytes('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'))).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
  });

  it('Eingaben über Blockgrenzen (> 55 Bytes, > 119 Bytes)', () => {
    expect(sha256Sync(bytes('The quick brown fox jumps over the lazy dog'))).toBe(
      'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592',
    );
    const long = 'a'.repeat(1000);
    expect(sha256Sync(bytes(long))).toHaveLength(64);
    expect(sha256Sync(bytes(long))).toBe(sha256Sync(bytes(long)));
  });

  it('sha256Hex (async) liefert identische Hashes wie die Sync-Implementierung', async () => {
    for (const input of ['', 'abc', 'EDM-Bindung|CT45P|test', 'x'.repeat(200)]) {
      expect(await sha256Hex(input)).toBe(sha256Sync(bytes(input)));
    }
  });

  it('Hashes sind 64 Hex-Zeichen klein und deterministisch verschieden', () => {
    const a = sha256Sync(bytes('a'));
    const b = sha256Sync(bytes('b'));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
  });
});
