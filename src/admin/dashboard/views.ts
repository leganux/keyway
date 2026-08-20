/** Helpers HTML mínimos para el dashboard SSR. Todo valor dinámico pasa por esc(). */

export function esc(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const NAV = [
  ['Dashboard', '/dashboard'],
  ['Services', '/dashboard/services'],
  ['Aliases', '/dashboard/aliases'],
  ['Clients', '/dashboard/clients'],
  ['Policies', '/dashboard/policies'],
  ['Audit', '/dashboard/audit'],
] as const;

export function layout(title: string, body: string, keyParam = ''): string {
  const nav = NAV.map(([label, href]) => `<a href="${href}${keyParam}">${label}</a>`).join(' ');
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Llavero</title>
<style>
  :root { color-scheme: light dark; }
  body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; margin: 0; background: #0f1115; color: #e6e6e6; }
  nav { display: flex; gap: 1rem; padding: .9rem 1.2rem; background: #171a21; border-bottom: 1px solid #2a2f3a; flex-wrap: wrap; }
  nav a { color: #7ab8ff; text-decoration: none; font-size: .95rem; }
  nav a:hover { text-decoration: underline; }
  main { padding: 1.2rem; max-width: 1100px; margin: 0 auto; }
  h1 { font-size: 1.3rem; } h2 { font-size: 1.05rem; margin-top: 1.6rem; }
  table { border-collapse: collapse; width: 100%; margin: .8rem 0; font-size: .85rem; }
  th, td { border: 1px solid #2a2f3a; padding: .35rem .55rem; text-align: left; vertical-align: top; }
  th { background: #171a21; }
  code { background: #171a21; padding: .1rem .3rem; border-radius: 4px; }
  .muted { color: #8a919e; font-size: .8rem; }
  form.card { background: #171a21; border: 1px solid #2a2f3a; border-radius: 8px; padding: .9rem; margin: .8rem 0; }
  label { display: block; font-size: .78rem; color: #8a919e; margin-top: .5rem; }
  input, select, textarea { background: #0f1115; color: #e6e6e6; border: 1px solid #2a2f3a; border-radius: 4px; padding: .35rem .5rem; width: 100%; box-sizing: border-box; font: inherit; }
  button { margin-top: .7rem; background: #2f6fed; color: #fff; border: 0; border-radius: 4px; padding: .45rem .9rem; cursor: pointer; font: inherit; }
  .badge { padding: .05rem .4rem; border-radius: 10px; font-size: .72rem; }
  .ok { background: #14351f; color: #5ad07e; } .bad { background: #3a1d1d; color: #ff8080; }
  .token-box { background: #14351f; border: 1px solid #5ad07e; padding: .8rem; border-radius: 6px; word-break: break-all; }
</style>
</head>
<body>
<nav><strong>🔑 Llavero</strong>${nav}</nav>
<main>
<h1>${esc(title)}</h1>
${body}
</main>
</body>
</html>`;
}

export function badge(ok: boolean, yes = 'enabled', no = 'disabled'): string {
  return `<span class="badge ${ok ? 'ok' : 'bad'}">${ok ? yes : no}</span>`;
}

export function table(headers: string[], rows: string[][]): string {
  const head = headers.map((h) => `<th>${esc(h)}</th>`).join('');
  const body = rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('');
  return `<table><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${headers.length}" class="muted">vacío</td></tr>`}</tbody></table>`;
}

export function option(value: string, label?: string): string {
  return `<option value="${esc(value)}">${esc(label ?? value)}</option>`;
}
