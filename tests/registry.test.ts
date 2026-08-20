import { describe, expect, it } from 'vitest';
import type { AuthDriver } from '../src/auth-drivers/AuthDriver.js';
import { AuthDriverRegistry } from '../src/auth-drivers/AuthDriverRegistry.js';
import { BearerAuthDriver } from '../src/auth-drivers/BearerAuthDriver.js';
import { DriverNotFoundError, DriverUnavailableError } from '../src/core/errors/index.js';

describe('AuthDriverRegistry', () => {
  it('registra, verifica y obtiene drivers', () => {
    const registry = new AuthDriverRegistry();
    const bearer = new BearerAuthDriver();

    registry.register(bearer);

    expect(registry.has('bearer')).toBe(true);
    expect(registry.get('bearer')).toBe(bearer);
    expect(registry.list()).toEqual([{ name: 'bearer', enabled: true }]);
  });

  it('lanza DriverNotFoundError para driver no registrado', () => {
    const registry = new AuthDriverRegistry();
    expect(() => registry.get('oauth2')).toThrow(DriverNotFoundError);
    expect(registry.has('oauth2')).toBe(false);
  });

  it('driver deshabilitado → DriverUnavailableError (503)', () => {
    const registry = new AuthDriverRegistry();
    registry.register(new BearerAuthDriver());
    registry.disable('bearer');

    expect(registry.isEnabled('bearer')).toBe(false);
    expect(() => registry.get('bearer')).toThrow(DriverUnavailableError);

    registry.enable('bearer');
    expect(() => registry.get('bearer')).not.toThrow();
  });

  it('re-registrar reemplaza el driver conservando su estado', async () => {
    const registry = new AuthDriverRegistry();
    registry.register(new BearerAuthDriver());
    registry.disable('bearer');

    const replacement: AuthDriver = {
      name: 'bearer',
      prepare: async (context) => ({ request: context.request }),
    };
    registry.register(replacement);

    expect(registry.get.bind(registry, 'bearer')).toThrow(DriverUnavailableError);
    registry.enable('bearer');
    expect(registry.get('bearer')).toBe(replacement);
  });

  it('unregister elimina el driver', () => {
    const registry = new AuthDriverRegistry();
    registry.register(new BearerAuthDriver());
    registry.unregister('bearer');

    expect(registry.has('bearer')).toBe(false);
  });
});
