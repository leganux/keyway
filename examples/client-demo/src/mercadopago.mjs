// MercadoPago vía Llavero (driver: bearer).
import { callGateway } from './helpers.mjs';

console.log('=== MercadoPago: métodos de pago ===');
await callGateway({
  serviceRef: 'mercadopago',
  path: '/v1/payment_methods',
  headers: { 'x-llavero-env': 'dev' },
});

console.log('=== MercadoPago: crear pago (sandbox) ===');
await callGateway({
  serviceRef: 'mercadopago',
  method: 'POST',
  path: '/v1/payments',
  headers: { 'content-type': 'application/json', 'x-llavero-env': 'dev' },
  body: {
    transaction_amount: 100,
    description: 'Demo Llavero',
    payment_method_id: 'visa',
    payer: { email: 'demo@example.com' },
  },
});
