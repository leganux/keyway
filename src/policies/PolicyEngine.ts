import { randomUUID } from 'node:crypto';
import { PolicyDeniedError } from '../core/errors/index.js';
import type { PolicyRepository } from '../database/repositories/PolicyRepository.js';
import type { ClientManager } from '../clients/ClientManager.js';
import type { Policy } from '../database/schema/index.js';
import type { ServiceManager } from '../services/ServiceManager.js';

export interface PolicyCheck {
  clientId: string;
  serviceId: string;
  environment: string;
  method: string;
  path: string;
}

export interface UpsertPolicyInput {
  clientId: string;
  serviceId: string;
  environments: string[];
  methods: string[];
  paths: string[];
}

/**
 * Motor de permisos sencillo.
 *
 * - deny by default: sin policy explícita (client, service) → 403.
 * - '*' funciona como comodín en environments, methods y paths.
 * - En paths, un '*' terminal actúa como prefijo ("/v1/*").
 */
export class PolicyEngine {
  constructor(
    private readonly policyRepository: PolicyRepository,
    private readonly clientManager: ClientManager,
    private readonly serviceManager: ServiceManager,
  ) {}

  async upsertPolicy(input: UpsertPolicyInput): Promise<Policy> {
    await this.clientManager.getById(input.clientId);
    await this.serviceManager.getById(input.serviceId);

    const data = {
      clientId: input.clientId,
      serviceId: input.serviceId,
      environments: input.environments,
      methods: input.methods.map((m) => m.toUpperCase()),
      paths: input.paths,
    };

    const existing = await this.policyRepository.findByClientAndService(
      input.clientId,
      input.serviceId,
    );
    if (existing) {
      const updated = await this.policyRepository.update(existing.id, data);
      return updated as Policy;
    }
    return this.policyRepository.create({ id: randomUUID(), ...data });
  }

  async listPolicies(): Promise<Policy[]> {
    return this.policyRepository.findAll();
  }

  async listByClient(clientId: string): Promise<Policy[]> {
    await this.clientManager.getById(clientId);
    return this.policyRepository.findByClient(clientId);
  }

  /** Lanza PolicyDeniedError si la petición no está permitida. */
  async assertAllowed(check: PolicyCheck): Promise<void> {
    const policy = await this.policyRepository.findByClientAndService(
      check.clientId,
      check.serviceId,
    );

    if (!policy) {
      throw new PolicyDeniedError('no policy for client/service');
    }
    if (!PolicyEngine.matches(policy.environments, check.environment)) {
      throw new PolicyDeniedError(`environment not allowed: ${check.environment}`);
    }
    if (!PolicyEngine.matches(policy.methods, check.method.toUpperCase())) {
      throw new PolicyDeniedError(`method not allowed: ${check.method}`);
    }
    if (!PolicyEngine.matchesPath(policy.paths, check.path)) {
      throw new PolicyDeniedError(`path not allowed: ${check.path}`);
    }
  }

  async isAllowed(check: PolicyCheck): Promise<boolean> {
    try {
      await this.assertAllowed(check);
      return true;
    } catch (error) {
      if (error instanceof PolicyDeniedError) {
        return false;
      }
      throw error;
    }
  }

  private static matches(list: string[], value: string): boolean {
    return list.includes('*') || list.includes(value);
  }

  private static matchesPath(patterns: string[], path: string): boolean {
    return patterns.some((pattern) => {
      if (pattern === '*') return true;
      if (pattern.endsWith('*')) return path.startsWith(pattern.slice(0, -1));
      return pattern === path;
    });
  }
}
