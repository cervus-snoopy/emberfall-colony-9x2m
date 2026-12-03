// Emberfall Colony — bootstrap, HUD, input and screenshot shot modes.
// Written fresh for the make.fun colony-sim bounty, 3 Dec 2026.

import { TILE, COLS, ROWS, MAP_Y, BUILDINGS, BUILD_ORDER, GOALS, SEASONS } from './config.js';
import {
  createState, foundColony, growTown, seasonOf, tick, placeBuilding, canAfford,
  canPlace, buildingAt, housingCapacity, goalsDone, fireEvent,
} from './sim.js';
import { createRenderer, buildBuildings, setHover, clearHover, applyCamera } from './render.js';

const params = new URLSearchParams(location.search);
const seed = parseInt(params.get('seed') || '1', 10);
const shot = params.get('shot') || '';

const state = createState(seed);
let renderer;

const $ = (id) => document.getElementById(id);

// ---------- tiny synth blips (created on first gesture only) ----------
let audioCtx = null;
function blip(freq = 520, dur = 0.07, type = 'sine') {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.08, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + dur);
  } catch { /* sound is a garnish, never a blocker */ }
}

// ---------- setup per shot mode ----------
function setupShot() {
  if (shot === 'town' || shot === 'work') {
    growTown(state, 18);
    state.dayTime = 0.35;
  } else if (shot === 'build') {
    growTown(state, 12);
    state.dayTime = 0.4;
  } else if (shot === 'event') {
    growTown(state, 32); // day 32 = Winter
    state.dayTime = 0.55;
    state.stormDays = 1;
    fireEvent(state, { title: '⛈️ Heavy Storm', text: 'Rain hammers the roofs for a full day. Farms rest, but nobody is hurt.', effect: () => {} });
    state.event.until = state.time + 9999; // hold the banner for the shot
  } else {
    // 'start' and default: a fresh founding.
    foundColony(state);
    state.dayTime = 0.3;
  }
  if (shot === 'work') {
    renderer.camera = { zoom: 1.5, cx: 600, cy: 300 };
    applyCamera(renderer);
  }
  if (shot === 'build') {
    state.selectedBuild = 'workshop';
    syncCards();
    setHover(renderer, { x: 18, y: 4 });
  }
  if (shot === 'town' || shot === 'start' || shot === 'event') {
    // Cover shots keep the build menu open over the map (a required screenshot element).
    $('buildbar').style.display = 'block';
  }
  // Screenshot modes show a developed town where every goal is already met:
  // keep the win/game-over overlay from covering the shot.
  if (shot === 'town' || shot === 'work' || shot === 'build' || shot === 'event') {
    $('overlay').dataset.won = '1';
    $('overlay').dataset.over = '1';
    state.won = true;
  }
  if (shot === 'work') {
    $('buildbar').style.display = 'none';
    $('side').style.display = 'none';
  }
  // Buildings were added after the renderer first drew; redraw them.
  buildBuildings(renderer);
}

// ---------- build menu ----------
function buildCards() {
  const wrap = $('cards');
  wrap.innerHTML = '';
  BUILD_ORDER.forEach((type, i) => {
    const def = BUILDINGS[type];
    const el = document.createElement('div');
    el.className = 'card';
    el.dataset.type = type;
    el.innerHTML = `<div class="ic">${def.icon}</div><b>${def.name}</b>` +
      `<small>${def.desc}</small>` +
      `<small class="cost">${def.cost.wood ? `🪵${def.cost.wood} ` : ''}${def.cost.stone ? `🪨${def.cost.stone}` : ''}${!def.cost.wood && !def.cost.stone ? 'Free' : ''} · [${i + 1}]</small>`;
    el.addEventListener('click', () => selectBuild(type));
    wrap.appendChild(el);
  });
}

function selectBuild(type) {
  state.selectedBuild = state.selectedBuild === type ? null : type;
  if (state.selectedBuild) blip(660, 0.05);
  syncCards();
}

function syncCards() {
  document.querySelectorAll('.card').forEach((el) => {
    const type = el.dataset.type;
    el.classList.toggle('sel', state.selectedBuild === type);
    el.classList.toggle('cant', !canAfford(state, type));
  });
  $('build-hint').textContent = state.selectedBuild
    ? `Placing ${BUILDINGS[state.selectedBuild].name} — click a glowing tile. Right-click or Esc to cancel.`
    : 'Click a building, then click a free tile. Keys 1–8 pick, Esc cancels, Space pauses.';
}

// ---------- HUD ----------
function fmt(n) {
  return Math.floor(n).toLocaleString('en-US');
}

function updateHUD() {
  $('r-food').textContent = fmt(state.res.food);
  $('r-wood').textContent = fmt(state.res.wood);
  $('r-stone').textContent = fmt(state.res.stone);
  $('r-gold').textContent = fmt(state.res.gold);
  $('r-pop').textContent = `${state.colonists.length}/${housingCapacity(state)}`;
  $('r-happy').textContent = `${Math.floor(state.happiness)}%`;
  const clock = state.dayTime < 0.3 ? '☀️ Morning' : state.dayTime < 0.55 ? '🌤️ Midday' : state.dayTime < 0.8 ? '🌇 Evening' : '🌙 Night';
  $('r-day').textContent = `Day ${state.day} · ${seasonOf(state)}`;
  $('r-clock').textContent = `${clock} · Score ${fmt(state.score)}`;
  $('r-daybar').style.width = `${Math.round(state.dayTime * 100)}%`;

  const gl = $('goals');
  gl.innerHTML = GOALS.map((g) => {
    const done = g.test(state);
    return `<li class="${done ? 'done' : ''}">${done ? '✅' : '⬜'} ${g.label}</li>`;
  }).join('');

  const pl = $('people');
  pl.innerHTML = state.colonists.slice(0, 8).map((c) => {
    const job = c.job === 'idle' ? 'Settler' : ({ farmer: 'Farmer', lumberjack: 'Lumberjack', miner: 'Miner', carrier: 'Carrier', crafter: 'Crafter' }[c.job] || 'Settler');
    return `<li><b>${c.name}</b> <span class="who">· ${job}${c.work ? ` @ ${c.work.name}` : ''}</span></li>`;
  }).join('') + (state.colonists.length > 8 ? `<li class="who">…and ${state.colonists.length - 8} more</li>` : '');

  $('log').innerHTML = state.log.slice(0, 5).map((l) => `<li>${l}</li>`).join('');

  const ev = $('event');
  if (state.event) {
    ev.style.display = 'block';
    $('event-title').textContent = state.event.title;
    $('event-text').textContent = state.event.text;
  } else {
    ev.style.display = 'none';
  }
  $('status').textContent = `Day ${state.day}, ${seasonOf(state)}. Food ${fmt(state.res.food)}, wood ${fmt(state.res.wood)}, stone ${fmt(state.res.stone)}, ${state.colonists.length} colonists.`;
  syncCards();
}

function toast(text) {
  const d = document.createElement('div');
  d.textContent = text;
  $('toast').appendChild(d);
  setTimeout(() => d.remove(), 4000);
}

function showOverlay(title, text, btn = 'Keep building') {
  $('ov-title').textContent = title;
  $('ov-text').textContent = text;
  $('ov-btn').textContent = btn;
  $('overlay').style.display = 'flex';
}

// ---------- input: map clicks, keys, speed ----------
function screenToTile(e) {
  const rect = renderer.app.canvas.getBoundingClientRect();
  const sx = (e.clientX - rect.left) * (1280 / rect.width);
  const sy = (e.clientY - rect.top) * (720 / rect.height);
  const wx = (sx - renderer.world.position.x) / renderer.world.scale.x;
  const wy = (sy - renderer.world.position.y) / renderer.world.scale.y;
  return { x: Math.floor(wx / TILE), y: Math.floor(wy / TILE), sx, sy };
}

function bindInput() {
  const stage = renderer.app.stage;
  stage.eventMode = 'static';
  stage.hitArea = renderer.app.screen;
  stage.on('pointermove', (e) => {
    const t = screenToTile(e);
    if (t.x < 0 || t.y < 0 || t.x >= COLS || t.y >= ROWS) { clearHover(renderer); return; }
    setHover(renderer, t);
  });
  stage.on('pointertap', (e) => {
    if (e.button === 2) { state.selectedBuild = null; syncCards(); clearHover(renderer); return; }
    const t = screenToTile(e);
    if (t.x < 0 || t.y < 0 || t.x >= COLS || t.y >= ROWS) return;
    if (state.selectedBuild) {
      const type = state.selectedBuild;
      if (!canPlace(state, type, t.x, t.y)) { toast(`⛔ Can't build ${BUILDINGS[type].name} there.`); blip(180, 0.12, 'square'); return; }
      if (!canAfford(state, type)) { toast(`💰 Not enough resources for ${BUILDINGS[type].name}.`); blip(180, 0.12, 'square'); return; }
      const b = placeBuilding(state, type, t.x, t.y);
      if (b) {
        blip(740, 0.09, 'triangle');
        toast(`🔨 ${b.name} under construction!`);
        state.selectedBuild = null;
        syncCards();
      }
      return;
    }
    const b = buildingAt(state, t.x, t.y);
    if (b) {
      toast(`🏠 ${b.name} — ${b.built ? `${b.workers.length ? `workers: ${b.workers.join(', ')}` : 'no workers yet'}` : `under construction ${Math.floor(b.progress * 100)}%`}`);
      return;
    }
    const c = state.colonists.find((col) => Math.hypot(col.x - (t.x * TILE + TILE / 2), col.y - (t.y * TILE + TILE / 2)) < 26);
    if (c) toast(`👤 ${c.name} — ${c.job === 'idle' ? 'a settler looking for work' : `${c.job} at the ${c.work ? c.work.name : 'plaza'}`}`);
  });
  renderer.app.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { state.selectedBuild = null; syncCards(); clearHover(renderer); $('overlay').style.display = 'none'; }
    if (e.key === ' ') { e.preventDefault(); togglePause(); }
    if (e.key >= '1' && e.key <= '8') selectBuild(BUILD_ORDER[parseInt(e.key, 10) - 1]);
    if (e.key === 'b' || e.key === 'B') {
      const bb = $('buildbar');
      bb.style.display = bb.style.display === 'none' ? 'block' : 'none';
    }
  });

  $('btn-pause').addEventListener('click', togglePause);
  $('btn-s1').addEventListener('click', () => setSpeed(1));
  $('btn-s2').addEventListener('click', () => setSpeed(2));
  $('btn-s3').addEventListener('click', () => setSpeed(3));
  $('btn-help').addEventListener('click', () => showOverlay(
    'How to play Emberfall',
    'Found a colony in the wilds. Pick a building from the menu (keys 1–8), click a free tile to raise it, and your named colonists will walk over and get to work — farming, chopping, mining and hauling. Everyone eats 1 food a day; keep the farms full, the houses warm, and watch for events. Finish all five goals to make Emberfall thrive!',
  ));
  $('event-x').addEventListener('click', () => { state.event = null; });
  $('ov-btn').addEventListener('click', () => { $('overlay').style.display = 'none'; });
}

function togglePause() {
  state.paused = !state.paused;
  $('btn-pause').textContent = state.paused ? '▶' : '⏸';
  $('btn-pause').classList.toggle('on', state.paused);
}

function setSpeed(n) {
  state.speed = n;
  state.paused = false;
  $('btn-pause').textContent = '⏸';
  for (const i of [1, 2, 3]) $('btn-s' + i).classList.toggle('on', i === n);
}

// ---------- boot ----------
async function boot() {
  renderer = await createRenderer(state);
  window.__game = { state, app: renderer.app, renderer, BUILDINGS };
  setupShot();
  buildCards();
  bindInput();
  updateHUD();
  setInterval(updateHUD, 250);

  // Game loop: sim tick on the Pixi ticker (deltaMS-based, speed-scaled).
  renderer.app.ticker.add((ticker) => {
    const dt = Math.min(ticker.deltaMS / 1000, 0.1) * state.speed;
    const before = state.buildings.length;
    const builtBefore = state.buildings.filter((b) => b.built).length;
    tick(state, dt);
    if (state.buildings.length !== before || state.buildings.filter((b) => b.built).length !== builtBefore) {
      buildBuildings(renderer);
    }
    if (state.won && !$('overlay').dataset.won) {
      $('overlay').dataset.won = '1';
      showOverlay('🏆 Emberfall Thrives!', `Every goal is complete on Day ${state.day}: ${state.colonists.length} colonists, ${state.buildings.length} buildings, score ${Math.floor(state.score)}. The colony will be sung about for generations.`);
    }
    if (state.gameOver && !$('overlay').dataset.over) {
      $('overlay').dataset.over = '1';
      showOverlay('💀 The Colony Has Fallen', 'The last colonist has left Emberfall. The roofs sag, the fields go wild — but the valley remembers. Press the button and try again.');
    }
  });

  // Screenshot mode: freeze the sim shortly after load so the shot is stable,
  // and mark readiness for the screenshot driver.
  if (shot) {
    setTimeout(() => {
      state.paused = true;
      document.title = 'READY';
      window.__ready = true;
    }, 2600);
  }
}

boot().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<pre id="boot-error" style="color:red">${String(err)}</pre>`);
});
