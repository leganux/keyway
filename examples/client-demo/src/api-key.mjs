// API-Key driver demo (httpbin como upstream de prueba).
import { callGateway } from './helpers.mjs';

console.log('=== API-Key: header X-Api-Key inyectado (httpbin lo refleja) ===');
await callGateway({
  serviceRef: 'apikey-demo',
  path: '/headers',
  headers: { 'x-llavero-env': 'dev' },
});
