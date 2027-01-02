// Canvas renderer: the alpine clubhouse sheet from above, broadcast
// camera that follows the stone, brush trails, sweepers, ice spray.
// The sheet's width is drawn generously so stones and the house read
// at a glance in a small screenshot; physics stays in true metres.
import { SHEET, STONE_R, TEAMS } from './config.js';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { w: 0, h: 0, dpr: 1, portrait: false, scale: 30, cross: 46, cx: 32, viewLen: 26 };
  let pebble = [];
  function resize() {
    view.dpr = Math.min(2, window.devicePixelRatio || 1);
    view.w = window.innerWidth; view.h = window.innerHeight;
    canvas.width = view.w * view.dpr; canvas.height = view.h * view.dpr;
    view.portrait = view.h > view.w * 1.08;
    pebble = [];
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 900; i++) pebble.push([rnd() * SHEET.length, (rnd() - 0.5) * SHEET.width, rnd()]);
  }
  window.addEventListener('resize', resize);
  resize();

  // Screen mapping. Landscape: sheet runs left→right. Portrait: bottom→top.
  function layout(state) {
    const topPad = 96, botPad = state.controlsTall ? 196 : 138;
    const availLong = view.portrait ? view.h - topPad - botPad : view.w - 24;
    const availCross = view.portrait ? view.w - 16 : view.h - topPad - botPad;
    view.scale = availLong / view.viewLen;
    view.cross = Math.min(view.scale * 1.13, availCross / (SHEET.width + 0.9));
    view.originLong = view.portrait ? view.h - botPad : 12;
    view.originCross = view.portrait ? view.w / 2 : topPad + availCross / 2;
  }
  function toScreen(x, y) {
    const along = (x - (view.cx - view.viewLen / 2)) * view.scale;
    if (view.portrait) return [view.originCross + y * view.cross, view.originLong - along];
    return [view.originLong + along, view.originCross + y * view.cross];
  }
  function fromScreen(px, py) {
    if (view.portrait) {
      const along = (view.originLong - py) / view.scale;
      return { x: view.cx - view.viewLen / 2 + along, y: (px - view.originCross) / view.cross };
    }
    const along = (px - view.originLong) / view.scale;
    return { x: view.cx - view.viewLen / 2 + along, y: (py - view.originCross) / view.cross };
  }

  function draw(state) {
    // Impact shake (main decays it; reduced motion never sets it).
    const sh = state.shake || 0;
    const shx = sh ? (Math.random() - 0.5) * sh * 14 : 0;
    const shy = sh ? (Math.random() - 0.5) * sh * 10 : 0;
    // Ease the camera toward its target.
    view.cx += (state.camera.cx - view.cx) * 0.07;
    view.viewLen += (state.camera.viewLen - view.viewLen) * 0.07;
    layout(state);
    ctx.setTransform(view.dpr, 0, 0, view.dpr, shx * view.dpr, shy * view.dpr);
    drawClubhouse(state);
    drawSheet(state);
    drawTrails(state);
    if (state.phase === 'aim' && state.aimPath) drawAimPath(state);
    drawStones(state);
    drawMeasure(state);
    if (state.delivering) drawCurler(state);
    if (state.sweep.active && state.delivered) drawSweepers(state);
    drawParticles(state);
    drawRings(state);
    if (state.replayGhost) {
      const [gx, gy] = toScreen(state.replayGhost.x, state.replayGhost.y);
      const gr = Math.max(9, STONE_R * view.scale * 1.38);
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = TEAMS[state.replayGhost.team].stone;
      ctx.beginPath(); ctx.arc(gx, gy, gr, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.arc(gx, gy, gr + 4, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#fff6e3'; ctx.font = '900 15px "Trebuchet MS",sans-serif';
      ctx.textAlign = 'center'; ctx.fillText('▶ REPLAY', gx, gy - gr - 14);
    }
    drawSnow(state);
    drawMinimap(state);
    if (state.banner) drawBanner(state);
  }

  function drawClubhouse(state) {
    const g = ctx.createLinearGradient(0, 0, 0, view.h);
    g.addColorStop(0, '#173d52'); g.addColorStop(0.55, '#102e3d'); g.addColorStop(1, '#0a1f2a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, view.w, view.h);
    // Wooden boards with pine silhouettes along both sides of the sheet.
    const [x0, yTop] = toScreen(view.cx - view.viewLen / 2 - 2, -SHEET.width / 2 - 0.55);
    const [x1, yBot] = toScreen(view.cx + view.viewLen / 2 + 2, SHEET.width / 2 + 0.55);
    ctx.fillStyle = '#8b5a34';
    if (view.portrait) {
      ctx.fillRect(Math.min(x0, x1) - 26, 0, 26, view.h);
      ctx.fillRect(Math.max(x0, x1), 0, 26, view.h);
    } else {
      ctx.fillRect(0, Math.min(yTop, yBot) - 30, view.w, 30);
      ctx.fillRect(0, Math.max(yTop, yBot), view.w, 30);
    }
    ctx.fillStyle = 'rgba(59,36,22,.55)';
    const step = 64;
    for (let i = 0; i < view.w / step + 1; i++) {
      pine(i * step + 18, view.portrait ? view.h - 14 : Math.min(yTop, yBot) - 8, 15);
      pine(i * step + 44, view.portrait ? 14 : Math.max(yTop, yBot) + 22, 15);
    }
    // Pennant bunting across the top.
    const cols = ['#ff6b4a', '#ffc93c', '#2fe0cf', '#fff6e3'];
    for (let i = 0; i < 26; i++) {
      const px = (i + 0.5) * view.w / 26;
      const py = 78 + Math.sin(i / 25 * Math.PI) * 10;
      ctx.fillStyle = cols[i % 4];
      ctx.beginPath(); ctx.moveTo(px - 9, py); ctx.lineTo(px + 9, py); ctx.lineTo(px, py + 16);
      ctx.closePath(); ctx.fill();
    }
    // Crowd dots in the dark beyond the boards.
    ctx.fillStyle = 'rgba(255,246,227,.16)';
    let seed = 31;
    for (let i = 0; i < 130; i++) {
      seed = (seed * 16807) % 2147483647; const rx = seed / 2147483647 * view.w;
      seed = (seed * 16807) % 2147483647; const ry = seed / 2147483647;
      const yy = ry < 0.5 ? 84 + ry * 26 : view.h - 130 + ry * 40;
      ctx.beginPath(); ctx.arc(rx, yy, 2.4, 0, 7); ctx.fill();
    }
    if (state.venue) {
      ctx.fillStyle = 'rgba(255,246,227,.75)';
      ctx.font = '800 13px "Trebuchet MS",sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(state.venue, 14, view.h - (state.controlsTall ? 224 : 160));
    }
  }
  function pine(x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.55, y); ctx.lineTo(x - s * 0.55, y);
    ctx.closePath(); ctx.fill();
  }

  function sheetRect() {
    const [ax, ay] = toScreen(view.cx - view.viewLen / 2 - 2, -SHEET.width / 2);
    const [bx, by] = toScreen(view.cx + view.viewLen / 2 + 2, SHEET.width / 2);
    return [Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)];
  }
  function drawSheet(state) {
    const [rx, ry, rw, rh] = sheetRect();
    const g = view.portrait
      ? ctx.createLinearGradient(rx, 0, rx + rw, 0)
      : ctx.createLinearGradient(0, ry, 0, ry + rh);
    g.addColorStop(0, '#bfe6f2'); g.addColorStop(0.5, '#e8f7fc'); g.addColorStop(1, '#bfe6f2');
    ctx.fillStyle = g;
    roundRect(rx, ry, rw, rh, 18); ctx.fill();
    ctx.strokeStyle = '#7fc4dd'; ctx.lineWidth = 3; ctx.stroke();
    // Pebbled ice texture.
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    for (const [px, py, r] of pebble) {
      if (px < view.cx - view.viewLen / 2 - 1 || px > view.cx + view.viewLen / 2 + 1) continue;
      const [sx, sy] = toScreen(px, py);
      ctx.beginPath(); ctx.arc(sx, sy, 1 + r * 1.6, 0, 7); ctx.fill();
    }
    // Centre line and side lines.
    line(SHEET.hogNearX - 4, 0, SHEET.backX + 1.6, 0, 'rgba(16,46,61,.28)', 2);
    line(0, -SHEET.width / 2 + 0.12, SHEET.length, -SHEET.width / 2 + 0.12, 'rgba(29,112,184,.5)', 3);
    line(0, SHEET.width / 2 - 0.12, SHEET.length, SHEET.width / 2 - 0.12, 'rgba(29,112,184,.5)', 3);
    // Hog lines (red), tee line, back line.
    line(SHEET.hogNearX, -SHEET.width / 2, SHEET.hogNearX, SHEET.width / 2, '#d93b3b', 5);
    line(SHEET.hogFarX, -SHEET.width / 2, SHEET.hogFarX, SHEET.width / 2, '#d93b3b', 5);
    label('HOG LINE', SHEET.hogFarX - 0.55, -SHEET.width / 2 + 0.34, '#d93b3b');
    line(SHEET.teeX, -SHEET.width / 2, SHEET.teeX, SHEET.width / 2, 'rgba(16,46,61,.45)', 2.5);
    line(SHEET.backX, -SHEET.width / 2, SHEET.backX, SHEET.width / 2, 'rgba(16,46,61,.6)', 4);
    // Free guard zone shading.
    const [gx0, gy0] = toScreen(SHEET.hogFarX, -SHEET.width / 2);
    const [gx1, gy1] = toScreen(SHEET.teeX - SHEET.houseR, SHEET.width / 2);
    ctx.fillStyle = 'rgba(255,201,60,.10)';
    ctx.fillRect(Math.min(gx0, gx1), Math.min(gy0, gy1), Math.abs(gx1 - gx0), Math.abs(gy1 - gy0));
    if (state.stoneIndex < 5 && state.phase !== 'menu') {
      label('FREE GUARD ZONE', (SHEET.hogFarX + SHEET.teeX - SHEET.houseR) / 2,
        SHEET.width / 2 - 0.3, 'rgba(138,75,0,.85)');
    }
    // Painted lane stripes and club lettering under the ice.
    ctx.fillStyle = 'rgba(29,112,184,.07)';
    for (let lx = 12; lx < SHEET.length; lx += 6) {
      const [ax, ay] = toScreen(lx, -SHEET.width / 2);
      const [bx, by] = toScreen(lx + 3, SHEET.width / 2);
      ctx.fillRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
    }
    const [tx2, ty2] = toScreen(31, 1.95);
    ctx.save(); ctx.translate(tx2, ty2);
    if (view.portrait) ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = 'rgba(16,46,61,.16)';
    ctx.font = `900 ${Math.max(16, view.scale * 0.62)}px "Trebuchet MS",sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('B U T T O N F R O S T', 0, 0);
    ctx.restore();
    drawHouse();
    drawHack();
  }
  function drawHouse() {
    const [cx, cy] = toScreen(SHEET.teeX, 0);
    const rings = [
      [SHEET.houseR, '#1d70b8'], [SHEET.ring8, '#f8fcff'],
      [SHEET.ring4, '#d93b3b'], [SHEET.buttonR + 0.13, '#f8fcff'], [SHEET.buttonR, '#ffc93c'],
    ];
    for (const [r, col] of rings) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * view.scale, r * view.cross, 0, 0, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(16,46,61,.75)'; ctx.lineWidth = 3; ctx.stroke();
    }
  }
  function drawHack() {
    const [hx, hy] = toScreen(SHEET.hackX, 0);
    ctx.fillStyle = '#102e3d';
    ctx.save(); ctx.translate(hx, hy);
    if (view.portrait) ctx.rotate(Math.PI / 2);
    roundRect(-16, -7, 32, 14, 5); ctx.fill();
    ctx.fillStyle = '#ffc93c'; roundRect(-16, -2.5, 32, 5, 2); ctx.fill();
    ctx.restore();
    label('HACK', SHEET.hackX, -0.85, 'rgba(16,46,61,.7)');
  }
  function line(x0, y0, x1, y1, col, w) {
    const [ax, ay] = toScreen(x0, y0), [bx, by] = toScreen(x1, y1);
    ctx.strokeStyle = col; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  }
  function label(text, x, y, col) {
    const [sx, sy] = toScreen(x, y);
    ctx.fillStyle = col; ctx.font = '900 11px "Trebuchet MS",sans-serif';
    ctx.textAlign = 'center'; ctx.fillText(text, sx, sy);
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function drawTrails(state) {
    // Polished brush trail: the glossy lane sweeping leaves behind.
    for (const t of state.brushTrail) {
      const [sx, sy] = toScreen(t.x, t.y);
      const r = STONE_R * view.scale * 1.45 * (0.55 + t.heat * 0.55);
      ctx.fillStyle = `rgba(0,169,157,${0.20 + t.heat * 0.30})`;
      ctx.beginPath(); ctx.ellipse(sx, sy, r, r * (view.cross / view.scale) * 0.8, 0, 0, 7); ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${0.35 + t.heat * 0.40})`;
      ctx.beginPath(); ctx.ellipse(sx, sy, r * 0.55, r * 0.4 * (view.cross / view.scale), 0, 0, 7); ctx.fill();
      if (t.heat > 0.45) {
        ctx.strokeStyle = `rgba(255,107,74,${0.55 + (t.heat - 0.45) * 0.8})`;
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(sx - r * 0.5, sy - 3); ctx.lineTo(sx, sy + 3);
        ctx.lineTo(sx + r * 0.5, sy - 3); ctx.stroke();
      }
    }
    // Faint stone paths.
    for (const s of state.stones) {
      if (!s.inPlay || s.trail.length < 2) continue;
      ctx.strokeStyle = s.team === 0 ? 'rgba(255,183,3,.35)' : 'rgba(0,169,157,.35)';
      ctx.lineWidth = 3; ctx.beginPath();
      s.trail.forEach((p, i) => {
        const [sx, sy] = toScreen(p.x, p.y);
        i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy);
      });
      ctx.stroke();
    }
  }

  function drawAimPath(state) {
    const path = state.aimPath;
    if (!path || path.length < 2) return;
    for (const [col, w] of [['rgba(255,255,255,.95)', 11], ['rgba(16,46,61,.95)', 6]]) {
      ctx.strokeStyle = col;
      ctx.lineWidth = w; ctx.setLineDash([3, 13]); ctx.lineCap = 'round';
      ctx.beginPath();
      path.forEach((p, i) => {
        const [sx, sy] = toScreen(p.x, p.y);
        i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy);
      });
      ctx.stroke();
    }
    ctx.setLineDash([]);
    const end = path[path.length - 1];
    const [ex, ey] = toScreen(end.x, end.y);
    const team = TEAMS[state.currentTeam];
    ctx.strokeStyle = team.stone; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(ex, ey, STONE_R * view.scale * 1.35, 0, 7); ctx.stroke();
    ctx.fillStyle = team.stone;
    ctx.beginPath(); ctx.arc(ex, ey, 4, 0, 7); ctx.fill();
    // Broom target where the skip stands.
    const [tx, ty] = toScreen(state.aimTarget.x, state.aimTarget.y);
    ctx.strokeStyle = '#ff6b4a'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tx - 11, ty); ctx.lineTo(tx + 11, ty);
    ctx.moveTo(tx, ty - 11); ctx.lineTo(tx, ty + 11); ctx.stroke();
  }

  function drawStones(state) {
    const sorted = [...state.stones].filter(s => s.inPlay)
      .sort((a, b) => a.y - b.y);
    for (const s of sorted) drawStone(s, state);
  }
  function drawStone(s, state) {
    const [sx, sy] = toScreen(s.x, s.y);
    const r = Math.max(9, STONE_R * view.scale * 1.55);
    const team = TEAMS[s.team];
    // Contact shadow.
    ctx.fillStyle = 'rgba(16,46,61,.30)';
    ctx.beginPath(); ctx.ellipse(sx + r * 0.16, sy + r * 0.34, r * 0.98, r * 0.62, 0, 0, 7); ctx.fill();
    // Granite body.
    const g = ctx.createRadialGradient(sx - r * 0.35, sy - r * 0.4, r * 0.15, sx, sy, r);
    g.addColorStop(0, '#f4f7f9'); g.addColorStop(0.55, '#c9d4db'); g.addColorStop(1, '#8fa3ae');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fill();
    ctx.strokeStyle = '#33424c'; ctx.lineWidth = 2.2; ctx.stroke();
    // Speckles.
    ctx.fillStyle = 'rgba(51,66,76,.5)';
    let seed = (s.id + 3) * 7919;
    for (let i = 0; i < 14; i++) {
      seed = (seed * 16807) % 2147483647; const a = seed / 2147483647 * 6.283;
      seed = (seed * 16807) % 2147483647; const d = (0.25 + seed / 2147483647 * 0.62) * r;
      ctx.beginPath(); ctx.arc(sx + Math.cos(a) * d, sy + Math.sin(a) * d, 1.3, 0, 7); ctx.fill();
    }
    // Team band (striped for teal so colour-blind players can tell).
    ctx.save();
    ctx.beginPath(); ctx.arc(sx, sy, r * 0.82, 0, 7); ctx.clip();
    ctx.fillStyle = team.stone;
    ctx.fillRect(sx - r, sy - r * 0.26, r * 2, r * 0.52);
    if (state.settings.patterns && team.pattern === 'stripe') {
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      for (let i = -2; i <= 2; i++) ctx.fillRect(sx + i * r * 0.42 - 1.8, sy - r * 0.26, 3.6, r * 0.52);
    }
    ctx.restore();
    // Thick team ring + white outline: team reads at thumbnail size.
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(3, r * 0.14);
    ctx.beginPath(); ctx.arc(sx, sy, r * 0.97, 0, 7); ctx.stroke();
    ctx.strokeStyle = team.stone; ctx.lineWidth = Math.max(5, r * 0.30);
    ctx.beginPath(); ctx.arc(sx, sy, r * 0.84, 0, 7); ctx.stroke();
    ctx.strokeStyle = team.dark; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx, sy, r * 0.68, 0, 7); ctx.stroke();
    // Handle: stem + grip bar, rotated by the stone's spin angle.
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(s.angle);
    ctx.strokeStyle = team.dark; ctx.lineWidth = Math.max(3.5, r * 0.24); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, r * 0.42); ctx.lineTo(0, -r * 0.18); ctx.stroke();
    ctx.strokeStyle = team.light; ctx.lineWidth = Math.max(4, r * 0.3);
    ctx.beginPath(); ctx.moveTo(-r * 0.42, -r * 0.24); ctx.lineTo(r * 0.42, -r * 0.24); ctx.stroke();
    ctx.fillStyle = team.dark;
    ctx.beginPath(); ctx.arc(0, r * 0.42, Math.max(2.5, r * 0.16), 0, 7); ctx.fill();
    // Rotation notch on the rim.
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(r * 0.92, 0, Math.max(2, r * 0.13), 0, 7); ctx.fill();
    ctx.restore();
    // Counting-stone ring after an end.
    if (state.counting && state.counting.has(s)) {
      ctx.strokeStyle = '#ffc93c'; ctx.lineWidth = 3.5;
      ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.arc(sx, sy, r + 6, 0, 7); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (state.delivered === s && s.moving) {
      ctx.strokeStyle = 'rgba(255,107,74,.8)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(sx, sy, r + 4 + Math.sin(state.time * 9) * 1.6, 0, 7); ctx.stroke();
    }
  }

  // Broadcast measure: numbered badges on counting stones + shot distance.
  function drawMeasure(state) {
    if (state.phase === 'menu') return;
    const inHouse = state.stones.filter(s => s.inPlay &&
      Math.hypot(s.x - SHEET.teeX, s.y) <= SHEET.houseR + STONE_R)
      .sort((a, b) => Math.hypot(a.x - SHEET.teeX, a.y) -
        Math.hypot(b.x - SHEET.teeX, b.y));
    if (!inHouse.length) return;
    const lead = inHouse[0].team;
    let n = 0;
    for (const s of inHouse) {
      if (s.team !== lead) break;
      n++;
      const [sx, sy] = toScreen(s.x, s.y);
      const r = Math.max(9, STONE_R * view.scale * 1.55);
      ctx.fillStyle = '#ffc93c'; ctx.strokeStyle = '#102e3d'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(sx + r * 0.85, sy - r * 0.85, 13, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#102e3d'; ctx.font = '900 16px "Trebuchet MS",sans-serif';
      ctx.textAlign = 'center'; ctx.fillText(String(n), sx + r * 0.85, sy - r * 0.85 + 6);
      if (n === 1) {
        const cm = Math.round(Math.hypot(s.x - SHEET.teeX, s.y) * 100);
        ctx.font = '900 17px "Trebuchet MS",sans-serif';
        const label = `SHOT STONE · ${cm} cm`;
        const w = ctx.measureText(label).width + 18;
        ctx.fillStyle = 'rgba(16,46,61,.92)';
        roundRect(sx - w / 2, sy - r - 34, w, 26, 13); ctx.fill();
        ctx.strokeStyle = '#ffc93c'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#fff6e3'; ctx.fillText(label, sx, sy - r - 16);
      }
    }
  }
  function drawCurler(state) {
    const s = state.delivered;
    if (!s) return;
    const [sx, sy] = toScreen(s.x - 0.55, s.y);
    const team = TEAMS[s.team];
    ctx.fillStyle = 'rgba(16,46,61,.3)';
    ctx.beginPath(); ctx.ellipse(sx, sy + 12, 17, 7, 0, 0, 7); ctx.fill();
    ctx.fillStyle = team.stone;
    ctx.beginPath(); ctx.arc(sx, sy, 17, 0, 7); ctx.fill();
    ctx.strokeStyle = team.dark; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#f2c49b';
    ctx.beginPath(); ctx.arc(sx + 5, sy - 4, 8.5, 0, 7); ctx.fill();
    ctx.fillStyle = team.dark;
    ctx.beginPath(); ctx.arc(sx + 5, sy - 7, 8.5, Math.PI, 0); ctx.fill(); // woolly hat
    ctx.fillStyle = '#fff6e3';
    ctx.beginPath(); ctx.arc(sx + 5, sy - 15, 3.2, 0, 7); ctx.fill();
    ctx.strokeStyle = team.dark; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx + 8, sy + 6); ctx.lineTo(sx + 20, sy + 10); ctx.stroke();
  }

  function drawSweepers(state) {
    const s = state.delivered;
    const heat = state.sweep.heat;
    for (const side of [-1, 1]) {
      const wx = s.x + 0.55, wy = s.y + side * 0.62;
      const [sx, sy] = toScreen(wx, wy);
      const team = TEAMS[s.team];
      const scrub = Math.sin(state.time * 26 + side * 2) * (3 + heat * 7);
      const stride = Math.sin(state.time * 11 + side * 3) * 7;
      // Sweeper: shadow, striding legs, jacket body, head + woolly hat.
      ctx.fillStyle = 'rgba(16,46,61,.32)';
      ctx.beginPath(); ctx.ellipse(sx, sy + 16, 20, 8, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#24313a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx - 3, sy + 8); ctx.lineTo(sx - 8 + stride, sy + 19); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx + 4, sy + 8); ctx.lineTo(sx + 9 - stride, sy + 19); ctx.stroke();
      ctx.fillStyle = team.dark;
      ctx.beginPath(); ctx.arc(sx, sy, 19, 0, 7); ctx.fill();
      ctx.fillStyle = team.stone;
      ctx.beginPath(); ctx.arc(sx, sy, 14.5, 0, 7); ctx.fill();
      ctx.strokeStyle = team.dark; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(sx + 6, sy + 4); ctx.lineTo(sx + 17, sy + side * 7); ctx.stroke();
      ctx.fillStyle = '#f2c49b';
      ctx.beginPath(); ctx.arc(sx + 2, sy - 3, 7.5, 0, 7); ctx.fill();
      ctx.fillStyle = team.dark;
      ctx.beginPath(); ctx.arc(sx + 2, sy - 6, 7.5, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#fff6e3';
      ctx.beginPath(); ctx.arc(sx + 2, sy - 13, 3, 0, 7); ctx.fill();
      // Broom reaching in front of the stone, scrubbing.
      const [bx, by] = toScreen(s.x + 0.52, s.y + side * 0.16);
      ctx.strokeStyle = '#5d3a1a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(bx + scrub, by); ctx.stroke();
      ctx.fillStyle = '#ff6b4a'; ctx.strokeStyle = '#102e3d'; ctx.lineWidth = 2.5;
      ctx.save(); ctx.translate(bx + scrub, by); ctx.rotate(side * 0.5);
      roundRect(-20, -8, 40, 16, 6); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    // Heat glow under the stone.
    if (heat > 0.15) {
      const [sx, sy] = toScreen(s.x, s.y);
      const r = STONE_R * view.scale * 2.1;
      const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, r);
      g.addColorStop(0, `rgba(255,201,60,${heat * 0.4})`);
      g.addColorStop(1, 'rgba(255,201,60,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fill();
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      const [sx, sy] = toScreen(p.x, p.y);
      ctx.fillStyle = p.col;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.beginPath(); ctx.arc(sx, sy, p.r, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const f of state.floaters) {
      const [sx, sy] = toScreen(f.x, f.y);
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
      ctx.font = '900 19px "Trebuchet MS",sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(10,31,42,.85)'; ctx.lineWidth = 4;
      ctx.strokeText(f.text, sx, sy - (1.4 - f.life) * 26);
      ctx.fillStyle = f.col;
      ctx.fillText(f.text, sx, sy - (1.4 - f.life) * 26);
    }
    ctx.globalAlpha = 1;
  }

  // Full-sheet strip: the whole rink at a glance, stones as dots.
  function drawMinimap(state) {
    if (state.phase === 'menu' || document.body.classList.contains('clean')) return;
    const w = Math.min(420, view.w * 0.44), h = 30;
    const x = (view.w - w) / 2, y = 92;
    ctx.fillStyle = 'rgba(10,31,42,.82)';
    roundRect(x - 6, y - 4, w + 12, h + 8, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(127,196,221,.6)'; ctx.lineWidth = 1.5; ctx.stroke();
    const mx = mxv => x + mxv / SHEET.length * w;
    const my = myv => y + h / 2 + myv / SHEET.width * (h - 8);
    ctx.fillStyle = '#ddf2f8';
    roundRect(x, y + 3, w, h - 6, 6); ctx.fill();
    // House on the strip.
    const hx = mx(SHEET.teeX);
    for (const [r, col] of [[SHEET.houseR, '#1d70b8'], [SHEET.ring8, '#fff'], [SHEET.ring4, '#d93b3b']]) {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(hx, y + h / 2, r / SHEET.length * w, r / SHEET.width * (h - 8), 0, 0, 7); ctx.fill();
    }
    ctx.fillStyle = 'rgba(217,59,59,.8)';
    ctx.fillRect(mx(SHEET.hogFarX), y + 3, 2, h - 6);
    ctx.fillRect(mx(SHEET.hogNearX), y + 3, 2, h - 6);
    // Camera window.
    ctx.strokeStyle = 'rgba(255,201,60,.9)'; ctx.lineWidth = 2;
    ctx.strokeRect(mx(view.cx - view.viewLen / 2), y + 1.5, view.viewLen / SHEET.length * w, h - 3);
    ctx.fillStyle = 'rgba(255,246,227,.85)';
    ctx.font = '900 9px "Trebuchet MS",sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('HACK', mx(SHEET.hackX), y + 11);
    ctx.fillText('HOUSE', hx, y + 11);
    for (const s of state.stones) {
      if (!s.inPlay) continue;
      ctx.fillStyle = TEAMS[s.team].stone;
      ctx.strokeStyle = TEAMS[s.team].dark; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(mx(s.x), my(s.y), 4.2, 0, 7); ctx.fill(); ctx.stroke();
    }
  }

  function drawRings(state) {
    for (const r of state.rings || []) {
      const [sx, sy] = toScreen(r.x, r.y);
      ctx.globalAlpha = Math.max(0, r.life);
      ctx.strokeStyle = r.col; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx, sy, 12 + (1 - r.life) * 46, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  function drawSnow(state) {
    if (state.settings.reducedMotion) return;
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    let seed = 97;
    for (let i = 0; i < 70; i++) {
      seed = (seed * 16807) % 2147483647; const rx = seed / 2147483647;
      seed = (seed * 16807) % 2147483647; const ry = seed / 2147483647;
      const sx = ((rx * view.w + state.time * (14 + ry * 22)) % view.w);
      const sy = ((ry * view.h + state.time * (26 + rx * 30)) % view.h);
      ctx.beginPath(); ctx.arc(sx, sy, 1.1 + ry * 1.8, 0, 7); ctx.fill();
    }
    // Warm lantern glow in the clubhouse corners.
    for (const [lx, ly] of [[26, 120], [view.w - 26, 120]]) {
      const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, 90);
      g.addColorStop(0, 'rgba(255,183,3,.35)'); g.addColorStop(1, 'rgba(255,183,3,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(lx, ly, 90, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffb703';
      ctx.beginPath(); ctx.arc(lx, ly, 5, 0, 7); ctx.fill();
    }
  }
  function drawBanner(state) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `900 ${Math.min(64, view.w * 0.085)}px "Trebuchet MS",sans-serif`;
    ctx.strokeStyle = 'rgba(10,31,42,.9)'; ctx.lineWidth = 8;
    const y = view.h * 0.34;
    ctx.strokeText(state.banner, view.w / 2, y);
    ctx.fillStyle = '#ffc93c';
    ctx.fillText(state.banner, view.w / 2, y);
    ctx.restore();
  }

  return { draw, resize, toScreen, fromScreen, view };
}
