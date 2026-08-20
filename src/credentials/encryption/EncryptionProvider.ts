/**
 * Abstracción de cifrado de credenciales.
 *
 * Permite reemplazar AES-256-GCM local por Vault, OpenBao, AWS KMS,
 * Google KMS, etc. sin tocar el resto de la aplicación.
 */
export interface EncryptedPayload {
  /** base64 */
  ciphertext: string;
  /** base64 */
  iv: string;
  /** base64 */
  authTag: string;
}

export interface EncryptionProvider {
  encrypt(value: string): Promise<EncryptedPayload>;
  decrypt(payload: EncryptedPayload): Promise<string>;
}
