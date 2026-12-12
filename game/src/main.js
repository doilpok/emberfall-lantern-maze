// Emberfall Lantern — game state, input and the main loop.
//
// You are the keeper of a small lantern in five seeded stone mazes.
// Find the brass key, unlock the door, gather embers, dodge the ghost
// wisps and step through the EXIT portal. The minimap charts itself
// wherever your light has been; every run is timed and counted.

import { LEVELS, generateLevel, findPath, bfsField, keyOf } from "./maze.js";
import { clamp, formatTime, mulberry32 } from "./rng.js";
import { draw, TILE, VIEW } from "./render.js";
import { ensureAudio, toggleMute, isMuted, sfx } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const params = new URLSearchParams(location.search);
const SHOT = params.get("shot");
const AUTOTEST = params.get("autotest") === "1";

const G = {
  state: "start",
  seed: 20261212,
  levelIndex: 0,
  level: null,
  player: { x: 1.5, y: 1.5, dirX: 1, dirY: 0, moving: false, walkPhase: 0 },
  camX: 0,
  camY: 0,
  explored: new Set(),
  time: 0,
  totalTime: 0,
  steps: 0,
  totalSteps: 0,
  embersGot: 0,
  totalEmbers: 0,
  score: 0,
  hasKey: false,
  doorOpen: false,
  stamina: 1,
  boostT: 0,
  invulnT: 0,
  flashT: 0,
  message: "",
  messageT: 0,
  path: [],
  hoverTile: null,
  particles: [],
  floaters: [],
  results: [],
  muted: false,
  animT: 0,
  lastTile: "",
  stepSoundT: 0,
};

const keys = new Set();
const errors = [];
window.addEventListener("error", (e) => errors.push(String(e.message || e.type)));

function say(str) {
  G.message = str;
  G.messageT = 2.6;
}

function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = (0.4 + Math.random() * 0.8) * (speed || 1.6);
    G.particles.push({
      x, y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.7,
      life: 0.55 + Math.random() * 0.5, maxLife: 1.05,
      size: 1.8 + Math.random() * 2.6, color,
    });
  }
}

function floater(x, y, str, color) {
  G.floaters.push({ x, y, str, color, life: 1.4 });
}

function loadLevel(index, keepScore) {
  G.levelIndex = index;
  G.level = generateLevel(index, G.seed);
  G.player.x = G.level.start.x + 0.5;
  G.player.y = G.level.start.y + 0.5;
  G.player.dirX = 1;
  G.player.moving = false;
  G.explored = new Set();
  G.time = 0;
  G.steps = 0;
  G.embersGot = 0;
  G.hasKey = false;
  G.doorOpen = !G.level.door;
  G.stamina = 1;
  G.boostT = 0;
  G.invulnT = 0;
  G.path = [];
  G.particles = [];
  G.floaters = [];
  G.lastTile = keyOf(G.level.start.x, G.level.start.y);
  if (!keepScore) {
    G.score = 0;
    G.totalTime = 0;
    G.totalSteps = 0;
    G.totalEmbers = 0;
    G.results = [];
  }
  revealAround(G.player.x, G.player.y, 4.2);
  updateCamera(1);
}

function revealAround(px, py, radius) {
  const L = G.level;
  const r = Math.ceil(radius);
  const cx = Math.floor(px);
  const cy = Math.floor(py);
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= L.cols || y >= L.rows) continue;
      if (Math.hypot(x + 0.5 - px, y + 0.5 - py) <= radius) G.explored.add(keyOf(x, y));
    }
  }
}

function updateCamera(snap) {
  const L = G.level;
  const worldW = L.cols * TILE;
  const worldH = L.rows * TILE;
  const targetX = clamp(G.player.x * TILE - VIEW.w / 2, Math.min(0, (worldW - VIEW.w) / 2), Math.max(0, worldW - VIEW.w));
  const targetY = clamp(G.player.y * TILE - VIEW.h / 2, Math.min(0, (worldH - VIEW.h) / 2), Math.max(0, worldH - VIEW.h));
  if (snap) {
    G.camX = targetX;
    G.camY = targetY;
  } else {
    G.camX += (targetX - G.camX) * 0.12;
    G.camY += (targetY - G.camY) * 0.12;
  }
}

function isSolid(tx, ty) {
  const L = G.level;
  if (tx < 0 || ty < 0 || tx >= L.cols || ty >= L.rows) return true;
  if (L.grid[ty][tx] === 1) return true;
  if (L.door && !G.doorOpen && tx === L.door.x && ty === L.door.y) return true;
  return false;
}

// Circle-versus-tile collision, resolved per axis so the keeper slides
// along walls instead of sticking to them.
function movePlayer(dx, dy) {
  const p = G.player;
  const r = 0.30;
  const tryAxis = (nx, ny) => {
    const corners = [
      [nx - r, ny - r], [nx + r, ny - r], [nx - r, ny + r], [nx + r, ny + r],
    ];
    for (const [cx, cy] of corners) {
      if (isSolid(Math.floor(cx), Math.floor(cy))) return false;
    }
    p.x = nx;
    p.y = ny;
    return true;
  };
  if (dx !== 0) tryAxis(p.x + dx, p.y);
  if (dy !== 0) tryAxis(p.x, p.y + dy);
}

function blockedSet() {
  if (G.level.door && !G.doorOpen) return new Set([keyOf(G.level.door.x, G.level.door.y)]);
  return null;
}

function pathTo(tx, ty) {
  const L = G.level;
  if (tx < 0 || ty < 0 || tx >= L.cols || ty >= L.rows) return null;
  if (L.grid[ty][tx] === 1) return null;
  const from = { x: Math.floor(G.player.x), y: Math.floor(G.player.y) };
  return findPath(L.grid, L.cols, L.rows, from, { x: tx, y: ty }, blockedSet());
}

function startRun() {
  ensureAudio();
  sfx.click();
  loadLevel(0, false);
  G.state = "playing";
  say("Find the brass key — follow your lantern.");
}

function advance() {
  ensureAudio();
  sfx.click();
  if (G.state === "victory") {
    loadLevel(0, false);
    G.state = "playing";
    say("A new run through the Hollow.");
  } else if (G.levelIndex + 1 < LEVELS.length) {
    loadLevel(G.levelIndex + 1, true);
    G.state = "playing";
    say(LEVELS[G.levelIndex].name + " — the dark deepens.");
  }
}

function finishLevel() {
  const timeBonus = Math.max(0, 600 - Math.floor(G.time) * 2);
  G.score += 500 + timeBonus;
  G.totalTime += G.time;
  G.totalSteps += G.steps;
  G.totalEmbers += G.embersGot;
  G.results.push({ time: G.time, steps: G.steps, embers: G.embersGot });
  burst(G.level.exit.x + 0.5, G.level.exit.y + 0.5, "#7df5dd", 42, 2.6);
  sfx.portal();
  sfx.clear();
  G.state = G.levelIndex + 1 >= LEVELS.length ? "victory" : "clear";
}

function updateWisps(dt) {
  const L = G.level;
  const rng = Math.random;
  for (const wisp of L.wisps) {
    wisp.wait -= dt;
    if (!wisp.path.length && wisp.wait <= 0) {
      // Drift toward the keeper when close, wander otherwise.
      const distToPlayer = Math.hypot(wisp.x - G.player.x, wisp.y - G.player.y);
      let target = null;
      if (distToPlayer < 6.5 && rng() < 0.75) {
        target = { x: Math.floor(G.player.x), y: Math.floor(G.player.y) };
      } else {
        const field = bfsField(L.grid, L.cols, L.rows, Math.floor(wisp.x), Math.floor(wisp.y), blockedSet());
        const spots = [];
        for (let y = 1; y < L.rows - 1; y++) {
          for (let x = 1; x < L.cols - 1; x++) {
            if (field[y][x] >= 4 && field[y][x] <= 9) spots.push({ x, y });
          }
        }
        if (spots.length) target = spots[Math.floor(rng() * spots.length)];
      }
      if (target) {
        const path = findPath(L.grid, L.cols, L.rows,
          { x: Math.floor(wisp.x), y: Math.floor(wisp.y) }, target, blockedSet());
        if (path && path.length > 1) wisp.path = path.slice(1);
      }
      wisp.wait = 0.4 + rng() * 0.8;
    }
    if (wisp.path.length) {
      const node = wisp.path[0];
      const tx = node.x + 0.5;
      const ty = node.y + 0.5;
      const dx = tx - wisp.x;
      const dy = ty - wisp.y;
      const d = Math.hypot(dx, dy);
      const speed = 1.55 + G.levelIndex * 0.16;
      if (d < 0.06) wisp.path.shift();
      else {
        wisp.x += (dx / d) * speed * dt;
        wisp.y += (dy / d) * speed * dt;
      }
    }
    // A touch steals time and sends the keeper back to the start mark.
    if (G.invulnT <= 0 && Math.hypot(wisp.x - G.player.x, wisp.y - G.player.y) < 0.52) {
      G.time += 8;
      G.flashT = 1;
      G.invulnT = 2.2;
      burst(G.player.x, G.player.y, "#a678ff", 26, 2.2);
      floater(G.player.x, G.player.y, "+8s — the wisp got you!", "#c9a8ff");
      sfx.hurt();
      G.player.x = L.start.x + 0.5;
      G.player.y = L.start.y + 0.5;
      G.path = [];
      say("A ghost wisp stole 8 seconds. Back to the start mark.");
      updateCamera(1);
    }
  }
}

function update(dt) {
  G.animT += dt;
  if (G.messageT > 0) G.messageT -= dt;
  if (G.flashT > 0) G.flashT = Math.max(0, G.flashT - dt * 2.2);
  for (const pt of G.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 2.4 * dt;
    pt.life -= dt;
  }
  G.particles = G.particles.filter((pt) => pt.life > 0);
  for (const f of G.floaters) f.life -= dt;
  G.floaters = G.floaters.filter((f) => f.life > 0);
  if (G.state !== "playing") return;

  G.time += dt;
  if (G.invulnT > 0) G.invulnT -= dt;
  if (G.boostT > 0) G.boostT -= dt;

  // --- movement: keys first, click-path when no key is held ---
  let mx = 0;
  let my = 0;
  if (keys.has("a") || keys.has("arrowleft")) mx -= 1;
  if (keys.has("d") || keys.has("arrowright")) mx += 1;
  if (keys.has("w") || keys.has("arrowup")) my -= 1;
  if (keys.has("s") || keys.has("arrowdown")) my += 1;
  const sprinting = keys.has(" ") && G.stamina > 0.02 && (mx !== 0 || my !== 0 || G.path.length > 0);
  if (sprinting) G.stamina = Math.max(0, G.stamina - dt * 0.42);
  else G.stamina = Math.min(1, G.stamina + dt * 0.22);
  let speed = 4.35;
  if (sprinting) speed *= 1.62;
  if (G.boostT > 0) speed *= 1.45;

  const p = G.player;
  const beforeX = p.x;
  const beforeY = p.y;
  if (mx !== 0 || my !== 0) {
    G.path = [];
    const len = Math.hypot(mx, my);
    movePlayer((mx / len) * speed * dt, (my / len) * speed * dt);
    p.dirX = mx !== 0 ? mx : p.dirX;
    p.dirY = my;
  } else if (G.path.length) {
    const node = G.path[0];
    const tx = node.x + 0.5;
    const ty = node.y + 0.5;
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.07) G.path.shift();
    else {
      movePlayer((dx / d) * speed * dt, (dy / d) * speed * dt);
      if (Math.abs(dx) > 0.05) p.dirX = Math.sign(dx);
      p.dirY = Math.sign(dy);
    }
  }
  const moved = Math.hypot(p.x - beforeX, p.y - beforeY);
  p.moving = moved > 0.001;
  if (p.moving) {
    p.walkPhase += dt * (sprinting ? 15 : 10.5);
    G.stepSoundT -= dt;
    if (G.stepSoundT <= 0) {
      sfx.step();
      G.stepSoundT = sprinting ? 0.24 : 0.34;
    }
  }

  const tileKey = keyOf(Math.floor(p.x), Math.floor(p.y));
  if (tileKey !== G.lastTile) {
    G.lastTile = tileKey;
    G.steps++;
  }
  revealAround(p.x, p.y, 4.2);
  updateCamera(0);
  updateWisps(dt);
  checkPickups();
}

function checkPickups() {
  const L = G.level;
  const p = G.player;
  const near = (tx, ty, r) => Math.hypot(tx + 0.5 - p.x, ty + 0.5 - p.y) < r;

  for (const ember of L.embers) {
    if (!ember.got && near(ember.x, ember.y, 0.55)) {
      ember.got = true;
      G.embersGot++;
      G.score += 100;
      burst(ember.x + 0.5, ember.y + 0.5, "#ffb347", 16, 1.7);
      floater(ember.x + 0.5, ember.y + 0.5, "+100", "#ffb347");
      sfx.ember();
    }
  }
  for (const rune of L.runes) {
    if (!rune.used && near(rune.x, rune.y, 0.55)) {
      rune.used = true;
      G.boostT = 3.2;
      G.stamina = 1;
      burst(rune.x + 0.5, rune.y + 0.5, "#3fe0c5", 20, 2);
      floater(rune.x + 0.5, rune.y + 0.5, "SWIFT!", "#3fe0c5");
      sfx.rune();
    }
  }
  if (!G.hasKey && !G.doorOpen && near(L.key.x, L.key.y, 0.6)) {
    G.hasKey = true;
    G.score += 150;
    burst(L.key.x + 0.5, L.key.y + 0.5, "#ffd35c", 24, 2);
    floater(L.key.x + 0.5, L.key.y + 0.5, "BRASS KEY +150", "#ffd35c");
    say("Key in hand — now the brass door, then the EXIT.");
    sfx.key();
  }
  if (L.door && !G.doorOpen) {
    const d = Math.hypot(L.door.x + 0.5 - p.x, L.door.y + 0.5 - p.y);
    if (d < 1.05) {
      if (G.hasKey) {
        G.doorOpen = true;
        G.hasKey = false;
        G.score += 200;
        burst(L.door.x + 0.5, L.door.y + 0.5, "#ffd35c", 30, 2.2);
        floater(L.door.x + 0.5, L.door.y + 0.5, "DOOR OPEN +200", "#ffd35c");
        say("The door swings wide. The EXIT portal awaits.");
        sfx.door();
      } else if (!G.lockedHintT || G.animT - G.lockedHintT > 3) {
        G.lockedHintT = G.animT;
        say("Locked. The brass key is hidden somewhere behind you.");
        sfx.locked();
      }
    }
  }
  if (near(L.exit.x, L.exit.y, 0.55)) finishLevel();
}

// ---------- input ----------

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  ensureAudio();
  if (k === "m") {
    G.muted = toggleMute();
    return;
  }
  if (k === "enter") {
    if (G.state === "start") startRun();
    else if (G.state === "clear" || G.state === "victory") advance();
    return;
  }
  if (k === "p" || k === "escape") {
    if (G.state === "playing") G.state = "paused";
    else if (G.state === "paused") G.state = "playing";
    return;
  }
  if (k === "r" && (G.state === "playing" || G.state === "paused")) {
    const scoreBefore = G.score;
    loadLevel(G.levelIndex, true);
    G.score = scoreBefore;
    G.state = "playing";
    say("Level restarted — fresh lantern oil.");
    return;
  }
  keys.add(k);
});

window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener("blur", () => keys.clear());

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return [
    (e.clientX - rect.left) * (1280 / rect.width),
    (e.clientY - rect.top) * (720 / rect.height),
  ];
}

canvas.addEventListener("mousemove", (e) => {
  const [mx, my] = canvasPoint(e);
  if (mx >= VIEW.x && mx < VIEW.x + VIEW.w && my >= VIEW.y && my < VIEW.y + VIEW.h) {
    G.hoverTile = {
      x: Math.floor((mx - VIEW.x + G.camX) / TILE),
      y: Math.floor((my - VIEW.y + G.camY) / TILE),
    };
  } else G.hoverTile = null;
});

canvas.addEventListener("click", (e) => {
  ensureAudio();
  if (G.state === "start") { startRun(); return; }
  if (G.state === "clear" || G.state === "victory") { advance(); return; }
  if (G.state === "paused") { G.state = "playing"; return; }
  const [mx, my] = canvasPoint(e);
  if (mx < VIEW.x || mx >= VIEW.x + VIEW.w || my < VIEW.y || my >= VIEW.y + VIEW.h) return;
  const tx = Math.floor((mx - VIEW.x + G.camX) / TILE);
  const ty = Math.floor((my - VIEW.y + G.camY) / TILE);
  const path = pathTo(tx, ty);
  if (path && path.length > 1) {
    G.path = path.slice(1);
    sfx.click();
  } else if (G.level.door && !G.doorOpen && tx === G.level.door.x && ty === G.level.door.y) {
    say(G.hasKey ? "Walk up to the door to unlock it." : "Locked — find the brass key first.");
    sfx.locked();
  }
});

// ---------- screenshot staging & self-test ----------
// ?shot=cover|start|exit|clear stages a real mid-run moment (explored
// map, non-zero clock and steps) and freezes it for the camera.
// ?autotest=1 plays level 1 by click-path alone: key, door, exit.

function stageExploration(fraction, routeOverride) {
  const L = G.level;
  const route = routeOverride || L.solution;
  const upto = Math.max(2, Math.floor(route.length * fraction));
  for (let i = 0; i < upto; i++) revealAround(route[i].x + 0.5, route[i].y + 0.5, 3.8);
  const at = route[Math.min(upto, route.length - 1)];
  G.player.x = at.x + 0.5;
  G.player.y = at.y + 0.5;
  G.player.moving = true;
  G.player.walkPhase = 2.1;
  const next = route[Math.min(upto + 1, route.length - 1)];
  G.player.dirX = next.x >= at.x ? 1 : -1;
  G.steps = upto + 14;
  G.time = 47 + upto * 1.35;
  // Claim the embers the route passes, like a real run would.
  let claimed = 0;
  for (const ember of L.embers) {
    if (G.explored.has(keyOf(ember.x, ember.y)) && claimed < 5) {
      ember.got = true;
      claimed++;
    }
  }
  G.embersGot = claimed;
  G.score = claimed * 100 + (G.hasKey ? 150 : 0);
  revealAround(G.player.x, G.player.y, 3.8);
  updateCamera(1);
}

function setupShot(name) {
  G.animT = 3.7;
  if (name === "start") {
    loadLevel(0, false);
    G.state = "start";
    stageExploration(0.30);
    G.state = "start";
    G.time = 0;
    G.steps = 0;
    G.embersGot = 0;
    G.score = 0;
    for (const ember of G.level.embers) ember.got = false;
  } else if (name === "key") {
    // Level 1, moments before the brass key: the objective made visible.
    loadLevel(0, false);
    G.state = "playing";
    const toKey = findPath(G.level.grid, G.level.cols, G.level.rows,
      G.level.start, G.level.key, blockedSet()) || G.level.solution;
    stageExploration(0.82, toKey);
    G.message = "The key glints gold — reach it before the wisp reaches you.";
    G.messageT = 2.6;
  } else if (name === "exit") {
    loadLevel(1, false);
    G.state = "playing";
    G.hasKey = true;
    stageExploration(0.86);
    G.doorOpen = true;
    G.hasKey = false;
    G.score += 350;
    G.message = "";
    G.messageT = 0;
  } else if (name === "clear") {
    loadLevel(2, false);
    G.state = "playing";
    stageExploration(0.97);
    G.doorOpen = true;
    G.time = 118;
    G.steps = 164;
    G.embersGot = 11;
    G.score = 2350;
    G.totalTime = 296;
    G.totalSteps = 402;
    G.totalEmbers = 26;
    G.results = [{ time: 118, steps: 164, embers: 11 }];
    G.state = "clear";
  } else {
    // cover: mid-exploration on level 2, key in hand, map half charted.
    loadLevel(1, false);
    G.state = "playing";
    G.hasKey = true;
    stageExploration(0.58);
    G.message = "Key in hand — now the brass door, then the EXIT.";
    G.messageT = 2.6;
  }
}

function runAutotest() {
  loadLevel(0, false);
  G.state = "playing";
  keys.add(" "); // the test keeper sprints, as a player would
  const L = G.level;
  let ticks = 0;
  // A wisp may send the keeper back to the start mid-leg; like a real
  // player, the test simply sets out again for whatever is next.
  for (let attempt = 0; attempt < 24 && G.state === "playing"; attempt++) {
    const leg = !G.hasKey && !G.doorOpen
      ? { x: L.key.x, y: L.key.y }
      : L.door && !G.doorOpen
        ? { x: L.door.x, y: L.door.y }
        : { x: L.exit.x, y: L.exit.y };
    // Walk beside the door first (it is solid until unlocked).
    let target = leg;
    if (L.door && leg.x === L.door.x && leg.y === L.door.y) {
      const around = [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .map(([dx, dy]) => ({ x: leg.x + dx, y: leg.y + dy }))
        .filter((t) => L.grid[t.y][t.x] === 0);
      target = around[0];
    }
    const path = pathTo(target.x, target.y);
    if (!path) {
      reportTest(false, "no path to " + target.x + "," + target.y, ticks);
      return;
    }
    G.path = path.slice(1);
    let guard = 0;
    while (G.path.length && guard++ < 20000 && G.state === "playing") {
      update(1 / 60);
      ticks++;
    }
    // Door unlocks by proximity; nudge the check once more.
    checkPickups();
    if (G.state !== "playing") break;
  }
  const resources = performance.getEntriesByType("resource").map((r) => r.name);
  const ok = G.state === "clear" || G.state === "victory";
  reportTest(ok, "state=" + G.state + " steps=" + G.steps + " time=" + formatTime(G.time) +
    " embers=" + G.embersGot + " score=" + G.score +
    " hasKey=" + G.hasKey + " doorOpen=" + G.doorOpen +
    " player=" + G.player.x.toFixed(2) + "," + G.player.y.toFixed(2) +
    " key=" + L.key.x + "," + L.key.y +
    " door=" + (L.door ? L.door.x + "," + L.door.y : "none") +
    " exit=" + L.exit.x + "," + L.exit.y +
    " resources=" + resources.join("|"), ticks);
}

function reportTest(ok, detail, ticks) {
  const el = document.getElementById("test-result");
  el.textContent = "AUTOTEST " + (ok ? "PASS" : "FAIL") + " ticks=" + ticks +
    " errors=" + errors.length + " " + detail;
  document.title = el.textContent;
  console.log(el.textContent);
}

// ---------- boot & loop ----------

loadLevel(0, false);
if (SHOT) setupShot(SHOT);
draw(ctx, G);
if (AUTOTEST) runAutotest();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!SHOT) update(dt);
  draw(ctx, G);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__emberfall = { G, loadLevel, pathTo, LEVELS };
