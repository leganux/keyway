// Helpers compartidos por los demos: leer .env y llamar al gateway.
import { readFileSync } from 'node:fs';

export function loadEnv() {
  try {
    const lines = readFileSync(new URL('../.env', import.meta.url), 'utf8');
    for (const line of lines.split(/\r?\n/)) {
      const match = line.match(/^([A-Z_]+)=(.*)$/);
      if (match) {
        process.env[match[1]] ??= match[2];
      }
    }
  } catch {
    // sin .env → variables del ambiente
  }

  if (!process.env.LLAVERO_TOKEN) {
    console.error('❌ Falta LLAVERO_TOKEN. Corre primero: npm run provision');
    process.exit(1);
  }
  return {
    gatewayUrl: process.env.LLAVERO_URL ?? 'http://localhost:3000',
    token: process.env.LLAVERO_TOKEN,
  };
}

/** Llama al gateway con el token llv_*. Imprime status y respuesta (truncada). */
export async function callGateway({ serviceRef, method = 'GET', path, headers = {}, body }) {
  const { gatewayUrl, token } = loadEnv();

  // body: objeto → JSON.stringify; string → tal cual (p.ej. PUT a S3)
  const payload = typeof body === 'object' ? JSON.stringify(body) : body;

  console.log(`\n→ ${method} /gateway/${serviceRef}${path}`);
  const response = await fetch(`${gatewayUrl}/gateway/${serviceRef}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...headers,
    },
    body: payload,
  });

  const text = await response.text();
  console.log(`status: ${response.status}`);
  const preview = text.slice(0, 600);
  console.log(text.length > 600 ? `${preview}…(${text.length} chars)\n` : `${preview}\n`);
  return response;
}
