import type { Logger } from 'pino';
import { newAuditId, type AuditEntry, type AuditRepository } from '../database/repositories/AuditRepository.js';

/**
 * Auditoría básica del data plane.
 *
 * Registra metadatos de cada petición. NUNCA registra secretos,
 * tokens completos ni headers de autenticación reales.
 *
 * Un fallo de auditoría no rompe la petición del cliente.
 */
export class AuditService {
  constructor(
    private readonly auditRepository: AuditRepository,
    private readonly logger: Logger,
  ) {}

  async record(entry: AuditEntry): Promise<void> {
    try {
      await this.auditRepository.insert({ id: newAuditId(), ...entry });
    } catch (error) {
      this.logger.warn({ err: error }, 'audit insert failed');
    }
  }
}
