// All drawing for Emberfall Lantern: stone, lantern light, the little
// keeper, ghost wisps, the HUD, the filling minimap and every screen.
// Nothing here loads an image — every pixel is painted from code.

import { hash2, clamp, formatTime } from "./rng.js";
import { LEVELS, keyOf } from "./maze.js";

export const TILE = 48;
export const VIEW = { x: 24, y: 88, w: 856, h: 608 };
const SIDE = { x: 896, w: 360 };
const GOLD = "#f2b64f";
const TEAL = "#3fe0c5";
const INK = "#e8eefc";
const DIM = "#93a5c4";

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill) {
  rr(ctx, x, y, w, h, 14);
  ctx.fillStyle = fill || "rgba(13, 20, 36, 0.92)";
  ctx.fill();
  ctx.strokeStyle = "rgba(120, 150, 205, 0.28)";
  ctx.lineWidth = 1;
  ctx.stroke();
  rr(ctx, x + 1, y + 1, w - 2, h - 2, 13);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.05)";
  ctx.stroke();
}

function text(ctx, str, x, y, size, color, align, weight) {
  ctx.font = (weight || 700) + " " + size + "px 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
  ctx.fillStyle = color;
  ctx.textAlign = align || "left";
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
}

export function draw(ctx, G) {
  drawBackdrop(ctx, G);
  drawWorld(ctx, G);
  drawTopBar(ctx, G);
  drawSidebar(ctx, G);
  if (G.state === "start") drawStartScreen(ctx, G);
  if (G.state === "paused") drawPauseScreen(ctx, G);
  if (G.state === "clear") drawClearScreen(ctx, G, false);
  if (G.state === "victory") drawClearScreen(ctx, G, true);
  if (G.flashT > 0) {
    ctx.fillStyle = "rgba(150, 90, 255," + (G.flashT * 0.35).toFixed(3) + ")";
    ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
  }
}

function drawBackdrop(ctx, G) {
  const g = ctx.createLinearGradient(0, 0, 0, 720);
  g.addColorStop(0, "#0c1424");
  g.addColorStop(0.55, "#081020");
  g.addColorStop(1, "#05080f");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1280, 720);
  // Faint stars / dust in the page margin.
  for (let i = 0; i < 90; i++) {
    const x = hash2(i, 7, 99) * 1280;
    const y = hash2(i, 13, 99) * 720;
    ctx.fillStyle = "rgba(170, 195, 240," + (0.05 + hash2(i, 3, 99) * 0.13).toFixed(3) + ")";
    ctx.fillRect(x, y, 1.6, 1.6);
  }
  void G;
}

// ---------- world ----------

function tileToScreen(G, tx, ty) {
  return [VIEW.x + tx * TILE - G.camX, VIEW.y + ty * TILE - G.camY];
}

function drawWorld(ctx, G) {
  const L = G.level;
  ctx.save();
  rr(ctx, VIEW.x, VIEW.y, VIEW.w, VIEW.h, 16);
  ctx.clip();
  ctx.fillStyle = "#0a101d";
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);

  const x0 = Math.max(0, Math.floor(G.camX / TILE) - 1);
  const y0 = Math.max(0, Math.floor(G.camY / TILE) - 1);
  const x1 = Math.min(L.cols - 1, x0 + Math.ceil(VIEW.w / TILE) + 2);
  const y1 = Math.min(L.rows - 1, y0 + Math.ceil(VIEW.h / TILE) + 2);

  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const [sx, sy] = tileToScreen(G, tx, ty);
      const seen = G.explored.has(keyOf(tx, ty));
      const dist = Math.hypot(tx + 0.5 - G.player.x, ty + 0.5 - G.player.y);
      if (L.grid[ty][tx] === 1) drawWall(ctx, G, tx, ty, sx, sy, seen, dist);
      else drawFloor(ctx, G, tx, ty, sx, sy, seen, dist);
    }
  }

  drawClickPath(ctx, G);
  for (const rune of L.runes) if (!rune.used) drawRune(ctx, G, rune);
  for (const ember of L.embers) if (!ember.got) drawEmber(ctx, G, ember);
  if (!G.hasKey && !G.doorOpen) drawKey(ctx, G, L.key);
  if (L.door) drawDoor(ctx, G, L.door);
  drawExit(ctx, G, L.exit);
  drawStartMark(ctx, G, L.start);
  for (const wisp of L.wisps) drawWisp(ctx, G, wisp);
  drawPlayer(ctx, G);
  drawParticles(ctx, G);
  drawLighting(ctx, G);
  drawFloaters(ctx, G);

  if (G.messageT > 0 && G.state === "playing") {
    const a = clamp(G.messageT, 0, 1);
    ctx.globalAlpha = a;
    const w = ctx.measureText(G.message).width;
    void w;
    panel(ctx, VIEW.x + VIEW.w / 2 - 230, VIEW.y + 18, 460, 44, "rgba(10, 16, 30, 0.88)");
    text(ctx, G.message, VIEW.x + VIEW.w / 2, VIEW.y + 41, 19, "#ffd98a", "center", 700);
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  rr(ctx, VIEW.x, VIEW.y, VIEW.w, VIEW.h, 16);
  ctx.strokeStyle = "rgba(242, 182, 79, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function shadeFor(seen, dist) {
  if (!seen && dist > 5.6) return 0.16;
  return clamp(1.12 - dist / 9.5, 0.34, 1);
}

function drawFloor(ctx, G, tx, ty, sx, sy, seen, dist) {
  const h = hash2(tx, ty, G.level.seed);
  const shade = shadeFor(seen, dist);
  const base = 24 + Math.floor(h * 10);
  ctx.fillStyle = "rgb(" + Math.floor(base * 0.82 * shade + 6) + "," +
    Math.floor((base + 8) * shade + 8) + "," + Math.floor((base + 26) * shade + 12) + ")";
  ctx.fillRect(sx, sy, TILE, TILE);
  ctx.strokeStyle = "rgba(0,0,0,0.38)";
  ctx.lineWidth = 1;
  ctx.strokeRect(sx + 0.5, sy + 0.5, TILE - 1, TILE - 1);
  if ((tx + ty) % 2 === 0) {
    ctx.fillStyle = "rgba(255,255,255,0.022)";
    ctx.fillRect(sx, sy, TILE, TILE);
  }
  // Speckles and the odd crack, fixed per tile by the hash.
  ctx.fillStyle = "rgba(190, 210, 245," + (0.10 * shade).toFixed(3) + ")";
  for (let i = 0; i < 3; i++) {
    const px = sx + 6 + hash2(tx * 3 + i, ty, 5) * (TILE - 12);
    const py = sy + 6 + hash2(tx, ty * 3 + i, 6) * (TILE - 12);
    ctx.fillRect(px, py, 2, 2);
  }
  if (h > 0.82) {
    ctx.strokeStyle = "rgba(0,0,0," + (0.35 * shade).toFixed(3) + ")";
    ctx.beginPath();
    ctx.moveTo(sx + 8 + h * 10, sy + 34);
    ctx.lineTo(sx + 20 + h * 8, sy + 24);
    ctx.lineTo(sx + 30, sy + 30);
    ctx.stroke();
  }
  if (h < 0.07) {
    ctx.strokeStyle = "rgba(63, 224, 197," + (0.13 * shade).toFixed(3) + ")";
    ctx.beginPath();
    ctx.arc(sx + TILE / 2, sy + TILE / 2, 13, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawWall(ctx, G, tx, ty, sx, sy, seen, dist) {
  const h = hash2(tx, ty, G.level.seed + 31);
  const shade = shadeFor(seen, dist);
  // Drop shadow onto the floor below.
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(sx + 2, sy + 6, TILE - 2, TILE - 2);
  const top = ctx.createLinearGradient(sx, sy, sx, sy + TILE);
  const r = Math.floor((64 + h * 16) * shade);
  const gg = Math.floor((82 + h * 16) * shade);
  const b = Math.floor((118 + h * 20) * shade);
  top.addColorStop(0, "rgb(" + (r + 22) + "," + (gg + 24) + "," + (b + 26) + ")");
  top.addColorStop(0.72, "rgb(" + r + "," + gg + "," + b + ")");
  top.addColorStop(1, "rgb(" + Math.floor(r * 0.55) + "," + Math.floor(gg * 0.55) + "," + Math.floor(b * 0.6) + ")");
  ctx.fillStyle = top;
  rr(ctx, sx + 1, sy + 1, TILE - 2, TILE - 2, 5);
  ctx.fill();
  // Lit top edge, dark foot: the block reads as raised stone.
  ctx.fillStyle = "rgba(205, 228, 255," + (0.38 * shade).toFixed(3) + ")";
  ctx.fillRect(sx + 4, sy + 2, TILE - 8, 2.5);
  ctx.fillStyle = "rgba(0,0,0,0.42)";
  ctx.fillRect(sx + 3, sy + TILE - 6, TILE - 6, 3.5);
  // Brick seams, offset per row.
  ctx.strokeStyle = "rgba(8, 13, 24," + (0.5 * shade).toFixed(3) + ")";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(sx + 3, sy + TILE * 0.52);
  ctx.lineTo(sx + TILE - 3, sy + TILE * 0.52);
  const seam = sx + 10 + h * (TILE - 20);
  ctx.moveTo(seam, sy + 4);
  ctx.lineTo(seam, sy + TILE * 0.52);
  const seam2 = sx + 8 + hash2(ty, tx, 8) * (TILE - 16);
  ctx.moveTo(seam2, sy + TILE * 0.52);
  ctx.lineTo(seam2, sy + TILE - 5);
  ctx.stroke();
  // Moss in the corners of some blocks.
  if (h > 0.55) {
    ctx.fillStyle = "rgba(64, 160, 120," + (0.5 * shade).toFixed(3) + ")";
    for (let i = 0; i < 4; i++) {
      const px = sx + 5 + hash2(tx + i * 7, ty, 11) * (TILE - 10);
      const py = sy + TILE - 12 + hash2(tx, ty + i * 5, 12) * 7;
      ctx.beginPath();
      ctx.arc(px, py, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function glowDot(ctx, x, y, radius, color, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEmber(ctx, G, ember) {
  const [sx, sy] = tileToScreen(G, ember.x, ember.y);
  const cx = sx + TILE / 2;
  const cy = sy + TILE / 2 + Math.sin(G.animT * 3 + ember.x * 1.7 + ember.y) * 2.5;
  glowDot(ctx, cx, cy, 30, "rgba(255, 150, 50, 0.85)", 0.55);
  ctx.save();
  ctx.translate(cx, cy);
  const flick = 1 + Math.sin(G.animT * 9 + ember.x * 3) * 0.12;
  ctx.scale(flick, flick);
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.bezierCurveTo(7, -3, 8, 4, 0, 10);
  ctx.bezierCurveTo(-8, 4, -7, -3, 0, -11);
  const g = ctx.createLinearGradient(0, -11, 0, 10);
  g.addColorStop(0, "#ffe9a8");
  g.addColorStop(0.55, "#ffb347");
  g.addColorStop(1, "#f06423");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 3, 3.2, 5, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#fff6d8";
  ctx.fill();
  ctx.restore();
}

function drawKey(ctx, G, key) {
  const [sx, sy] = tileToScreen(G, key.x, key.y);
  const cx = sx + TILE / 2;
  const cy = sy + TILE / 2 + Math.sin(G.animT * 2.4) * 3;
  glowDot(ctx, cx, cy, 42, "rgba(255, 205, 80, 0.9)", 0.6);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.5 + Math.sin(G.animT * 2.4) * 0.08);
  ctx.strokeStyle = "#ffd35c";
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(-9, 0, 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-2, 0);
  ctx.lineTo(15, 0);
  ctx.moveTo(10, 0);
  ctx.lineTo(10, 7);
  ctx.moveTo(15, 0);
  ctx.lineTo(15, 9);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255, 246, 210, 0.9)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(-9, 0, 7, Math.PI * 0.9, Math.PI * 1.7);
  ctx.stroke();
  ctx.restore();
  labelPill(ctx, cx, sy - 4, "KEY", "#3a2a08", "#ffd35c");
}

function labelPill(ctx, cx, y, str, bg, fg) {
  ctx.font = "800 11px 'Segoe UI', Arial, sans-serif";
  const w = ctx.measureText(str).width + 16;
  rr(ctx, cx - w / 2, y - 10, w, 20, 10);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = fg;
  ctx.lineWidth = 1;
  ctx.stroke();
  text(ctx, str, cx, y + 0.5, 11, fg, "center", 800);
}

function drawDoor(ctx, G, door) {
  const [sx, sy] = tileToScreen(G, door.x, door.y);
  const cx = sx + TILE / 2;
  if (G.doorOpen) {
    ctx.strokeStyle = "rgba(242, 182, 79, 0.5)";
    ctx.lineWidth = 3;
    ctx.strokeRect(sx + 5, sy + 5, TILE - 10, TILE - 10);
    return;
  }
  glowDot(ctx, cx, sy + TILE / 2, 40, "rgba(255, 190, 70, 0.8)", 0.4);
  ctx.fillStyle = "#241a0c";
  rr(ctx, sx + 3, sy + 2, TILE - 6, TILE - 4, 6);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  rr(ctx, sx + 3, sy + 2, TILE - 6, TILE - 4, 6);
  ctx.stroke();
  ctx.strokeStyle = "#c98f2e";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  for (let i = 0; i < 4; i++) {
    const bx = sx + 11 + i * 9;
    ctx.beginPath();
    ctx.moveTo(bx, sy + 7);
    ctx.lineTo(bx, sy + TILE - 7);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(sx + 6, sy + TILE / 2);
  ctx.lineTo(sx + TILE - 6, sy + TILE / 2);
  ctx.stroke();
  // Padlock.
  ctx.fillStyle = "#ffd35c";
  rr(ctx, cx - 8, sy + TILE / 2 - 4, 16, 14, 3);
  ctx.fill();
  ctx.strokeStyle = "#ffd35c";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, sy + TILE / 2 - 5, 6, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = "#3a2a08";
  ctx.beginPath();
  ctx.arc(cx, sy + TILE / 2 + 3, 2.6, 0, Math.PI * 2);
  ctx.fill();
  labelPill(ctx, cx, sy - 4, G.hasKey ? "OPEN IT" : "LOCKED", "#2c1f06", "#ffd35c");
}

function drawExit(ctx, G, exit) {
  const [sx, sy] = tileToScreen(G, exit.x, exit.y);
  const cx = sx + TILE / 2;
  const cy = sy + TILE / 2;
  // Light pillar so the way out reads from across the room.
  const pillar = ctx.createLinearGradient(0, cy - 150, 0, cy + 20);
  pillar.addColorStop(0, "rgba(63, 224, 197, 0)");
  pillar.addColorStop(1, "rgba(63, 224, 197, 0.30)");
  ctx.fillStyle = pillar;
  ctx.fillRect(cx - 15, cy - 150, 30, 170);
  glowDot(ctx, cx, cy, 74, "rgba(63, 224, 197, 0.95)", 0.65);
  // Stone arch.
  ctx.strokeStyle = "#7d92b8";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy + 4, 21, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = "#5c719c";
  ctx.fillRect(cx - 24, cy + 2, 7, 20);
  ctx.fillRect(cx + 17, cy + 2, 7, 20);
  // Swirling portal heart.
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 20);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.4, "#a8fff0");
  g.addColorStop(0.8, TEAL);
  g.addColorStop(1, "rgba(20, 140, 130, 0.15)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 1, 16, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const a = G.animT * 1.8 + i * 2.1;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 1, 11, 15, 0, a, a + 1.5);
    ctx.stroke();
  }
  for (let i = 0; i < 7; i++) {
    const ph = (G.animT * 0.45 + hash2(i, 4, 21)) % 1;
    const px = cx + Math.sin(i * 2.4 + G.animT * 2) * 14;
    const py = cy + 18 - ph * 64;
    ctx.fillStyle = "rgba(168, 255, 240," + (0.85 * (1 - ph)).toFixed(3) + ")";
    ctx.beginPath();
    ctx.arc(px, py, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  labelPill(ctx, cx, sy - 8, "EXIT", "#06302a", "#7df5dd");
}

function drawStartMark(ctx, G, start) {
  const [sx, sy] = tileToScreen(G, start.x, start.y);
  ctx.strokeStyle = "rgba(147, 165, 196, 0.55)";
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.arc(sx + TILE / 2, sy + TILE / 2, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawRune(ctx, G, rune) {
  const [sx, sy] = tileToScreen(G, rune.x, rune.y);
  const cx = sx + TILE / 2;
  const cy = sy + TILE / 2;
  const pulse = 0.6 + Math.sin(G.animT * 3.2 + rune.x) * 0.25;
  ctx.strokeStyle = "rgba(63, 224, 197," + pulse.toFixed(3) + ")";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = TEAL;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-6, -6, 12, 12);
  ctx.restore();
  ctx.fillStyle = "#06302a";
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
}

function drawWisp(ctx, G, wisp) {
  const [sx, sy] = tileToScreen(G, wisp.x - 0.5, wisp.y - 0.5);
  const cx = sx + TILE / 2;
  const cy = sy + TILE / 2 + Math.sin(G.animT * 3.4 + wisp.phase) * 4;
  glowDot(ctx, cx, cy, 46, "rgba(160, 110, 255, 0.95)", 0.55);
  ctx.save();
  ctx.translate(cx, cy);
  const sway = Math.sin(G.animT * 5 + wisp.phase) * 0.14;
  ctx.rotate(sway);
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.bezierCurveTo(13, -8, 14, 8, 6, 17);
  ctx.bezierCurveTo(3, 12, 0, 18, -3, 13);
  ctx.bezierCurveTo(-7, 19, -13, 7, -12, -4);
  ctx.bezierCurveTo(-11, -13, -5, -17, 0, -20);
  const g = ctx.createLinearGradient(0, -20, 0, 18);
  g.addColorStop(0, "#e6dcff");
  g.addColorStop(0.45, "#a678ff");
  g.addColorStop(1, "rgba(90, 50, 200, 0.55)");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.fillStyle = "#1c1038";
  ctx.beginPath();
  ctx.ellipse(-4.5, -3, 2.6, 3.8, 0, 0, Math.PI * 2);
  ctx.ellipse(4.5, -3, 2.6, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 5, 3, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx, G) {
  const p = G.player;
  const [sx, sy] = tileToScreen(G, p.x - 0.5, p.y - 0.5);
  const cx = sx + TILE / 2;
  const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * 3.2 : Math.sin(G.animT * 2.2) * 1.1;
  const cy = sy + TILE / 2 - bob;
  const blink = G.invulnT > 0 && Math.floor(G.animT * 14) % 2 === 0;
  ctx.save();
  if (blink) ctx.globalAlpha = 0.35;
  // Shadow.
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.beginPath();
  ctx.ellipse(cx, sy + TILE - 7, 15, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  const face = p.dirX < -0.1 ? -1 : 1;
  // Cloak.
  const sway = p.moving ? Math.sin(p.walkPhase) * 2.4 : 0;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 17);
  ctx.bezierCurveTo(cx + 13, cy - 12, cx + 15, cy + 8, cx + 12 + sway, cy + 19);
  ctx.bezierCurveTo(cx + 5, cy + 15, cx - 5, cy + 15, cx - 12 + sway, cy + 19);
  ctx.bezierCurveTo(cx - 15, cy + 8, cx - 13, cy - 12, cx, cy - 17);
  const cloak = ctx.createLinearGradient(cx, cy - 18, cx, cy + 20);
  cloak.addColorStop(0, "#2e7f86");
  cloak.addColorStop(0.6, "#1d5a66");
  cloak.addColorStop(1, "#123c4a");
  ctx.fillStyle = cloak;
  ctx.fill();
  ctx.strokeStyle = "rgba(140, 240, 225, 0.5)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Hood and face.
  ctx.beginPath();
  ctx.arc(cx, cy - 12, 10.5, 0, Math.PI * 2);
  ctx.fillStyle = "#256b74";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + face * 1.5, cy - 11, 7.2, 0, Math.PI * 2);
  ctx.fillStyle = "#f2c99a";
  ctx.fill();
  ctx.fillStyle = "#20303c";
  ctx.beginPath();
  ctx.arc(cx + face * 4.2, cy - 12, 1.5, 0, Math.PI * 2);
  ctx.arc(cx - face * 0.6, cy - 12, 1.5, 0, Math.PI * 2);
  ctx.fill();
  // Amber scarf.
  ctx.fillStyle = "#f2a33c";
  rr(ctx, cx - 8, cy - 4, 16, 5.5, 2.5);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - face * 7, cy);
  ctx.lineTo(cx - face * 14, cy + 9 + sway);
  ctx.lineTo(cx - face * 5, cy + 8);
  ctx.closePath();
  ctx.fill();
  // Belt and boots peeking under the cloak.
  ctx.fillStyle = "#0e2c38";
  ctx.fillRect(cx - 10, cy + 8, 20, 3.5);
  ctx.fillStyle = "#ffd35c";
  ctx.fillRect(cx - 2.5, cy + 8, 5, 3.5);
  // Lantern arm, swinging as the keeper walks.
  const swing = Math.sin(p.moving ? p.walkPhase : G.animT * 2.2) * 4;
  const lx = cx + face * 17;
  const ly = cy + 6 + Math.abs(swing) * 0.5;
  ctx.strokeStyle = "#1d5a66";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx + face * 8, cy + 2);
  ctx.lineTo(lx, ly - 6);
  ctx.stroke();
  glowDot(ctx, lx, ly + 4, 52, "rgba(255, 190, 90, 0.95)", 0.75);
  ctx.strokeStyle = "#8a5a1e";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(lx, ly - 4, 4.5, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = "#3a2a12";
  rr(ctx, lx - 6.5, ly - 4, 13, 16, 3);
  ctx.fill();
  const flame = ctx.createRadialGradient(lx, ly + 4, 1, lx, ly + 4, 7);
  flame.addColorStop(0, "#fff8dc");
  flame.addColorStop(0.55, "#ffcf6e");
  flame.addColorStop(1, "#f08a24");
  ctx.fillStyle = flame;
  rr(ctx, lx - 4.5, ly - 1.5, 9, 11, 2);
  ctx.fill();
  ctx.restore();
}

function drawClickPath(ctx, G) {
  if (!G.path || !G.path.length) return;
  ctx.fillStyle = "rgba(255, 211, 92, 0.75)";
  for (let i = 0; i < G.path.length; i++) {
    const node = G.path[i];
    const [sx, sy] = tileToScreen(G, node.x, node.y);
    ctx.beginPath();
    ctx.arc(sx + TILE / 2, sy + TILE / 2, i === G.path.length - 1 ? 5 : 3, 0, Math.PI * 2);
    ctx.fill();
  }
  if (G.hoverTile) {
    const [sx, sy] = tileToScreen(G, G.hoverTile.x, G.hoverTile.y);
    ctx.strokeStyle = "rgba(255, 211, 92, 0.65)";
    ctx.lineWidth = 2;
    rr(ctx, sx + 3, sy + 3, TILE - 6, TILE - 6, 6);
    ctx.stroke();
  }
}

function drawParticles(ctx, G) {
  for (const pt of G.particles) {
    const [sx, sy] = tileToScreen(G, pt.x - 0.5, pt.y - 0.5);
    ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(sx + TILE / 2, sy + TILE / 2, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Drifting dust motes inside the lantern light.
  for (let i = 0; i < 26; i++) {
    const a = hash2(i, 21, 4) * Math.PI * 2 + G.animT * 0.05;
    const r = 40 + hash2(i, 22, 4) * 300;
    const [px, py] = tileToScreen(G, G.player.x - 0.5, G.player.y - 0.5);
    const x = px + TILE / 2 + Math.cos(a) * r;
    const y = py + TILE / 2 + Math.sin(a * 1.3) * r * 0.7 + Math.sin(G.animT + i) * 6;
    ctx.fillStyle = "rgba(255, 220, 160, 0.20)";
    ctx.fillRect(x, y, 2, 2);
  }
}

function drawLighting(ctx, G) {
  const [px, py] = tileToScreen(G, G.player.x - 0.5, G.player.y - 0.5);
  const cx = px + TILE / 2;
  const cy = py + TILE / 2;
  const flicker = 1 + Math.sin(G.animT * 7.3) * 0.018 + Math.sin(G.animT * 13.7) * 0.012;
  const radius = 470 * flicker;
  const dark = ctx.createRadialGradient(cx, cy, radius * 0.28, cx, cy, radius);
  dark.addColorStop(0, "rgba(2, 5, 12, 0)");
  dark.addColorStop(0.52, "rgba(2, 5, 12, 0.10)");
  dark.addColorStop(0.78, "rgba(2, 5, 12, 0.55)");
  dark.addColorStop(1, "rgba(2, 5, 12, 0.93)");
  ctx.fillStyle = dark;
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
  // Warm lantern wash over the lit circle.
  const warm = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 0.72);
  warm.addColorStop(0, "rgba(255, 190, 100, 0.20)");
  warm.addColorStop(0.6, "rgba(255, 160, 70, 0.07)");
  warm.addColorStop(1, "rgba(255, 160, 70, 0)");
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = warm;
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
  ctx.restore();
  // Exit beacon stays findable through the dark.
  const [ex, ey] = tileToScreen(G, G.level.exit.x, G.level.exit.y);
  glowDot(ctx, ex + TILE / 2, ey + TILE / 2, 58, "rgba(63, 224, 197, 0.9)", 0.5);
  labelPill(ctx, ex + TILE / 2, ey - 8, "EXIT", "#06302a", "#7df5dd");
  if (!G.hasKey && !G.doorOpen) {
    const [kx, ky] = tileToScreen(G, G.level.key.x, G.level.key.y);
    if (Math.hypot(G.level.key.x - G.player.x, G.level.key.y - G.player.y) < 9) {
      labelPill(ctx, kx + TILE / 2, ky - 4, "KEY", "#3a2a08", "#ffd35c");
    }
  }
}

function drawFloaters(ctx, G) {
  for (const f of G.floaters) {
    const [sx, sy] = tileToScreen(G, f.x - 0.5, f.y - 0.5);
    ctx.globalAlpha = clamp(f.life, 0, 1);
    text(ctx, f.str, sx + TILE / 2, sy + TILE / 2 - (1.4 - f.life) * 34, 17, f.color, "center", 800);
  }
  ctx.globalAlpha = 1;
}

// ---------- HUD ----------

function statChip(ctx, x, label, value, color, w) {
  panel(ctx, x, 14, w, 52, "rgba(13, 20, 36, 0.92)");
  text(ctx, label, x + w / 2, 29, 10.5, DIM, "center", 800);
  text(ctx, value, x + w / 2, 50, 21, color, "center", 800);
  return x + w + 10;
}

function drawTopBar(ctx, G) {
  // Title block with a tiny lantern glyph.
  panel(ctx, 24, 14, 300, 52);
  glowDot(ctx, 52, 40, 26, "rgba(255, 190, 90, 0.95)", 0.8);
  ctx.fillStyle = "#3a2a12";
  rr(ctx, 45, 30, 14, 18, 3);
  ctx.fill();
  ctx.fillStyle = "#ffcf6e";
  rr(ctx, 48, 34, 8, 10, 2);
  ctx.fill();
  text(ctx, "EMBERFALL LANTERN", 72, 33, 19, INK, "left", 800);
  text(ctx, "Level " + (G.levelIndex + 1) + " of 5 · " + LEVELS[G.levelIndex].name, 72, 54, 12.5, DIM, "left", 600);

  let x = 338;
  x = statChip(ctx, x, "TIME", formatTime(G.time), INK, 104);
  x = statChip(ctx, x, "STEPS", String(G.steps), INK, 104);
  x = statChip(ctx, x, "EMBERS", G.embersGot + " / " + G.level.embers.length, "#ffb347", 118);
  x = statChip(ctx, x, "SCORE", String(G.score), GOLD, 118);
  // Key chip: gold once held, grey while still hidden in the dark.
  panel(ctx, x, 14, 118, 52, G.hasKey ? "rgba(58, 42, 8, 0.95)" : "rgba(13, 20, 36, 0.92)");
  text(ctx, "BRASS KEY", x + 59, 29, 10.5, G.hasKey ? "#ffd35c" : DIM, "center", 800);
  text(ctx, G.doorOpen ? "DOOR OPEN" : G.hasKey ? "IN HAND" : "NOT FOUND", x + 59, 50, 16,
    G.hasKey || G.doorOpen ? "#ffd35c" : "#5f7094", "center", 800);
  x += 128;
  panel(ctx, x, 14, 1280 - 24 - x, 52);
  text(ctx, "SEED", x + (1280 - 24 - x) / 2, 29, 10.5, DIM, "center", 800);
  text(ctx, String(G.seed), x + (1280 - 24 - x) / 2, 50, 18, TEAL, "center", 800);
}

function drawSidebar(ctx, G) {
  const x = SIDE.x;
  const w = SIDE.w;
  panel(ctx, x, VIEW.y, w, 292);
  text(ctx, "MAP OF THE HOLLOW", x + 20, VIEW.y + 26, 14, INK, "left", 800);
  const pct = Math.round((G.explored.size / (G.level.cols * G.level.rows)) * 100);
  text(ctx, pct + "% charted", x + w - 20, VIEW.y + 26, 13, TEAL, "right", 700);
  drawMinimap(ctx, G, x + 20, VIEW.y + 44, w - 40, 192);
  text(ctx, "The map fills in as your lantern passes.", x + 20, VIEW.y + 262, 12.5, DIM, "left", 600);

  // Objective.
  const oy = VIEW.y + 304;
  panel(ctx, x, oy, w, 76, "rgba(20, 30, 52, 0.95)");
  text(ctx, "OBJECTIVE", x + 20, oy + 22, 11, GOLD, "left", 800);
  const objective = G.doorOpen
    ? "Reach the glowing EXIT portal."
    : G.hasKey
      ? "Unlock the brass door, then find the EXIT."
      : "Find the brass KEY — it opens the door to the EXIT.";
  wrapText(ctx, objective, x + 20, oy + 48, w - 40, 17, 16.5, INK);

  // Legend.
  const ly = oy + 90;
  panel(ctx, x, ly, w, 118);
  const rows = [
    ["#7df5dd", "EXIT portal — finish the level"],
    ["#ffd35c", "Brass key & locked door"],
    ["#ffb347", "Ember — worth 100 points"],
    ["#a678ff", "Ghost wisp — touch costs 8 seconds"],
    ["#3fe0c5", "Swift rune — a burst of speed"],
  ];
  rows.forEach((row, i) => {
    const ry = ly + 22 + i * 21;
    ctx.fillStyle = row[0];
    ctx.beginPath();
    ctx.arc(x + 28, ry, 6, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, row[1], x + 46, ry + 0.5, 13.5, "#c7d4ee", "left", 600);
  });

  // Sprint meter + controls.
  const cy = ly + 132;
  panel(ctx, x, cy, w, VIEW.y + VIEW.h - cy);
  text(ctx, "SPRINT", x + 20, cy + 20, 11, DIM, "left", 800);
  rr(ctx, x + 86, cy + 13, w - 106, 13, 6);
  ctx.fillStyle = "rgba(255,255,255,0.10)";
  ctx.fill();
  rr(ctx, x + 86, cy + 13, (w - 106) * clamp(G.stamina, 0, 1), 13, 6);
  ctx.fillStyle = G.boostT > 0 ? TEAL : GOLD;
  ctx.fill();
  text(ctx, "WASD / arrows move · click to pathfind", x + 20, cy + 46, 13, DIM, "left", 600);
  text(ctx, "SPACE sprint · P pause · R restart · M " + (G.muted ? "unmute" : "mute"),
    x + 20, cy + 66, 13, DIM, "left", 600);
}

function wrapText(ctx, str, x, y, maxW, lineH, size, color) {
  ctx.font = "700 " + size + "px 'Segoe UI', Arial, sans-serif";
  const words = str.split(" ");
  let line = "";
  let yy = y;
  for (const word of words) {
    const trial = line ? line + " " + word : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, yy, size, color, "left", 700);
      line = word;
      yy += lineH;
    } else line = trial;
  }
  if (line) text(ctx, line, x, yy, size, color, "left", 700);
}

function drawMinimap(ctx, G, x, y, w, h) {
  const L = G.level;
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = "#060b16";
  ctx.fill();
  ctx.save();
  rr(ctx, x, y, w, h, 10);
  ctx.clip();
  const cw = w / L.cols;
  const ch = h / L.rows;
  const cell = Math.min(cw, ch);
  const ox = x + (w - cell * L.cols) / 2;
  const oy = y + (h - cell * L.rows) / 2;
  for (let ty = 0; ty < L.rows; ty++) {
    for (let tx = 0; tx < L.cols; tx++) {
      if (!G.explored.has(keyOf(tx, ty))) continue;
      ctx.fillStyle = L.grid[ty][tx] === 1 ? "#41557c" : "#b9cbe8";
      ctx.fillRect(ox + tx * cell + 0.5, oy + ty * cell + 0.5, cell - 1, cell - 1);
    }
  }
  const dot = (tx, ty, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (tx + 0.5) * cell, oy + (ty + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const ember of L.embers) {
    if (!ember.got && G.explored.has(keyOf(ember.x, ember.y))) dot(ember.x, ember.y, "#ffb347", 2.6);
  }
  if (L.door && !G.doorOpen && G.explored.has(keyOf(L.door.x, L.door.y))) dot(L.door.x, L.door.y, "#ffd35c", 3.6);
  if (!G.hasKey && !G.doorOpen && G.explored.has(keyOf(L.key.x, L.key.y))) dot(L.key.x, L.key.y, "#ffd35c", 3.6);
  if (G.explored.has(keyOf(L.exit.x, L.exit.y))) {
    dot(L.exit.x, L.exit.y, TEAL, 5);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(ox + (L.exit.x + 0.5) * cell, oy + (L.exit.y + 0.5) * cell, 7.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const wisp of L.wisps) {
    if (G.explored.has(keyOf(Math.floor(wisp.x), Math.floor(wisp.y)))) {
      dot(Math.floor(wisp.x), Math.floor(wisp.y), "#a678ff", 3.4);
    }
  }
  // Player: pulsing gold dot with a white core.
  const pulse = 5 + Math.sin(G.animT * 5) * 1.2;
  dot(Math.floor(G.player.x), Math.floor(G.player.y), GOLD, pulse);
  dot(Math.floor(G.player.x), Math.floor(G.player.y), "#ffffff", 2.4);
  ctx.restore();
  rr(ctx, x, y, w, h, 10);
  ctx.strokeStyle = "rgba(120, 150, 205, 0.35)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

// ---------- screens ----------

function dimView(ctx) {
  ctx.fillStyle = "rgba(4, 7, 14, 0.62)";
  ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
}

function drawStartScreen(ctx, G) {
  dimView(ctx);
  const cx = VIEW.x + VIEW.w / 2;
  const py = VIEW.y + 56;
  panel(ctx, cx - 330, py, 660, 496, "rgba(9, 15, 29, 0.96)");
  glowDot(ctx, cx, py + 86, 90, "rgba(255, 190, 90, 0.9)", 0.55);
  ctx.fillStyle = "#3a2a12";
  rr(ctx, cx - 13, py + 52, 26, 36, 5);
  ctx.fill();
  ctx.fillStyle = "#ffcf6e";
  rr(ctx, cx - 8, py + 60, 16, 20, 3);
  ctx.fill();
  text(ctx, "EMBERFALL", cx, py + 126, 54, INK, "center", 800);
  text(ctx, "L A N T E R N", cx, py + 166, 30, GOLD, "center", 800);
  text(ctx, "Five dark mazes. One small lantern. Every ember counts.",
    cx, py + 202, 16.5, DIM, "center", 600);
  const lines = [
    "Find the brass key, unlock the door, reach the EXIT portal.",
    "Embers are worth 100 — ghost wisps steal 8 seconds a touch.",
    "Your map charts itself as the lantern passes. Watch it fill.",
  ];
  lines.forEach((line, i) => text(ctx, line, cx, py + 240 + i * 27, 16, "#c7d4ee", "center", 600));
  const controls = [
    ["WASD / ARROWS", "move"],
    ["CLICK", "pathfind there"],
    ["SPACE", "sprint"],
    ["P · R · M", "pause · restart · mute"],
  ];
  controls.forEach((row, i) => {
    const bx = cx - 270 + (i % 2) * 290;
    const by = py + 336 + Math.floor(i / 2) * 46;
    rr(ctx, bx, by, 250, 36, 9);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fill();
    ctx.strokeStyle = "rgba(120,150,205,0.3)";
    ctx.stroke();
    text(ctx, row[0], bx + 16, by + 18.5, 14, GOLD, "left", 800);
    text(ctx, row[1], bx + 234, by + 18.5, 14, DIM, "right", 600);
  });
  const pulse = 0.75 + Math.sin(G.animT * 4) * 0.25;
  ctx.globalAlpha = pulse;
  text(ctx, "CLICK OR PRESS ENTER TO BEGIN", cx, py + 456, 19, TEAL, "center", 800);
  ctx.globalAlpha = 1;
}

function drawPauseScreen(ctx, G) {
  dimView(ctx);
  const cx = VIEW.x + VIEW.w / 2;
  const cy = VIEW.y + VIEW.h / 2;
  panel(ctx, cx - 230, cy - 130, 460, 260, "rgba(9, 15, 29, 0.96)");
  text(ctx, "PAUSED", cx, cy - 76, 42, INK, "center", 800);
  text(ctx, LEVELS[G.levelIndex].name + " · " + formatTime(G.time) + " · " + G.steps + " steps",
    cx, cy - 30, 16, DIM, "center", 600);
  text(ctx, "P or click — resume", cx, cy + 14, 17, "#c7d4ee", "center", 700);
  text(ctx, "R — restart this level", cx, cy + 46, 17, "#c7d4ee", "center", 700);
  text(ctx, "M — " + (G.muted ? "unmute" : "mute") + " the sound", cx, cy + 78, 17, "#c7d4ee", "center", 700);
}

function drawClearScreen(ctx, G, victory) {
  dimView(ctx);
  const cx = VIEW.x + VIEW.w / 2;
  const py = VIEW.y + 62;
  panel(ctx, cx - 320, py, 640, 484, "rgba(9, 15, 29, 0.96)");
  glowDot(ctx, cx, py + 64, 80, "rgba(63, 224, 197, 0.9)", 0.5);
  text(ctx, victory ? "THE HOLLOW IS LIT" : "LEVEL CLEAR", cx, py + 58, 40, INK, "center", 800);
  text(ctx, victory
    ? "All five mazes charted. The lantern can rest."
    : LEVELS[G.levelIndex].name + " is behind you.",
    cx, py + 98, 16.5, DIM, "center", 600);
  const last = G.results[G.results.length - 1] || { time: G.time, steps: G.steps, embers: G.embersGot };
  const rows = victory
    ? [
        ["Total time", formatTime(G.totalTime)],
        ["Total steps", String(G.totalSteps)],
        ["Embers gathered", G.totalEmbers + " / " + LEVELS.reduce((a, l) => a + l.embers, 0)],
        ["Final score", String(G.score)],
      ]
    : [
        ["Time", formatTime(last.time)],
        ["Steps", String(last.steps)],
        ["Embers", last.embers + " / " + G.level.embers.length],
        ["Score so far", String(G.score)],
      ];
  rows.forEach((row, i) => {
    const ry = py + 150 + i * 52;
    rr(ctx, cx - 240, ry - 21, 480, 42, 10);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fill();
    text(ctx, row[0], cx - 216, ry + 0.5, 16.5, DIM, "left", 700);
    text(ctx, row[1], cx + 216, ry + 0.5, 20, i === rows.length - 1 ? GOLD : INK, "right", 800);
  });
  // Level pips.
  for (let i = 0; i < 5; i++) {
    const px = cx - 88 + i * 44;
    ctx.beginPath();
    ctx.arc(px, py + 386, 13, 0, Math.PI * 2);
    ctx.fillStyle = i <= G.levelIndex ? TEAL : "rgba(255,255,255,0.14)";
    ctx.fill();
    text(ctx, String(i + 1), px, py + 387, 14, i <= G.levelIndex ? "#06302a" : DIM, "center", 800);
  }
  const pulse = 0.75 + Math.sin(G.animT * 4) * 0.25;
  ctx.globalAlpha = pulse;
  text(ctx, victory ? "CLICK OR PRESS ENTER TO PLAY AGAIN" : "CLICK OR PRESS ENTER — NEXT LEVEL",
    cx, py + 438, 18, TEAL, "center", 800);
  ctx.globalAlpha = 1;
}
