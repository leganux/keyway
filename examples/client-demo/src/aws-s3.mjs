// Amazon S3 vía Llavero (driver: aws-sigv4) — PUT/GET object firmado.
import { callGateway } from './helpers.mjs';

const BUCKET = process.env.S3_BUCKET ?? 'tu-bucket';
const KEY = 'demo-llavero.txt';

console.log('=== AWS S3: PUT object (firmado por Llavero) ===');
await callGateway({
  serviceRef: 'aws-s3',
  method: 'PUT',
  path: `/${BUCKET}/${KEY}`,
  headers: { 'content-type': 'text/plain', 'x-llavero-env': 'dev' },
  body: 'contenido escrito a través de Llavero\n',
});

console.log('=== AWS S3: GET object ===');
await callGateway({
  serviceRef: 'aws-s3',
  path: `/${BUCKET}/${KEY}`,
  headers: { 'x-llavero-env': 'dev' },
});
