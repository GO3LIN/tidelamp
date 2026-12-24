// The map: which way is up is the way you look. Crests, stacks, riders and the ring.
(function (root) {
  'use strict';
  const { ss } = root.TL, TAU = Math.PI * 2;
  // q: sim, yaw, span (metres from the middle to the edge), ink, glow, ring, riders [{ x, z, color, me }], hue(stack id) -> colour of whoever lit it
  function drawMap(cv, q) {
    const px = Math.round(cv.clientWidth * Math.min(2, devicePixelRatio || 1)); if (!px) return; if (cv.width !== px) cv.width = cv.height = px;
    const g = cv.getContext('2d'), R = px / 2, u = px / cv.clientWidth, k = (R - 5 * u) / q.span, { sim } = q, c = Math.cos(q.yaw), s = Math.sin(q.yaw), sea = sim.sea;
    const at = (x, z) => { const dx = x - sim.x, dz = z - sim.z; return [R + (dz * c - dx * s) * k, R - (dx * c + dz * s) * k]; };
    const edge = ([x, y], pad) => { const d = Math.hypot(x - R, y - R), m = R - pad * u; return d > m ? [R + (x - R) * m / d, R + (y - R) * m / d, true] : [x, y, false]; };
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, px, px); g.save(); g.beginPath(); g.arc(R, R, R - u, 0, TAU); g.fillStyle = 'rgba(4,14,26,.62)'; g.fill(); g.clip();
    // every crest, brighter where it stands tall, white and thick where it is breaking
    const k0 = sea.rowAt(sim.z), n = Math.ceil(q.span * 1.05 / (2 * sea.B)), step = q.span / 16; g.lineCap = 'round';
    for (let i = k0 - n; i <= k0 + n; i++) { const z = i * 2 * sea.B; let was = null; for (let x = Math.floor((sim.x - q.span) / step) * step; x < sim.x + q.span + step; x += step) { const l = sea.local(i, x), p = at(x, z); if (was) { const b = ss(1.2, 2.4, l.ph); g.strokeStyle = `rgba(214,238,248,${(.10 + .34 * ss(.25, 1, l.h / sea.hi) + .3 * b).toFixed(2)})`; g.lineWidth = (1 + 2.4 * b) * u; g.beginPath(); g.moveTo(was[0], was[1]); g.lineTo(p[0], p[1]); g.stroke(); } was = p; } }
    if (q.ring) { const p = at(q.ring.x, q.ring.z), e = edge(p, 9); g.strokeStyle = g.fillStyle = q.glow; g.lineWidth = 2.5 * u; if (!e[2]) { g.beginPath(); g.arc(p[0], p[1], q.ring.r * k, 0, TAU); if (!q.ring.open) g.setLineDash([5 * u, 5 * u]); g.stroke(); g.setLineDash([]); if (q.ring.open) { g.globalAlpha = .18; g.fill(); g.globalAlpha = 1; } } else { g.beginPath(); g.arc(e[0], e[1], 6 * u, 0, TAU); g.stroke(); } }
    for (const t of sim.stacks) { const p = at(t.x, t.zw - sim.drift); if (Math.hypot(p[0] - R, p[1] - R) > R) continue; const a = (t.lit ? 3.6 : 3) * u; g.save(); g.translate(p[0], p[1]); g.rotate(Math.PI / 4); if (t.lit) { g.fillStyle = q.hue(t.id); g.fillRect(-a, -a, 2 * a, 2 * a); } else { g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.4 * u; g.strokeRect(-a, -a, 2 * a, 2 * a); } g.restore(); }
    for (const r of q.riders) { const p = edge(at(r.x, r.z), 8); g.beginPath(); g.arc(p[0], p[1], (p[2] ? 3.5 : 5) * u, 0, TAU); g.fillStyle = r.color; g.fill(); g.lineWidth = 1.5 * u; g.strokeStyle = 'rgba(3,12,22,.9)'; g.stroke(); }
    g.translate(R, R); g.rotate(Math.atan2(Math.sin(sim.a - q.yaw), Math.cos(sim.a - q.yaw))); g.beginPath(); g.moveTo(0, -8 * u); g.lineTo(6 * u, 7 * u); g.lineTo(0, 3.5 * u); g.lineTo(-6 * u, 7 * u); g.closePath(); g.fillStyle = q.mine || q.ink; g.fill(); g.lineWidth = 1.5 * u; g.strokeStyle = 'rgba(3,12,22,.9)'; g.stroke(); g.restore();
    g.beginPath(); g.arc(R, R, R - u, 0, TAU); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.5 * u; g.stroke();
  }
  root.TL.drawMap = drawMap;
})(window);
