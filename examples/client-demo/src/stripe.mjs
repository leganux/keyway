// Stripe vía Llavero (driver: bearer).
import { callGateway } from './helpers.mjs';

console.log('=== Stripe: listar productos ===');
await callGateway({
  serviceRef: 'stripe',
  path: '/v1/products?limit=3',
  headers: { 'x-llavero-env': 'dev' },
});

console.log('=== Stripe: balance ===');
await callGateway({
  serviceRef: 'stripe',
  path: '/v1/balance',
  headers: { 'x-llavero-env': 'dev' },
});
