// ── Trading Dashboard — Cloudflare Worker API ────────────────────────────────
// Bindings available: DB (D1), STORAGE (R2), JWT_SECRET (secret)
// Routes:
//   GET  /api/health
//   POST /api/auth/register
//   POST /api/auth/login
//   GET  /api/trades          (auth required)
//   POST /api/trades          (auth required)
//   GET  /api/journals        (auth required)
//   POST /api/journals        (auth required)

export default {
  async fetch(request, env) {
    const url    = new URL(request.url);
    const path   = url.pathname;
    const method = request.method;

    // CORS headers for Pages frontend
    const cors = {
      'Access-Control-Allow-Origin':  '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };

    if (method === 'OPTIONS') return new Response(null, { headers: cors });

    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json', ...cors },
      });

    const err = (msg, status = 400) => json({ error: msg }, status);

    try {
      // ── Health ──────────────────────────────────────────────────────────────
      if (path === '/api/health' && method === 'GET') {
        return json({ ok: true, env: env.ENVIRONMENT });
      }

      // ── Auth ────────────────────────────────────────────────────────────────
      if (path === '/api/auth/register' && method === 'POST') {
        // Placeholder — implement with D1 + bcrypt-compatible hashing
        return json({ message: 'Registration coming soon' }, 501);
      }

      if (path === '/api/auth/login' && method === 'POST') {
        // Placeholder — returns JWT on success
        return json({ message: 'Login coming soon' }, 501);
      }

      // ── Trades ──────────────────────────────────────────────────────────────
      if (path === '/api/trades') {
        // Placeholder — will query D1 per authenticated user
        if (method === 'GET')  return json({ trades: [] });
        if (method === 'POST') return json({ message: 'Trade saved' }, 201);
      }

      // ── Journals ────────────────────────────────────────────────────────────
      if (path === '/api/journals') {
        if (method === 'GET')  return json({ journals: {} });
        if (method === 'POST') return json({ message: 'Journal saved' }, 201);
      }

      return err('Not found', 404);
    } catch (e) {
      return err(`Internal error: ${e.message}`, 500);
    }
  },
};
