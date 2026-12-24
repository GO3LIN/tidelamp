// Hands riders a short-lived pass to Cloudflare's TURN relay. The key that makes passes stays here.
// Setup: see README.md in this folder.
const TTL = 4 * 3600; // seconds; long enough for an evening, too short to be worth stealing

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '', allowed = (env.ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const head = { 'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : 'null', Vary: 'Origin', 'Cache-Control': 'no-store' };
    const say = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { ...head, 'Content-Type': 'application/json' } });
    if (!allowed.includes(origin)) return say(403, { error: 'origin' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...head, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Max-Age': '86400' } });
    if (request.method !== 'POST') return say(405, { error: 'method' });
    const { success } = await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'none' }); if (!success) return say(429, { error: 'slow down' });
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, { method: 'POST', headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: TTL }) });
    if (!r.ok) { console.error('turn', r.status); return say(502, { error: 'relay' }); }
    const { iceServers } = await r.json(); return say(200, { iceServers, ttl: TTL });
  },
};
