import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { EncryptedPayload, EncryptionProvider } from './EncryptionProvider.js';

const IV_LENGTH = 12; // 96 bits, recomendado para GCM
const HEX_64 = /^[0-9a-f]{64}$/i;

/**
 * Cifrado AES-256-GCM con node:crypto.
 *
 * La master key viene de LLAVERO_MASTER_KEY (hex, 32 bytes) y nunca
 * se persiste. Cada cifrado usa un IV aleatorio distinto.
 */
export class AesGcmEncryptionProvider implements EncryptionProvider {
  private readonly key: Buffer;

  constructor(masterKeyHex: string) {
    if (!HEX_64.test(masterKeyHex)) {
      throw new Error('Master key must be 64 hex chars (32 bytes)');
    }
    this.key = Buffer.from(masterKeyHex, 'hex');
  }

  async encrypt(value: string): Promise<EncryptedPayload> {
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);

    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);

    return {
      ciphertext: ciphertext.toString('base64'),
      iv: iv.toString('base64'),
      authTag: cipher.getAuthTag().toString('base64'),
    };
  }

  async decrypt(payload: EncryptedPayload): Promise<string> {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key,
      Buffer.from(payload.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));

    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(payload.ciphertext, 'base64')),
      decipher.final(), // lanza si el authTag no coincide (clave incorrecta o datos alterados)
    ]);

    return plaintext.toString('utf8');
  }
}
