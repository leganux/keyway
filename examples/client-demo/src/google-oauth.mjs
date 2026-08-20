// Firebase / Google APIs vía Llavero (driver: oauth2).
//
// Llavero usa el refresh_token guardado para obtener un access_token fresco
// de Google y llamar a Firebase (Identity Toolkit) o cualquier Google API.
import { callGateway } from './helpers.mjs';

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID ?? 'tu-proyecto';

console.log('=== Firebase Auth (Identity Toolkit): config del proyecto ===');
await callGateway({
  serviceRef: 'google',
  path: `/identitytoolkit/v3/relyingparty/getProjectConfig`,
  headers: { 'x-llavero-env': 'dev' },
});

console.log('=== Google OAuth userinfo (flujo completo refresh→access→request) ===');
await callGateway({
  serviceRef: 'google',
  path: '/oauth2/v2/userinfo',
  headers: { 'x-llavero-env': 'dev' },
});
