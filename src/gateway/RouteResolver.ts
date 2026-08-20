import { AliasNotFoundError, BadRequestError } from '../core/errors/index.js';
import type { Environment, Service } from '../database/schema/index.js';
import type { AliasManager } from '../services/AliasManager.js';
import type { EnvironmentManager } from '../services/EnvironmentManager.js';
import type { ServiceManager } from '../services/ServiceManager.js';

export interface ResolvedRoute {
  service: Service;
  environment: Environment;
}

/**
 * Resuelve /gateway/:serviceRef/* hacia (service, environment).
 *
 * - Si serviceRef es un alias → resolución directa.
 * - Si es un slug de service → se requiere environment vía header x-llavero-env.
 */
export class RouteResolver {
  constructor(
    private readonly aliasManager: AliasManager,
    private readonly serviceManager: ServiceManager,
    private readonly environmentManager: EnvironmentManager,
  ) {}

  async resolve(serviceRef: string, environmentName?: string): Promise<ResolvedRoute> {
    try {
      const resolution = await this.aliasManager.resolve(serviceRef);
      return { service: resolution.service, environment: resolution.environment };
    } catch (error) {
      if (!(error instanceof AliasNotFoundError)) {
        throw error;
      }
    }

    const service = await this.serviceManager.getBySlug(serviceRef);

    if (!environmentName) {
      throw new BadRequestError(
        `Environment required for service "${serviceRef}": use an alias or the x-llavero-env header`,
      );
    }

    const environment = await this.environmentManager.getByServiceAndName(
      service.id,
      environmentName,
    );

    return { service, environment };
  }
}
