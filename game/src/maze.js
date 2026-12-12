// Maze carving and route-finding for Emberfall Lantern.
//
// A level is a tile grid: 1 = stone wall, 0 = open floor. The maze is
// carved with a recursive backtracker on the odd lattice, then a few
// walls are knocked through ("braided") so the route has loops and a
// wrong turn can be recovered from. The exit is the floor tile farthest
// from the start; a brass door sits on the solution route and the key
// hides in a branch the player can reach before that door.

import { mulberry32, shuffle, randInt } from "./rng.js";

export const LEVELS = [
  { name: "The Sunken Court", cols: 17, rows: 13, embers: 8, wisps: 1, braid: 5 },
  { name: "Mossbound Halls", cols: 21, rows: 15, embers: 11, wisps: 2, braid: 7 },
  { name: "The Drowned Stair", cols: 25, rows: 17, embers: 14, wisps: 2, braid: 9 },
  { name: "Vault of Cold Ash", cols: 29, rows: 19, embers: 17, wisps: 3, braid: 11 },
  { name: "Heart of the Hollow", cols: 33, rows: 21, embers: 20, wisps: 4, braid: 13 },
];

export function keyOf(x, y) {
  return x + "," + y;
}

export function generateLevel(levelIndex, seed) {
  const spec = LEVELS[levelIndex];
  const rng = mulberry32(seed * 7919 + levelIndex * 104729 + 17);
  const cols = spec.cols;
  const rows = spec.rows;
  const grid = [];
  for (let y = 0; y < rows; y++) grid.push(new Array(cols).fill(1));

  // Recursive backtracker over odd-coordinate cells.
  const stack = [[1, 1]];
  grid[1][1] = 0;
  const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = [];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[ny][nx] === 1) {
        options.push([nx, ny]);
      }
    }
    if (!options.length) {
      stack.pop();
      continue;
    }
    const [nx, ny] = options[Math.floor(rng() * options.length)];
    grid[(cy + ny) / 2][(cx + nx) / 2] = 0;
    grid[ny][nx] = 0;
    stack.push([nx, ny]);
  }

  // Braid: open a few extra walls so there are loops to outwit wisps in.
  let braided = 0;
  let guard = 0;
  while (braided < spec.braid && guard++ < 400) {
    const x = randInt(rng, 1, cols - 2);
    const y = randInt(rng, 1, rows - 2);
    if (grid[y][x] !== 1) continue;
    const horiz = grid[y][x - 1] === 0 && grid[y][x + 1] === 0;
    const vert = grid[y - 1][x] === 0 && grid[y + 1][x] === 0;
    if (horiz !== vert) {
      grid[y][x] = 0;
      braided++;
    }
  }

  const start = { x: 1, y: 1 };
  const fromStart = bfsField(grid, cols, rows, start.x, start.y, null);

  // Exit: the reachable floor tile farthest from the start.
  let exit = { x: cols - 2, y: rows - 2 };
  let best = -1;
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      const d = fromStart[y][x];
      if (grid[y][x] === 0 && d > best) {
        best = d;
        exit = { x, y };
      }
    }
  }

  const solution = findPath(grid, cols, rows, start, exit, null) || [];

  // Brass door: a tile about three fifths along the solution route.
  let door = null;
  if (solution.length > 14) {
    const at = solution[Math.floor(solution.length * 0.62)];
    if (!(at.x === start.x && at.y === start.y) && !(at.x === exit.x && at.y === exit.y)) {
      door = { x: at.x, y: at.y };
    }
  }

  // Key: far from the start, but reachable without crossing the door,
  // and preferably tucked into a dead end so finding it feels earned.
  const blocked = door ? new Set([keyOf(door.x, door.y)]) : null;
  const reach = bfsField(grid, cols, rows, start.x, start.y, blocked);
  let key = null;
  let keyScore = -1;
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] !== 0 || reach[y][x] < 6) continue;
      if ((x === exit.x && y === exit.y) || (door && x === door.x && y === door.y)) continue;
      let open = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (grid[y + dy][x + dx] === 0) open++;
      }
      const score = reach[y][x] + (open === 1 ? 14 : 0) + rng() * 4;
      if (score > keyScore) {
        keyScore = score;
        key = { x, y };
      }
    }
  }
  if (!key) key = { x: 1, y: rows - 2 };

  // Embers: scattered on floor tiles away from the start, dead ends first.
  const taken = new Set([
    keyOf(start.x, start.y), keyOf(exit.x, exit.y), keyOf(key.x, key.y),
  ]);
  if (door) taken.add(keyOf(door.x, door.y));
  const emberSpots = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] !== 0 || taken.has(keyOf(x, y))) continue;
      if (fromStart[y][x] < 4) continue;
      let open = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (grid[y + dy][x + dx] === 0) open++;
      }
      emberSpots.push({ x, y, dead: open === 1 });
    }
  }
  shuffle(rng, emberSpots);
  emberSpots.sort((a, b) => (b.dead ? 1 : 0) - (a.dead ? 1 : 0));
  const embers = emberSpots.slice(0, spec.embers).map((s) => ({ x: s.x, y: s.y, got: false }));
  for (const e of embers) taken.add(keyOf(e.x, e.y));

  // Swift runes: two teal tiles that grant a burst of speed.
  const runes = [];
  for (const s of emberSpots.slice(spec.embers)) {
    if (runes.length >= 2) break;
    if (!taken.has(keyOf(s.x, s.y))) {
      runes.push({ x: s.x, y: s.y, used: false });
      taken.add(keyOf(s.x, s.y));
    }
  }

  // Wisp spawn points: far from the start so the opening is calm.
  const wispSpots = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[y][x] === 0 && fromStart[y][x] > best * 0.45) wispSpots.push({ x, y });
    }
  }
  shuffle(rng, wispSpots);
  const wisps = wispSpots.slice(0, spec.wisps).map((s) => ({
    x: s.x + 0.5, y: s.y + 0.5, tx: s.x, ty: s.y, path: [], wait: rng() * 1.5, phase: rng() * 6.28,
  }));

  return {
    spec, cols, rows, grid, start, exit, door, key, embers, runes, wisps,
    solution, seed, levelIndex,
  };
}

// Breadth-first distance field from one tile. `blocked` is a Set of "x,y".
export function bfsField(grid, cols, rows, sx, sy, blocked) {
  const dist = [];
  for (let y = 0; y < rows; y++) dist.push(new Array(cols).fill(-1));
  const queue = [[sx, sy]];
  dist[sy][sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (grid[ny][nx] === 1 || dist[ny][nx] !== -1) continue;
      if (blocked && blocked.has(keyOf(nx, ny))) continue;
      dist[ny][nx] = dist[y][x] + 1;
      queue.push([nx, ny]);
    }
  }
  return dist;
}

// Shortest tile path from `from` to `to`, or null when unreachable.
export function findPath(grid, cols, rows, from, to, blocked) {
  if (from.x === to.x && from.y === to.y) return [{ x: from.x, y: from.y }];
  const prev = new Map();
  const seen = new Set([keyOf(from.x, from.y)]);
  const queue = [[from.x, from.y]];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (grid[ny][nx] === 1) continue;
      const k = keyOf(nx, ny);
      if (seen.has(k)) continue;
      if (blocked && blocked.has(k) && !(nx === to.x && ny === to.y)) continue;
      seen.add(k);
      prev.set(k, { x, y });
      if (nx === to.x && ny === to.y) {
        const path = [{ x: nx, y: ny }];
        let cur = prev.get(k);
        while (cur) {
          path.push(cur);
          cur = prev.get(keyOf(cur.x, cur.y));
        }
        return path.reverse();
      }
      queue.push([nx, ny]);
    }
  }
  return null;
}
