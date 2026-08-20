import { describe, expect, it } from 'vitest';
import { ConfigService } from '../src/config/ConfigService.js';

const VALID_KEY = 'a'.repeat(64);

describe('ConfigService', () => {
  it('acepta una master key hex de 64 caracteres', () => {
    const config = new ConfigService({ NODE_ENV: 'test', LLAVERO_MASTER_KEY: VALID_KEY });
    expect(config.hasValidMasterKey()).toBe(true);
    expect(config.masterKeyEphemeral).toBe(false);
  });

  it('genera clave efímera fuera de producción cuando falta', () => {
    const config = new ConfigService({ NODE_ENV: 'development' });
    expect(config.hasValidMasterKey()).toBe(true);
    expect(config.masterKeyEphemeral).toBe(true);
  });

  it('rechaza la configuración en producción sin master key', () => {
    expect(() => new ConfigService({ NODE_ENV: 'production' })).toThrow(/LLAVERO_MASTER_KEY/);
  });

  it('rechaza una master key con formato inválido', () => {
    expect(
      () => new ConfigService({ NODE_ENV: 'test', LLAVERO_MASTER_KEY: 'no-es-hex' }),
    ).toThrow();
  });

  it('usa defaults razonables', () => {
    const config = new ConfigService({});
    expect(config.port).toBe(3000);
    expect(config.host).toBe('0.0.0.0');
    expect(config.logLevel).toBe('info');
  });
});
