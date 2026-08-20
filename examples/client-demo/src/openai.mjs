// OpenAI vía Llavero (driver: bearer). Streaming incluido de regalo.
import { callGateway } from './helpers.mjs';

console.log('=== OpenAI: responses API ===');
await callGateway({
  serviceRef: 'openai',
  method: 'POST',
  path: '/v1/responses',
  headers: { 'content-type': 'application/json', 'x-llavero-env': 'dev' },
  body: { model: 'gpt-4o-mini', input: 'Di "hola desde Llavero" en 5 palabras.' },
});

console.log('=== OpenAI: listar modelos ===');
await callGateway({
  serviceRef: 'openai',
  path: '/v1/models',
  headers: { 'x-llavero-env': 'dev' },
});
