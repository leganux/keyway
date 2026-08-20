import { DriverNotFoundError, DriverUnavailableError } from '../core/errors/index.js';
import type { AuthDriver } from './AuthDriver.js';

export interface DriverInfo {
  name: string;
  enabled: boolean;
}

/**
 * Registry central de auth drivers.
 *
 * Los drivers se registran en el bootstrap; el Gateway solo hace
 * registry.get(service.authDriver). Nunca importa drivers concretos.
 */
export class AuthDriverRegistry {
  private readonly drivers = new Map<string, { driver: AuthDriver; enabled: boolean }>();

  /** Registrar un nombre existente reemplaza el driver conservando su estado enabled. */
  register(driver: AuthDriver): void {
    const existing = this.drivers.get(driver.name);
    this.drivers.set(driver.name, { driver, enabled: existing?.enabled ?? true });
  }

  unregister(name: string): void {
    this.drivers.delete(name);
  }

  has(name: string): boolean {
    return this.drivers.has(name);
  }

  isEnabled(name: string): boolean {
    return this.drivers.get(name)?.enabled ?? false;
  }

  get(name: string): AuthDriver {
    const entry = this.drivers.get(name);
    if (!entry) {
      throw new DriverNotFoundError(name);
    }
    if (!entry.enabled) {
      throw new DriverUnavailableError(name);
    }
    return entry.driver;
  }

  enable(name: string): void {
    this.setEnabled(name, true);
  }

  disable(name: string): void {
    this.setEnabled(name, false);
  }

  list(): DriverInfo[] {
    return [...this.drivers.values()].map((entry) => ({
      name: entry.driver.name,
      enabled: entry.enabled,
    }));
  }

  private setEnabled(name: string, enabled: boolean): void {
    const entry = this.drivers.get(name);
    if (!entry) {
      throw new DriverNotFoundError(name);
    }
    this.drivers.set(name, { ...entry, enabled });
  }
}
