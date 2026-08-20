import { describe, expect, it } from 'vitest';
import { AesGcmEncryptionProvider } from '../src/credentials/encryption/AesGcmEncryptionProvider.js';

const KEY_A = 'a'.repeat(64);
const KEY_B = 'b'.repeat(64);

describe('AesGcmEncryptionProvider', () => {
  it('encrypt → decrypt devuelve el valor original', async () => {
    const provider = new AesGcmEncryptionProvider(KEY_A);
    const secret = JSON.stringify({ token: 'sk-super-secret' });

    const encrypted = await provider.encrypt(secret);

    expect(encrypted.ciphertext).not.toContain('sk-super-secret');
    expect(encrypted.iv).toBeTruthy();
    expect(encrypted.authTag).toBeTruthy();

    const decrypted = await provider.decrypt(encrypted);
    expect(decrypted).toBe(secret);
  });

  it('cada encrypt genera un IV distinto', async () => {
    const provider = new AesGcmEncryptionProvider(KEY_A);
    const [one, two] = await Promise.all([provider.encrypt('x'), provider.encrypt('x')]);
    expect(one.iv).not.toBe(two.iv);
    expect(one.ciphertext).not.toBe(two.ciphertext);
  });

  it('falla con master key incorrecta', async () => {
    const encrypted = await new AesGcmEncryptionProvider(KEY_A).encrypt('secreto');
    await expect(new AesGcmEncryptionProvider(KEY_B).decrypt(encrypted)).rejects.toThrow();
  });

  it('falla si el ciphertext fue alterado', async () => {
    const provider = new AesGcmEncryptionProvider(KEY_A);
    const encrypted = await provider.encrypt('secreto');
    const tampered = {
      ...encrypted,
      ciphertext: Buffer.from('alterado').toString('base64'),
    };
    await expect(provider.decrypt(tampered)).rejects.toThrow();
  });

  it('rechaza una master key con formato inválido', () => {
    expect(() => new AesGcmEncryptionProvider('corta')).toThrow(/64 hex/);
  });
});
