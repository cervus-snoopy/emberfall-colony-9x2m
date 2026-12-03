// Emberfall Colony — simulation: map, economy, colonist AI, events, goals.
// Pure game logic; rendering lives in render.js. Written fresh, 3 Dec 2026.

import {
  TILE, COLS, ROWS, BUILDINGS, COLONIST_NAMES, SHIRT_COLORS, JOBS, EVENTS, GOALS,
  mulberry32, SEASON_DAYS, SEASONS,
} from './config.js';

let uid = 1;

export function createState(seed = 1) {
  const rng = mulberry32(seed);
  const state = {
    seed,
    rng,
    day: 1,
    dayTime: 0.25, // 0..1 through the day; 0.25 = morning
    seasonIndex: 0,
    res: { food: 60, wood: 50, stone: 30, gold: 5 },
    happiness: 72,
    colonists: [],
    buildings: [],
    terrain: [], // ROWS x COLS of 'grass' | 'forest' | 'rock' | 'water' | 'fertile'
    paths: new Set(), // "x,y" dirt paths
    log: [],
    event: null, // active event banner {title, text, until}
    eventFired: new Set(),
    stormDays: 0,
    pendingArrivals: 0,
    arrivalTimer: 0,
    gameOver: false,
    won: false,
    score: 0,
    speed: 1,
    paused: false,
    selectedBuild: null,
    hover: null,
    selectedColonist: null,
    stats: { produced: { food: 0, wood: 0, stone: 0, gold: 0 }, eaten: 0, built: 0 },
    time: 0,
  };
  genTerrain(state);
  return state;
}

function genTerrain(state) {
  const { rng } = state;
  for (let y = 0; y < ROWS; y++) {
    const row = [];
    for (let x = 0; x < COLS; x++) {
      const r = rng();
      let t = 'grass';
      if (r < 0.10) t = 'forest';
      else if (r < 0.14) t = 'rock';
      else if (r < 0.17) t = 'fertile';
      row.push(t);
    }
    state.terrain.push(row);
  }
  // A pond in the north-east corner, a forest belt on the west edge.
  for (let y = 0; y < 3; y++)
    for (let x = COLS - 5; x < COLS - 1; x++)
      if (state.rng() < 0.8) state.terrain[y][x] = 'water';
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < 2; x++)
      if (state.rng() < 0.7) state.terrain[y][x] = 'forest';
  // Clear the founding plaza in the middle.
  for (let y = 6; y < 9; y++)
    for (let x = 13; x < 19; x++) state.terrain[y][x] = 'grass';
}

export function seasonOf(state) {
  return SEASONS[Math.floor((state.day - 1) / SEASON_DAYS) % 4];
}

export function tileAt(state, x, y) {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return state.terrain[y][x];
}

export function buildingAt(state, x, y) {
  return state.buildings.find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) || null;
}

export function canPlace(state, type, x, y) {
  const def = BUILDINGS[type];
  if (x < 0 || y < 0 || x + def.w > COLS || y + def.h > ROWS) return false;
  for (let dy = 0; dy < def.h; dy++)
    for (let dx = 0; dx < def.w; dx++) {
      const t = tileAt(state, x + dx, y + dy);
      if (t === 'water' || t === 'rock') return false;
      if (buildingAt(state, x + dx, y + dy)) return false;
    }
  return true;
}

export function canAfford(state, type) {
  const c = BUILDINGS[type].cost;
  return state.res.wood >= c.wood && state.res.stone >= c.stone;
}

export function placeBuilding(state, type, x, y) {
  if (!canPlace(state, type, x, y) || !canAfford(state, type)) return null;
  const c = BUILDINGS[type].cost;
  state.res.wood -= c.wood;
  state.res.stone -= c.stone;
  const def = BUILDINGS[type];
  const b = {
    id: uid++, type, x, y, w: def.w, h: def.h,
    name: def.name, progress: 0, built: false, // under construction first
    workers: [],
  };
  state.buildings.push(b);
  state.stats.built++;
  log(state, `🔨 Construction started: ${def.name} (${x}, ${y})`);
  // Dirt path from the new building to the storehouse (or plaza).
  carvePath(state, b);
  assignJobs(state);
  return b;
}

function carvePath(state, b) {
  const cx = b.x + Math.floor(b.w / 2), cy = b.y + b.h;
  let x = cx, y = cy;
  const tx = 15, ty = 8;
  while (x !== tx) { state.paths.add(`${x},${y}`); x += Math.sign(tx - x); }
  while (y !== ty) { state.paths.add(`${x},${y}`); y += Math.sign(ty - y); }
}

export function addColonist(state, job = 'idle', x = null, y = null) {
  const idx = state.colonists.length;
  const name = COLONIST_NAMES[idx % COLONIST_NAMES.length];
  const px = x ?? 14 + (idx % 5);
  const py = y ?? 7 + Math.floor(idx / 5) % 2;
  const c = {
    id: uid++,
    name: idx >= COLONIST_NAMES.length ? `${name} ${Math.floor(idx / COLONIST_NAMES.length) + 1}` : name,
    job, x: px * TILE + TILE / 2, y: py * TILE + TILE / 2,
    tx: px * TILE + TILE / 2, ty: py * TILE + TILE / 2,
    home: null, work: null, state: 'idle', workTimer: 0, carry: null,
    carryAmt: 0, speed: 42 + state.rng() * 18, bob: state.rng() * 6.28,
    shirt: SHIRT_COLORS[idx % SHIRT_COLORS.length],
    mood: 60 + Math.floor(state.rng() * 35),
  };
  state.colonists.push(c);
  assignJobs(state);
  return c;
}

export function housingCapacity(state) {
  return state.buildings.filter((b) => b.type === 'house' && b.built).length * 4;
}

// Give every colonist the best open job: farms/sawmills/quarries/workshops first,
// one carrier per storehouse, the rest idle settlers.
// Each colonist's personal spot at their workplace, so co-workers stand apart
// (and their name labels never stack on one another).
export function workSpot(c) {
  const b = c.work;
  if (!b) return null;
  const ox = ((c.id % 3) - 1) * 18;
  const oy = (c.id % 2 === 0 ? -10 : 12);
  return {
    x: (b.x + b.w / 2) * TILE + ox,
    y: (b.y + b.h / 2) * TILE + oy,
  };
}

export function assignJobs(state) {
  const slots = [];
  for (const b of state.buildings) {
    if (!b.built) continue;
    if (b.type === 'farm') slots.push({ job: 'farmer', b });
    if (b.type === 'sawmill') slots.push({ job: 'lumberjack', b });
    if (b.type === 'quarry') slots.push({ job: 'miner', b });
    if (b.type === 'workshop') slots.push({ job: 'crafter', b });
    if (b.type === 'storehouse') slots.push({ job: 'carrier', b });
  }
  // Two workers per production building.
  const expanded = [];
  for (const s of slots) { expanded.push(s); expanded.push({ ...s }); }
  for (const c of state.colonists) {
    // Take the first slot whose building still has a free worker seat.
    const free = expanded.find((s) => {
      const seated = state.colonists.filter((o) => o !== c && o.work === s.b && o.job === s.job).length;
      const seats = s.job === 'carrier' ? 1 : 2;
      return seated < seats;
    });
    if (free) {
      c.job = free.job;
      c.work = free.b;
      c.state = 'toWork';
      const spot = workSpot(c);
      c.tx = spot.x;
      c.ty = spot.y;
    } else {
      c.job = 'idle';
      c.work = null;
      c.state = 'idle';
    }
  }
  for (const b of state.buildings) {
    b.workers = state.colonists.filter((c) => c.work === b).map((c) => c.name);
  }
}

export function log(state, text) {
  state.log.unshift(`Day ${state.day} — ${text}`);
  if (state.log.length > 8) state.log.pop();
}

export function fireEvent(state, ev) {
  state.event = { title: ev.title, text: ev.text, until: state.time + 9 };
  ev.effect(state);
  state.eventFired.add(ev.day);
  log(state, `${ev.title}: ${ev.text}`);
}

// Founding settlement: houses, a farm, a storehouse and five named colonists.
export function foundColony(state) {
  const put = (type, x, y, instant = true) => {
    const b = placeBuildingFree(state, type, x, y);
    if (instant && b) b.built = true;
    return b;
  };
  put('storehouse', 14, 6);
  put('house', 12, 7);
  put('house', 17, 7);
  put('farm', 12, 9);
  put('sawmill', 19, 6);
  put('well', 16, 9);
  for (let i = 0; i < 5; i++) addColonist(state);
  assignJobs(state);
  log(state, '🏕️ Emberfall founded! Five settlers raise the first roofs.');
}

function placeBuildingFree(state, type, x, y) {
  const def = BUILDINGS[type];
  const b = { id: uid++, type, x, y, w: def.w, h: def.h, name: def.name, progress: 1, built: false, workers: [] };
  state.buildings.push(b);
  // Clear the ground under a founding building so it never sits on water or rock.
  for (let dy = 0; dy < def.h; dy++)
    for (let dx = 0; dx < def.w; dx++)
      if (state.terrain[y + dy] && state.terrain[y + dy][x + dx] !== undefined) state.terrain[y + dy][x + dx] = 'grass';
  carvePath(state, b);
  return b;
}

// A developed town used by the ?shot=town / ?shot=build screenshots.
export function growTown(state, targetDay = 18) {
  foundColony(state);
  const spots = [
    ['farm', 20, 9], ['house', 10, 7], ['house', 21, 6], ['farm', 9, 10],
    ['quarry', 24, 10], ['sawmill', 8, 4], ['workshop', 22, 4], ['tavern', 10, 4],
    ['house', 24, 7], ['farm', 16, 11], ['storehouse', 26, 6], ['well', 19, 10],
  ];
  for (const [t, x, y] of spots) {
    const b = placeBuildingFree(state, t, x, y);
    if (b) b.built = true;
  }
  state.res = { food: 186, wood: 142, stone: 96, gold: 34 };
  state.day = targetDay;
  state.happiness = 84;
  while (state.colonists.length < 14) addColonist(state);
  // Give colonists sensible spots around their workplaces (their own workSpot,
  // so co-workers stand apart and their name labels never stack).
  for (const c of state.colonists) {
    if (c.work) {
      const spot = workSpot(c);
      c.x = spot.x + (state.rng() - 0.5) * 8;
      c.y = spot.y + (state.rng() - 0.5) * 8;
      c.tx = c.x; c.ty = c.y;
      c.state = 'work';
      c.workTimer = state.rng() * 3;
    }
  }
  assignJobs(state);
  state.log = [
    `Day ${targetDay} — 🎻 The tavern sings tonight; Emberfall feels like home.`,
    `Day ${targetDay - 1} — 🌻 Bountiful harvest filled the storehouse.`,
    `Day ${targetDay - 2} — 🔨 The workshop finished its first tools.`,
  ];
}

export function seasonFactor(state) {
  const s = seasonOf(state);
  if (s === 'Winter') return 0.45;
  if (s === 'Autumn') return 0.8;
  return 1;
}

function produce(state, job, dt) {
  const def = JOBS[job];
  if (!def.produce) return;
  let rate = def.rate;
  if (job === 'farmer') rate *= seasonFactor(state);
  if (state.stormDays > 0 && job === 'farmer') rate = 0;
  const amt = rate * dt;
  state.res[def.produce] += amt;
  state.stats.produced[def.produce] += amt;
}

export function tick(state, dt) {
  if (state.paused || state.gameOver) return;
  state.time += dt;
  const dayDt = dt / 30; // dt already carries state.speed (scaled by the ticker), so a day is 30 s at 1x, 10 s at 3x
  state.dayTime += dayDt;
  if (state.dayTime >= 1) {
    state.dayTime -= 1;
    newDay(state);
  }
  // Construction progresses.
  for (const b of state.buildings) {
    if (!b.built) {
      b.progress += dt * 0.25;
      if (b.progress >= 1) {
        b.built = true;
        log(state, `✅ ${b.name} finished!`);
        assignJobs(state);
      }
    }
  }
  // Colonist AI.
  for (const c of state.colonists) updateColonist(state, c, dt);
  // Arrivals.
  if (state.pendingArrivals > 0) {
    state.arrivalTimer += dt;
    if (state.arrivalTimer > 2) {
      state.arrivalTimer = 0;
      state.pendingArrivals--;
      const c = addColonist(state);
      log(state, `👋 ${c.name} joins the colony!`);
    }
  }
  // Event banner expiry.
  if (state.event && state.time > state.event.until) state.event = null;
  // Score.
  state.score = state.colonists.length * 10 + state.buildings.filter((b) => b.built).length * 15
    + Math.floor(state.res.food + state.res.wood + state.res.stone) + state.res.gold * 2;
  // Win check: all goals done.
  if (!state.won && GOALS.every((g) => g.test(state))) {
    state.won = true;
    log(state, '🏆 Emberfall thrives! Every goal is complete.');
  }
}

function newDay(state) {
  state.day++;
  const n = state.colonists.length;
  // Everyone eats.
  const need = n;
  if (state.res.food >= need) {
    state.res.food -= need;
    state.stats.eaten += need;
    state.happiness = Math.min(100, state.happiness + 1);
  } else {
    state.res.food = 0;
    state.happiness = Math.max(0, state.happiness - 8);
    log(state, '🍽️ Not enough food! Colonists go hungry.');
    if (state.happiness <= 5 && n > 1) {
      const leaver = state.colonists[state.colonists.length - 1];
      state.colonists.pop();
      log(state, `🚶 ${leaver.name} leaves Emberfall, hungry and angry.`);
      assignJobs(state);
    }
  }
  if (state.stormDays > 0) state.stormDays--;
  // Growth: a newcomer every 2 days when housed and fed.
  if (state.day % 2 === 0 && state.colonists.length < housingCapacity(state) && state.res.food > 25) {
    state.pendingArrivals++;
  }
  // Scripted events.
  for (const ev of EVENTS) {
    if (ev.day === state.day && !state.eventFired.has(ev.day)) fireEvent(state, ev);
  }
  if (state.colonists.length === 0) {
    state.gameOver = true;
    log(state, '💀 Emberfall is empty. The colony has fallen.');
  }
}

function moveToward(c, dt) {
  const dx = c.tx - c.x, dy = c.ty - c.y;
  const d = Math.hypot(dx, dy);
  if (d < 3) { c.x = c.tx; c.y = c.ty; return true; }
  const step = c.speed * dt;
  c.x += (dx / d) * Math.min(step, d);
  c.y += (dy / d) * Math.min(step, d);
  c.bob += dt * 10;
  return false;
}

function updateColonist(state, c, dt) {
  const store = state.buildings.find((b) => b.type === 'storehouse' && b.built);
  switch (c.state) {
    case 'toWork': {
      if (moveToward(c, dt)) {
        c.state = 'work';
        c.workTimer = 2 + state.rng() * 3;
      }
      break;
    }
    case 'work': {
      c.workTimer -= dt;
      c.bob += dt * 6;
      if (c.work) produce(state, c.job, dt);
      if (c.workTimer <= 0) {
        if (c.job === 'carrier' || !store) {
          c.state = 'idle';
          c.workTimer = 1 + state.rng() * 2;
        } else {
          c.carry = JOBS[c.job]?.produce || 'food';
          c.carryAmt = 3;
          c.state = 'toStore';
          if (store) {
            c.tx = (store.x + store.w / 2) * TILE;
            c.ty = (store.y + store.h / 2) * TILE;
          }
        }
      }
      break;
    }
    case 'toStore': {
      if (moveToward(c, dt)) {
        c.carry = null;
        c.state = 'toWork';
        if (c.work) {
          const spot = workSpot(c);
          c.tx = spot.x;
          c.ty = spot.y;
        }
      }
      break;
    }
    case 'idle':
    default: {
      c.workTimer -= dt;
      if (c.workTimer <= 0) {
        if (c.work) {
          c.state = 'toWork';
          const spot = workSpot(c);
          c.tx = spot.x;
          c.ty = spot.y;
        } else {
          // Wander the plaza.
          c.tx = (12 + state.rng() * 8) * TILE;
          c.ty = (6 + state.rng() * 4) * TILE;
          c.state = 'wander';
        }
      }
      break;
    }
    case 'wander': {
      if (moveToward(c, dt)) { c.state = 'idle'; c.workTimer = 1 + state.rng() * 3; }
      break;
    }
  }
}

export function goalsDone(state) {
  return GOALS.filter((g) => g.test(state)).length;
}
