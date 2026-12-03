// Emberfall Colony — PixiJS v8 renderer: terrain, buildings, colonists, weather.
// Written fresh for the make.fun colony-sim bounty, 3 Dec 2026.
// PixiJS rules applied: Application + await init, shape-then-style Graphics,
// eventMode 'static' + pointertap, ticker callbacks take the Ticker.

import { Application, Container, Graphics, Text } from 'pixi.js';
import { TILE, COLS, ROWS, MAP_Y, BUILDINGS } from './config.js';
import { tileAt, buildingAt, seasonOf } from './sim.js';

const TILE_COLORS = {
  grass: [0x6fae52, 0x66a349, 0x79b95c],
  forest: [0x3f7a32, 0x38702c],
  rock: [0x9a9484, 0x8d8778],
  water: [0x4a90c2, 0x4185b5],
  fertile: [0x9a7d4e, 0x8d7042],
};
const SKIN = [0xf2c89b, 0xe8b07d, 0xc98d5f, 0x8d5a3b];

export async function createRenderer(state, opts = {}) {
  const app = new Application();
  await app.init({
    width: 1280,
    height: 720,
    background: 0x22351f,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
  });
  document.getElementById('app').appendChild(app.canvas);

  const world = new Container();
  world.position.set(0, MAP_Y);
  app.stage.addChild(world);

  const terrainLayer = new Container();
  const buildingLayer = new Container();
  const colonistLayer = new Container();
  const fxLayer = new Container();
  const nightLayer = new Graphics();
  const uiLayer = new Container();
  world.addChild(terrainLayer, buildingLayer, colonistLayer, fxLayer, nightLayer, uiLayer);

  const ctx = {
    app, world, terrainLayer, buildingLayer, colonistLayer, fxLayer, nightLayer, uiLayer,
    state, camera: opts.camera || { zoom: 1, cx: 640, cy: 280 },
    colonistSprites: new Map(),
    particles: [],
    lastBuildings: -1,
    lastSeason: '',
    lastDay: -1,
    hoverTile: null,
    ghost: null,
    highlight: new Graphics(),
  };
  uiLayer.addChild(ctx.highlight);
  buildTerrain(ctx);
  buildBuildings(ctx);
  applyCamera(ctx);

  // Day/night + particles + colonist motion, every frame.
  app.ticker.add((ticker) => {
    const dt = Math.min(ticker.deltaMS / 1000, 0.1);
    updateColonists(ctx, dt);
    updateParticles(ctx, dt);
    updateNight(ctx);
  });

  return ctx;
}

export function applyCamera(ctx) {
  const { zoom, cx, cy } = ctx.camera;
  ctx.world.scale.set(zoom);
  ctx.world.position.set(640 - cx * zoom, MAP_Y + 280 - cy * zoom);
}

function tileCenter(x, y) {
  return { x: x * TILE + TILE / 2, y: y * TILE + TILE / 2 };
}

function buildTerrain(ctx) {
  const { state, terrainLayer } = ctx;
  const g = new Graphics();
  const rng = state.rng;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const t = state.terrain[y][x];
      const palette = TILE_COLORS[t];
      const col = palette[Math.floor(rng() * palette.length)];
      g.rect(x * TILE, y * TILE, TILE, TILE).fill(col);
      if (t === 'grass' && rng() < 0.25) {
        g.circle(x * TILE + 6 + rng() * 28, y * TILE + 6 + rng() * 28, 2).fill(0x4a7a38);
      }
      if (t === 'grass' && rng() < 0.08) {
        const fx = x * TILE + 8 + rng() * 24, fy = y * TILE + 8 + rng() * 24;
        g.circle(fx, fy, 2.5).fill(rng() < 0.5 ? 0xffd76a : 0xffffff);
      }
      if (t === 'fertile') {
        for (let r = 0; r < 3; r++) {
          g.rect(x * TILE + 4, y * TILE + 8 + r * 11, TILE - 8, 3).fill(0x6b4e2e);
        }
      }
      if (t === 'water') {
        g.poly([
          { x: x * TILE + 6, y: y * TILE + 12 }, { x: x * TILE + 18, y: y * TILE + 10 },
          { x: x * TILE + 30, y: y * TILE + 14 }, { x: x * TILE + 34, y: y * TILE + 24 },
        ], false).stroke({ width: 2, color: 0x9fd4ef });
      }
      if (t === 'forest') drawTree(g, x * TILE + TILE / 2, y * TILE + TILE / 2, 1, seasonOf(state) === 'Winter');
      if (t === 'rock') {
        g.circle(x * TILE + 14, y * TILE + 22, 9).fill(0x6e685c);
        g.circle(x * TILE + 26, y * TILE + 18, 7).fill(0x7d7869);
      }
      if (state.paths.has(`${x},${y}`)) {
        g.rect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4).fill(0xb59a6a);
      }
    }
  }
  // Map border.
  g.rect(0, 0, COLS * TILE, ROWS * TILE).stroke({ width: 3, color: 0x2c4a26 });
  terrainLayer.removeChildren();
  terrainLayer.addChild(g);
  ctx.lastSeason = seasonOf(state);
}

function drawTree(g, cx, cy, s, winter = false) {
  g.circle(cx, cy + 8 * s, 4 * s).fill(0x6b4e2e); // trunk
  g.circle(cx, cy - 2 * s, 12 * s).fill(0x2f6b2a);
  g.circle(cx - 6 * s, cy + 4 * s, 8 * s).fill(0x357a30);
  g.circle(cx + 6 * s, cy + 4 * s, 8 * s).fill(0x2a6125);
  if (winter) g.circle(cx, cy - 8 * s, 7 * s).fill(0xffffff);
}

function buildingLabel(text) {
  return new Text({
    text,
    style: {
      fontFamily: 'Verdana, sans-serif', fontSize: 10, fontWeight: 'bold',
      fill: 0xffffff, stroke: { color: 0x1a2b1a, width: 3 },
    },
  });
}

function drawBuildingShape(g, b, state) {
  const def = BUILDINGS[b.type];
  const w = b.w * TILE, h = b.h * TILE;
  const winter = seasonOf(state) === 'Winter';
  // Shadow + base.
  g.roundRect(2, h - 12, w - 4, 10, 4).fill({ color: 0x000000, alpha: 0.2 });
  if (b.type === 'farm') {
    // Field rows + a small farmhouse.
    for (let r = 0; r < 3; r++) {
      g.rect(4, 8 + r * ((h - 16) / 3), w - 8, (h - 16) / 3 - 4).fill(r % 2 ? 0x6fae3e : 0x8fce55);
    }
    g.rect(4, 4, 26, 18).fill(0xb5651d);
    g.poly([{ x: 4, y: 4 }, { x: 17, y: -6 }, { x: 30, y: 4 }]).fill(0x8b3a2a);
    return;
  }
  if (b.type === 'well') {
    g.circle(w / 2, h / 2, 13).fill(0x8d99ae);
    g.circle(w / 2, h / 2, 9).fill(0x1d3557);
    g.rect(2, 2, 4, 14).fill(0x6e5230);
    g.rect(w - 6, 2, 4, 14).fill(0x6e5230);
    g.rect(0, 0, w, 5).fill(0x8b3a2a);
    return;
  }
  // Walls.
  g.rect(3, 10, w - 6, h - 13).fill(def.color);
  g.rect(3, 10, w - 6, 4).fill({ color: 0xffffff, alpha: 0.13 });
  // Roof.
  if (b.type === 'house' || b.type === 'tavern') {
    g.poly([{ x: 0, y: 12 }, { x: w / 2, y: -4 }, { x: w, y: 12 }]).fill(def.roof);
    if (winter) g.poly([{ x: 6, y: 9 }, { x: w / 2, y: -2 }, { x: w - 6, y: 9 }]).fill(0xffffff);
  } else {
    g.rect(0, 0, w, 12).fill(def.roof);
    if (winter) g.rect(0, 0, w, 4).fill(0xffffff);
  }
  // Door + windows.
  const doorX = w / 2 - 6;
  g.rect(doorX, h - 24, 12, 21).fill(0x4a3220);
  const night = state.dayTime > 0.75 || state.dayTime < 0.15;
  const winCol = night ? 0xffd76a : 0x9fd4ef;
  g.rect(8, h - 30, 10, 10).fill(winCol);
  g.rect(w - 18, h - 30, 10, 10).fill(winCol);
  // Chimney for houses / tavern / workshop.
  if (b.type === 'house' || b.type === 'tavern' || b.type === 'workshop') {
    g.rect(w - 16, -2, 8, 14).fill(0x5c677d);
  }
  // Type details.
  if (b.type === 'sawmill') {
    g.circle(8, 6, 6).fill(0xd9b380);
    g.rect(w - 22, h - 14, 16, 6).fill(0x8a5a2b);
  }
  if (b.type === 'quarry') {
    g.circle(10, h - 8, 5).fill(0xb8bec9);
    g.circle(w - 10, h - 6, 4).fill(0x9aa1af);
  }
  if (b.type === 'storehouse') {
    g.rect(8, h - 20, 12, 10).fill(0xd9b380);
    g.rect(w - 20, h - 20, 12, 10).fill(0xc9a06a);
  }
  if (b.type === 'workshop') {
    g.rect(6, h - 16, 14, 4).fill(0x3a3a3a);
  }
  if (b.type === 'tavern') {
    g.star(w / 2, 2, 5, 7, 3).fill(0xffd76a);
  }
}

export function buildBuildings(ctx) {
  const { state, buildingLayer } = ctx;
  buildingLayer.removeChildren();
  for (const b of state.buildings) {
    const c = new Container();
    c.position.set(b.x * TILE, b.y * TILE);
    const g = new Graphics();
    if (!b.built) {
      // Scaffold: striped frame + progress bar.
      const w = b.w * TILE, h = b.h * TILE;
      g.rect(3, 3, w - 6, h - 6).fill(0x9c7a4a);
      g.rect(3, 3, w - 6, h - 6).stroke({ width: 2, color: 0x6e5230 });
      for (let i = 0; i < 3; i++) g.rect(6 + i * ((w - 12) / 3), 6, 3, h - 12).fill(0x6e5230);
      g.rect(3, h - 10, (w - 6) * b.progress, 7).fill(0x2ecc71);
    } else {
      drawBuildingShape(g, b, state);
    }
    c.addChild(g);
    if (b.built) {
      const label = buildingLabel(b.name.toUpperCase());
      label.position.set((b.w * TILE - label.width) / 2, -15);
      c.addChild(label);
      const workers = new Text({
        text: b.workers.length ? `👷 ${b.workers.length}` : '',
        style: { fontFamily: 'Verdana, sans-serif', fontSize: 10, fill: 0xffffff, stroke: { color: 0x1a2b1a, width: 3 } },
      });
      workers.position.set(2, b.h * TILE - 2);
      c.addChild(workers);
    } else {
      const label = buildingLabel(`${b.name.toUpperCase()} ${Math.floor(b.progress * 100)}%`);
      label.position.set((b.w * TILE - label.width) / 2, -15);
      c.addChild(label);
    }
    buildingLayer.addChild(c);
  }
  ctx.lastBuildings = state.buildings.length;
}

function colonistSprite(ctx, c) {
  const root = new Container();
  const shadow = new Graphics().ellipse(0, 8, 9, 3).fill({ color: 0x000000, alpha: 0.27 });
  const body = new Graphics()
    .roundRect(-6, -6, 12, 14, 5).fill(c.shirt)
    .circle(0, -11, 6).fill(SKIN[c.id % SKIN.length])
    .circle(-2, -12, 1.5).fill(0x1a1a1a)
    .circle(2, -12, 1.5).fill(0x1a1a1a);
  // Hair cap.
  body.circle(0, -14, 5).fill(0x3a2a1a);
  body.circle(0, -11, 5.5).fill(SKIN[c.id % SKIN.length]);
  const name = new Text({
    text: c.name,
    style: {
      fontFamily: 'Verdana, sans-serif', fontSize: 11, fontWeight: 'bold',
      fill: 0xffffff, stroke: { color: 0x14240f, width: 3 },
    },
  });
  name.anchor.set(0.5, 1);
  name.position.set(0, -24);
  const job = new Text({
    text: '',
    style: { fontFamily: 'Verdana, sans-serif', fontSize: 9, fill: 0xffe9a8, stroke: { color: 0x14240f, width: 3 } },
  });
  job.anchor.set(0.5, 0);
  job.position.set(0, 12);
  const carry = new Graphics();
  root.addChild(shadow, body, name, job, carry);
  root.userData = { name, job, carry, body };
  return root;
}

function updateColonists(ctx, dt) {
  const { state, colonistLayer } = ctx;
  const seen = new Set();
  for (const c of state.colonists) {
    seen.add(c.id);
    let spr = ctx.colonistSprites.get(c.id);
    if (!spr) {
      spr = colonistSprite(ctx, c);
      ctx.colonistSprites.set(c.id, spr);
      colonistLayer.addChild(spr);
    }
    const bob = Math.sin(c.bob) * (c.state === 'work' ? 2.5 : 1.2);
    spr.position.set(c.x, c.y + bob * 0.4);
    spr.userData.job.text = c.state === 'work' ? jobVerb(c) : c.state === 'toWork' ? '🚶 to work' : c.state === 'toStore' ? '📦 hauling' : '';
    const carry = spr.userData.carry;
    carry.clear();
    if (c.carry) {
      const col = c.carry === 'food' ? 0x8fce55 : c.carry === 'wood' ? 0x9c7a4a : c.carry === 'stone' ? 0x9aa1af : 0xffd76a;
      carry.rect(4, -8, 8, 8).fill(col);
      carry.rect(4, -8, 8, 8).stroke({ width: 1, color: 0x1a2b1a });
    }
    // Work particles: chips / sparkles / smoke puffs.
    if (c.state === 'work' && Math.random() < dt * 2.2) {
      spawnParticle(ctx, c.x + (Math.random() - 0.5) * 14, c.y - 6, {
        vx: (Math.random() - 0.5) * 20, vy: -14 - Math.random() * 12,
        life: 0.6, size: 2.5,
        color: c.job === 'lumberjack' ? 0x9c7a4a : c.job === 'farmer' ? 0x8fce55 : c.job === 'miner' ? 0xb8bec9 : 0xffd76a,
      });
    }
  }
  for (const [id, spr] of ctx.colonistSprites) {
    if (!seen.has(id)) {
      colonistLayer.removeChild(spr);
      spr.destroy({ children: true });
      ctx.colonistSprites.delete(id);
    }
  }
  // Chimney smoke.
  if (Math.random() < dt * 6) {
    const chimneys = state.buildings.filter((b) => b.built && (b.type === 'house' || b.type === 'tavern' || b.type === 'workshop'));
    if (chimneys.length) {
      const b = chimneys[Math.floor(Math.random() * chimneys.length)];
      spawnParticle(ctx, (b.x * TILE) + b.w * TILE - 12, b.y * TILE - 4, {
        vx: 4 + Math.random() * 6, vy: -16 - Math.random() * 8, life: 1.6, size: 4, color: 0xdddddd, fade: true,
      });
    }
  }
  // Winter snow.
  if (seasonOf(state) === 'Winter' && Math.random() < dt * 30) {
    spawnParticle(ctx, Math.random() * COLS * TILE, -4, {
      vx: -6 + Math.random() * 12, vy: 22 + Math.random() * 14, life: 3.2, size: 2, color: 0xffffff, fade: false,
    });
  }
}

function jobVerb(c) {
  const verbs = { farmer: '🌾 farming', lumberjack: '🪓 chopping', miner: '⛏️ mining', crafter: '🔨 crafting', carrier: '📦 hauling' };
  return verbs[c.job] || '🔨 working';
}

function spawnParticle(ctx, x, y, p) {
  const g = new Graphics().circle(0, 0, p.size).fill(p.color);
  g.position.set(x, y);
  ctx.fxLayer.addChild(g);
  ctx.particles.push({ g, vx: p.vx, vy: p.vy, life: p.life, max: p.life, fade: !!p.fade });
}

function updateParticles(ctx, dt) {
  const keep = [];
  for (const p of ctx.particles) {
    p.life -= dt;
    if (p.life <= 0) {
      ctx.fxLayer.removeChild(p.g);
      p.g.destroy();
      continue;
    }
    p.g.position.x += p.vx * dt;
    p.g.position.y += p.vy * dt;
    if (p.fade) p.g.alpha = Math.max(0, p.life / p.max) * 0.6;
    keep.push(p);
  }
  ctx.particles = keep;
}

function updateNight(ctx) {
  const { state, nightLayer } = ctx;
  // dayTime 0..1: 0 dawn, 0.25 morning, 0.5 noon, 0.75 dusk, 1 midnight.
  const t = state.dayTime;
  let alpha = 0;
  if (t < 0.1) alpha = 0.22 * (1 - t / 0.1);
  else if (t > 0.8) alpha = 0.3 * ((t - 0.8) / 0.2);
  nightLayer.clear();
  if (alpha > 0.005) {
    nightLayer.rect(-800, -800, COLS * TILE + 1600, ROWS * TILE + 1600).fill({ color: 0x0a1230, alpha });
  }
}

// ---- placement ghost + hover highlight (DOM-driven from main.js) ----
export function setHover(ctx, tile) {
  ctx.hoverTile = tile;
  const hl = ctx.highlight;
  hl.clear();
  if (!tile) return;
  const { x, y } = tile;
  const b = ctx.state.selectedBuild ? BUILDINGS[ctx.state.selectedBuild] : null;
  const w = b ? b.w : 1, h = b ? b.h : 1;
  const ok = b ? true : !buildingAt(ctx.state, x, y);
  hl.rect(x * TILE, y * TILE, w * TILE, h * TILE).fill({ color: ok ? 0xffffff : 0xff4444, alpha: 0.25 });
  hl.rect(x * TILE, y * TILE, w * TILE, h * TILE).stroke({ width: 2, color: ok ? 0xffffff : 0xff4444 });
  if (b) {
    if (!ctx.ghost) {
      ctx.ghost = new Container();
      ctx.uiLayer.addChild(ctx.ghost);
    }
    ctx.ghost.removeChildren();
    const g = new Graphics();
    g.rect(0, 0, w * TILE, h * TILE).fill({ color: b.color, alpha: 0.55 });
    g.rect(0, 0, w * TILE, h * TILE).stroke({ width: 2, color: 0xffffff });
    ctx.ghost.addChild(g);
    const label = buildingLabel(b.name.toUpperCase());
    label.position.set((w * TILE - label.width) / 2, -15);
    ctx.ghost.addChild(label);
    ctx.ghost.position.set(x * TILE, y * TILE);
  } else if (ctx.ghost) {
    ctx.uiLayer.removeChild(ctx.ghost);
    ctx.ghost.destroy({ children: true });
    ctx.ghost = null;
  }
}

export function clearHover(ctx) {
  ctx.hoverTile = null;
  ctx.highlight.clear();
  if (ctx.ghost) {
    ctx.uiLayer.removeChild(ctx.ghost);
    ctx.ghost.destroy({ children: true });
    ctx.ghost = null;
  }
}
