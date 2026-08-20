/**
 * SDK de cliente para operar un gateway Llavero.
 *
 * - Toda la Admin API (services, environments, credentials, aliases, clients,
 *   tokens, policies, audit, drivers, plugins).
 * - call() al gateway con un token llv_* (ejecutar requests por el proxy).
 * - Helpers de configuración (~/.llavero/config.json).
 *
 * Cero dependencias: usa fetch nativo (Node 22+).
 */
import { homedir } from 'node:os';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DEFAULT_URL = 'http://localhost:3000';
const CONFIG_DIR = join(homedir(), '.llavero');
const CONFIG_PATH = join(CONFIG_DIR, 'config.json');

export function loadConfig() {
  try {
    return JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  } catch {
    return {};
  }
}

export function saveConfig(config) {
  mkdirSync(CONFIG_DIR, { recursive: true });
  writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + '\n');
}

/** Resolución: env (LLAVERO_URL / LLAVERO_ADMIN_KEY / LLAVERO_TOKEN) > config file > default. */
export function resolveConfig() {
  const file = loadConfig();
  return {
    url: process.env.LLAVERO_URL ?? file.url ?? DEFAULT_URL,
    adminKey: process.env.LLAVERO_ADMIN_KEY ?? file.adminKey ?? null,
    token: process.env.LLAVERO_TOKEN ?? file.token ?? null,
  };
}

export class LlaveroClient {
  constructor({ url = DEFAULT_URL, adminKey = null, token = null } = {}) {
    this.url = url.replace(/\/$/, '');
    this.adminKey = adminKey;
    this.token = token;
  }

  async #admin(method, path, body) {
    const headers = { 'content-type': 'application/json' };
    if (this.adminKey) headers['x-llavero-admin-key'] = this.adminKey;

    const response = await fetch(`${this.url}/admin${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = await response.json().catch(() => ({}));

    if (response.status >= 400) {
      const message = payload?.error?.message ?? `HTTP ${response.status}`;
      throw new Error(`${method} ${path} → ${response.status}: ${message}`);
    }
    return payload;
  }

  // ---------- Services ----------
  listServices() {
    return this.#admin('GET', '/services');
  }
  createService(input) {
    return this.#admin('POST', '/services', input);
  }
  getService(id) {
    return this.#admin('GET', `/services/${id}`);
  }
  updateService(id, data) {
    return this.#admin('PATCH', `/services/${id}`, data);
  }

  // ---------- Environments ----------
  createEnvironment(input) {
    return this.#admin('POST', '/environments', input);
  }
  listEnvironments(serviceId) {
    return this.#admin('GET', `/services/${serviceId}/environments`);
  }
  attachCredential(environmentId, credentialId) {
    return this.#admin('POST', `/environments/${environmentId}/credential`, { credentialId });
  }

  // ---------- Credentials ----------
  createCredential(input) {
    return this.#admin('POST', '/credentials', input);
  }
  listCredentials(serviceId) {
    return this.#admin('GET', `/services/${serviceId}/credentials`);
  }

  // ---------- Aliases ----------
  listAliases() {
    return this.#admin('GET', '/aliases');
  }
  createAlias(input) {
    return this.#admin('POST', '/aliases', input);
  }
  retargetAlias(name, input) {
    return this.#admin('PATCH', `/aliases/${name}`, input);
  }

  // ---------- Clients ----------
  listClients() {
    return this.#admin('GET', '/clients');
  }
  createClient(input) {
    return this.#admin('POST', '/clients', input);
  }
  setClientEnabled(id, enabled) {
    return this.#admin('PATCH', `/clients/${id}`, { enabled });
  }

  // ---------- Tokens ----------
  createToken(clientId, input = {}) {
    return this.#admin('POST', `/clients/${clientId}/tokens`, input);
  }
  listTokens(clientId) {
    return this.#admin('GET', `/clients/${clientId}/tokens`);
  }
  revokeToken(tokenId) {
    return this.#admin('POST', `/tokens/${tokenId}/revoke`);
  }

  // ---------- Policies ----------
  listPolicies() {
    return this.#admin('GET', '/policies');
  }
  upsertPolicy(input) {
    return this.#admin('POST', '/policies', input);
  }

  // ---------- Audit ----------
  getAudit(limit = 100) {
    return this.#admin('GET', `/audit?limit=${limit}`);
  }

  // ---------- Drivers / Plugins ----------
  listDrivers() {
    return this.#admin('GET', '/drivers');
  }
  setDriverEnabled(name, enabled) {
    return this.#admin('PATCH', `/drivers/${name}`, { enabled });
  }
  listPlugins() {
    return this.#admin('GET', '/plugins');
  }
  setPluginEnabled(name, enabled) {
    return this.#admin('PATCH', `/plugins/${name}`, { enabled });
  }

  // ---------- Gateway (ejecutar por el proxy) ----------
  /**
   * Llama al gateway con un token llv_*.
   * Devuelve el Response sin consumir (el llamador decide cómo leer el body,
   * literalmente streaming si quiere).
   */
  async call(serviceRef, { method = 'GET', path = '/', env, headers = {}, body, token } = {}) {
    const gatewayToken = token ?? this.token;
    if (!gatewayToken) {
      throw new Error('Falta token llv_* (opción token, env LLAVERO_TOKEN o `llavero config --token`).');
    }
    const finalHeaders = { authorization: `Bearer ${gatewayToken}`, ...headers };
    if (env) finalHeaders['x-llavero-env'] = env;

    const payload = typeof body === 'object' && body !== null ? JSON.stringify(body) : body;
    const response = await fetch(`${this.url}/gateway/${serviceRef}${path}`, {
      method,
      headers: finalHeaders,
      body: payload,
    });
    return response;
  }
}
