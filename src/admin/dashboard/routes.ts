import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest, RawReplyDefaultExpression, RawRequestDefaultExpression, RawServerDefault } from 'fastify';
import type { AppContainer } from '../../bootstrap.js';
import { BadRequestError } from '../../core/errors/index.js';
import { ADMIN_COOKIE, makeAdminAuth, validateAdminCredential } from '../adminAuth.js';
import { badge, esc, layout, option, table } from './views.js';

function fields(body: unknown): Record<string, string> {
  return (body ?? {}) as Record<string, string>;
}

function parseJsonField(value: string, fieldName: string): Record<string, unknown> {
  if (!value.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new BadRequestError(`${fieldName} must be a valid JSON object`);
  }
}

function list(value: string): string[] {
  return value
    .split(/[\n,]/)
    .map((v) => v.trim())
    .filter(Boolean);
}

function redirect(reply: FastifyReply, url: string): FastifyReply {
  return reply.code(303).redirect(url);
}

/**
 * Dashboard SSR mínimo. Usa EXACTAMENTE la misma capa de managers que la
 * Admin API (sin lógica duplicada). Formularios POST + redirect (PRG).
 *
 * Auth: login con LLAVERO_ADMIN_KEY o token llv_* de client admin →
 * cookie HttpOnly. El secret no viaja por URL.
 */
export function registerDashboardRoutes<L extends FastifyBaseLogger>(
  app: FastifyInstance<RawServerDefault, RawRequestDefaultExpression, RawReplyDefaultExpression, L>,
  container: AppContainer,
): void {
  void app.register(
    async (scope) => {
      scope.addHook('preHandler', makeAdminAuth(container.config, container.tokenManager));

      const {
        serviceManager,
        environmentManager,
        credentialManager,
        aliasManager,
        clientManager,
        tokenManager,
        policyEngine,
        auditRepository,
        config,
      } = container;

      // ---------- Login / logout ----------
      scope.get('/login', async (_request, reply) => {
        const body = `
          <form class="card" method="post" action="/dashboard/login" style="max-width:420px">
            <p class="muted">Introduce la <code>LLAVERO_ADMIN_KEY</code> o un token <code>llv_*</code> de un client admin.</p>
            <label>Password</label>
            <input name="password" type="password" autocomplete="current-password" autofocus required>
            <button>Entrar</button>
          </form>`;
        return reply.type('text/html').send(layout('Login', body));
      });

      scope.post('/login', async (request, reply) => {
        const password = fields(request.body)['password'] ?? '';
        const valid = await validateAdminCredential(password, config, tokenManager);
        if (!valid) {
          const body = `
            <p><span class="badge bad">credencial inválida</span></p>
            <p><a href="/dashboard/login">← intentar de nuevo</a></p>`;
          return reply.code(401).type('text/html').send(layout('Login', body));
        }

        reply.header(
          'set-cookie',
          `${ADMIN_COOKIE}=${encodeURIComponent(password)}; Path=/; HttpOnly; SameSite=Lax`,
        );
        return redirect(reply, '/dashboard');
      });

      scope.post('/logout', async (_request, reply) => {
        reply.header(
          'set-cookie',
          `${ADMIN_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
        );
        return redirect(reply, '/dashboard/login');
      });

      // ---------- Home ----------
      scope.get('/', async (_request, reply) => {
        const [services, clients, aliases, audits] = await Promise.all([
          serviceManager.list(),
          clientManager.list(),
          aliasManager.list(),
          auditRepository.findRecent(5),
        ]);

        const body = `
          ${table(
            ['Servicios', 'Clients', 'Aliases'],
            [[String(services.length), String(clients.length), String(aliases.length)]],
          )}
          <h2>Última actividad</h2>
          ${auditTable(audits)}
          <p class="muted"><a href="/dashboard/audit">ver todo →</a> · <form method="post" action="/dashboard/logout" style="display:inline"><button style="background:none;border:none;color:#7ab8ff;cursor:pointer;padding:0;text-decoration:underline;font:inherit">salir</button></form></p>`;
        return reply.type('text/html').send(layout('Dashboard', body));
      });

      // ---------- Services ----------
      scope.get('/services', async (_request, reply) => {
        const services = await serviceManager.list();
        const rows = services.map((s) => [
          `<a href="/dashboard/services/${s.id}">${esc(s.name)}</a>`,
          `<code>${esc(s.slug)}</code>`,
          `<code>${esc(s.baseUrl)}</code>`,
          `<code>${esc(s.authDriver)}</code>`,
          badge(s.enabled),
        ]);

        const body = `
          ${table(['Nombre', 'Slug', 'Base URL', 'Driver', 'Estado'], rows)}
          <form class="card" method="post" action="/dashboard/services">
            <h2>Nuevo service</h2>
            <label>Nombre</label><input name="name" required>
            <label>Slug</label><input name="slug" pattern="[a-z0-9][a-z0-9-]*" required>
            <label>Base URL</label><input name="baseUrl" type="url" required>
            <label>Auth driver</label>
            <select name="authDriver">${['bearer', 'api-key', 'basic', 'cookie', 'oauth2', 'aws-sigv4'].map((d) => option(d)).join('')}</select>
            <label>Driver config (JSON, opcional)</label><textarea name="driverConfig" rows="2"></textarea>
            <button>Crear</button>
          </form>`;
        return reply.type('text/html').send(layout('Services', body));
      });

      scope.post('/services', async (request, reply) => {
        const f = fields(request.body);
        await serviceManager.create({
          name: f['name'],
          slug: f['slug'],
          baseUrl: f['baseUrl'],
          authDriver: f['authDriver'],
          driverConfig: parseJsonField(f['driverConfig'] ?? '', 'driverConfig'),
        });
        return redirect(reply, '/dashboard/services');
      });

      scope.get('/services/:id', async (request, reply) => {
        const { id } = request.params as { id: string };
        const service = await serviceManager.getById(id);
        const [environments, credentials] = await Promise.all([
          environmentManager.listByService(id),
          credentialManager.listByService(id),
        ]);

        const envRows = environments.map((e) => [
          esc(e.name),
          e.credentialId ? `<code>${esc(e.credentialId)}</code>` : '<span class="muted">sin credencial</span>',
          `<form method="post" action="/dashboard/services/${id}/environments/${e.id}/credential" style="display:flex;gap:.4rem">
             <select name="credentialId">${credentials.map((c) => option(c.id, `${c.name} v${c.version}`)).join('')}</select>
             <button>Asignar</button>
           </form>`,
        ]);
        const credRows = credentials.map((c) => [
          esc(c.name),
          `v${c.version}`,
          `<code>${esc(c.id)}</code>`,
          `<span class="muted">${esc(c.createdAt.toISOString())}</span>`,
        ]);

        const body = `
          <p><code>${esc(service.slug)}</code> → <code>${esc(service.baseUrl)}</code> · driver <code>${esc(service.authDriver)}</code> · ${badge(service.enabled)}</p>
          <h2>Environments</h2>
          ${table(['Nombre', 'Credencial', 'Asignar'], envRows)}
          <form class="card" method="post" action="/dashboard/services/${id}/environments">
            <h2>Nuevo environment</h2>
            <label>Nombre</label><input name="name" required>
            <button>Crear</button>
          </form>
          <h2>Credentials</h2>
          ${table(['Nombre', 'Versión', 'ID', 'Creada'], credRows)}
          <form class="card" method="post" action="/dashboard/services/${id}/credentials">
            <h2>Nueva credential (se cifra con AES-256-GCM)</h2>
            <label>Nombre</label><input name="name" required>
            <label>Secreto (JSON — p.ej. {"token": "sk-..."})</label>
            <textarea name="secret" rows="3" required></textarea>
            <button>Crear</button>
          </form>
          <p class="muted">El secreto jamás se muestra después de guardarlo.</p>`;
        return reply.type('text/html').send(layout(`Service: ${service.name}`, body));
      });

      scope.post('/services/:id/environments', async (request, reply) => {
        const { id } = request.params as { id: string };
        const f = fields(request.body);
        await environmentManager.create({ serviceId: id, name: f['name'] });
        return redirect(reply, `/dashboard/services/${id}`);
      });

      scope.post('/services/:id/environments/:envId/credential', async (request, reply) => {
        const { id, envId } = request.params as { id: string; envId: string };
        const f = fields(request.body);
        await environmentManager.attachCredential(envId, f['credentialId']);
        return redirect(reply, `/dashboard/services/${id}`);
      });

      scope.post('/services/:id/credentials', async (request, reply) => {
        const { id } = request.params as { id: string };
        const f = fields(request.body);
        await credentialManager.create({
          serviceId: id,
          name: f['name'],
          secret: parseJsonField(f['secret'] ?? '', 'secret'),
        });
        return redirect(reply, `/dashboard/services/${id}`);
      });

      // ---------- Aliases ----------
      scope.get('/aliases', async (_request, reply) => {
        const [aliases, services] = await Promise.all([aliasManager.list(), serviceManager.list()]);
        const envsByService = new Map<string, Awaited<ReturnType<typeof environmentManager.listByService>>>();
        for (const s of services) {
          envsByService.set(s.id, await environmentManager.listByService(s.id));
        }

        const rows = aliases.map((a) => {
          const service = services.find((s) => s.id === a.serviceId);
          const environment = envsByService.get(a.serviceId)?.find((e) => e.id === a.environmentId);
          return [
            `<code>${esc(a.name)}</code>`,
            `${esc(service?.slug ?? a.serviceId)} / ${esc(environment?.name ?? a.environmentId)}`,
          ];
        });

        const envOptions = services.flatMap((s) =>
          (envsByService.get(s.id) ?? []).map((e) =>
            option(`${s.id}:${e.id}`, `${s.slug} / ${e.name}`),
          ),
        );

        const body = `
          ${table(['Alias', 'Destino'], rows)}
          <form class="card" method="post" action="/dashboard/aliases">
            <h2>Nuevo alias</h2>
            <label>Nombre</label><input name="name" required>
            <label>Destino (service / environment)</label>
            <select name="target">${envOptions.join('')}</select>
            <button>Crear</button>
          </form>
          <form class="card" method="post" action="/dashboard/aliases/retarget">
            <h2>Reapuntar alias</h2>
            <label>Alias</label>
            <select name="name">${aliases.map((a) => option(a.name)).join('')}</select>
            <label>Nuevo destino</label>
            <select name="target">${envOptions.join('')}</select>
            <button>Reapuntar</button>
          </form>`;
        return reply.type('text/html').send(layout('Aliases', body));
      });

      scope.post('/aliases', async (request, reply) => {
        const f = fields(request.body);
        const [serviceId, environmentId] = (f['target'] ?? '').split(':');
        await aliasManager.create(f['name'], serviceId, environmentId);
        return redirect(reply, '/dashboard/aliases');
      });

      scope.post('/aliases/retarget', async (request, reply) => {
        const f = fields(request.body);
        const [serviceId, environmentId] = (f['target'] ?? '').split(':');
        await aliasManager.updateTarget(f['name'], serviceId, environmentId);
        return redirect(reply, '/dashboard/aliases');
      });

      // ---------- Clients ----------
      scope.get('/clients', async (_request, reply) => {
        const clients = await clientManager.list();
        const blocks: string[] = [];

        for (const client of clients) {
          const tokens = await tokenManager.listByClient(client.id);
          const tokenRows = tokens.map((t) => [
            `<code>${esc(t.prefix)}…</code>`,
            badge(t.enabled, 'activo', 'revocado'),
            t.expiresAt ? esc(t.expiresAt.toISOString()) : '<span class="muted">sin expiración</span>',
            t.enabled
              ? `<form method="post" action="/dashboard/tokens/${t.id}/revoke"><button>Revocar</button></form>`
              : '',
          ]);
          blocks.push(`
            <h2>${esc(client.name)} ${client.isAdmin ? '<span class="badge ok">admin</span>' : ''} ${badge(client.enabled)}</h2>
            <p class="muted">${esc(client.description ?? '')} · <code>${esc(client.id)}</code></p>
            ${table(['Prefix', 'Estado', 'Expira', ''], tokenRows)}
            <form class="card" method="post" action="/dashboard/clients/${client.id}/tokens">
              <h2>Nuevo token</h2>
              <label>Entorno (dev, stg, prod...)</label><input name="environment" value="dev">
              <button>Generar (se muestra una sola vez)</button>
            </form>`);
        }

        const body = `
          ${blocks.join('') || '<p class="muted">Sin clients.</p>'}
          <form class="card" method="post" action="/dashboard/clients">
            <h2>Nuevo client</h2>
            <label>Nombre</label><input name="name" required>
            <label>Descripción</label><input name="description">
            <label><input type="checkbox" name="isAdmin" value="true" style="width:auto"> es admin (sus tokens llv_* abren el dashboard/Admin API)</label>
            <button>Crear</button>
          </form>`;
        return reply.type('text/html').send(layout('Clients', body));
      });

      scope.post('/clients', async (request, reply) => {
        const f = fields(request.body);
        await clientManager.create({
          name: f['name'],
          description: f['description'] || undefined,
          isAdmin: f['isAdmin'] === 'true',
        });
        return redirect(reply, '/dashboard/clients');
      });

      scope.post('/clients/:id/tokens', async (request, reply) => {
        const { id } = request.params as { id: string };
        const f = fields(request.body);
        const created = await tokenManager.create(id, { environment: f['environment'] || 'dev' });
        const body = `
          <p class="token-box"><strong>Token (guárdalo ahora, no volverá a mostrarse):</strong><br><code>${esc(created.token)}</code></p>
          <p><a href="/dashboard/clients">← volver a Clients</a></p>`;
        return reply.type('text/html').send(layout('Token creado', body));
      });

      scope.post('/tokens/:tokenId/revoke', async (request, reply) => {
        const { tokenId } = request.params as { tokenId: string };
        await tokenManager.revoke(tokenId);
        return redirect(reply, '/dashboard/clients');
      });

      // ---------- Policies ----------
      scope.get('/policies', async (_request, reply) => {
        const [policies, clients, services] = await Promise.all([
          policyEngine.listPolicies(),
          clientManager.list(),
          serviceManager.list(),
        ]);
        const clientName = (id: string) => clients.find((c) => c.id === id)?.name ?? id;
        const serviceSlug = (id: string) => services.find((s) => s.id === id)?.slug ?? id;

        const rows = policies.map((p) => [
          esc(clientName(p.clientId)),
          esc(serviceSlug(p.serviceId)),
          `<code>${esc(p.environments.join(', '))}</code>`,
          `<code>${esc(p.methods.join(', '))}</code>`,
          `<code>${esc(p.paths.join(', '))}</code>`,
        ]);

        const body = `
          ${table(['Client', 'Service', 'Environments', 'Methods', 'Paths'], rows)}
          <form class="card" method="post" action="/dashboard/policies">
            <h2>Nueva / reemplazar policy (deny by default)</h2>
            <label>Client</label>
            <select name="clientId">${clients.map((c) => option(c.id, c.name)).join('')}</select>
            <label>Service</label>
            <select name="serviceId">${services.map((s) => option(s.id, s.slug)).join('')}</select>
            <label>Environments (separados por coma; * = todos)</label>
            <input name="environments" value="*" required>
            <label>Methods</label><input name="methods" value="GET,POST" required>
            <label>Paths</label><input name="paths" value="/*" required>
            <button>Guardar</button>
          </form>`;
        return reply.type('text/html').send(layout('Policies', body));
      });

      scope.post('/policies', async (request, reply) => {
        const f = fields(request.body);
        await policyEngine.upsertPolicy({
          clientId: f['clientId'],
          serviceId: f['serviceId'],
          environments: list(f['environments']),
          methods: list(f['methods']),
          paths: list(f['paths']),
        });
        return redirect(reply, '/dashboard/policies');
      });

      // ---------- Audit ----------
      scope.get('/audit', async (_request, reply) => {
        const audits = await auditRepository.findRecent(100);
        return reply.type('text/html').send(layout('Audit', auditTable(audits)));
      });
    },
    { prefix: '/dashboard' },
  );
}

function auditTable(audits: Awaited<ReturnType<AppContainer['auditRepository']['findRecent']>>): string {
  const rows = audits.map((a) => [
    `<span class="muted">${esc(a.timestamp.toISOString())}</span>`,
    esc(a.clientName ?? '—'),
    esc(a.serviceSlug ?? '—'),
    esc(a.environment ?? '—'),
    `<code>${esc(a.method ?? '')}</code>`,
    `<code>${esc(a.path ?? '')}</code>`,
    a.statusCode ? `<span class="badge ${a.statusCode < 400 ? 'ok' : 'bad'}">${a.statusCode}</span>` : '—',
    a.latencyMs !== null ? `${a.latencyMs}ms` : '—',
    a.error ? `<span class="muted">${esc(a.error)}</span>` : '',
  ]);
  return table(['Fecha', 'Client', 'Service', 'Env', 'Método', 'Path', 'Status', 'Latencia', 'Error'], rows);
}
