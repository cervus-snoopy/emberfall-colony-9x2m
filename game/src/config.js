// Emberfall Colony — configuration: map, buildings, names, events.
// Written fresh for the make.fun colony-sim bounty, 3 Dec 2026.

export const TILE = 40;
export const COLS = 32;
export const ROWS = 14;
export const MAP_X = 0;
export const MAP_Y = 56; // below the top HUD bar
export const DAY_SECONDS = 30; // one in-game day at 1x speed
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
export const SEASON_DAYS = 10; // 10 days per season, 40-day year

// Deterministic RNG (mulberry32) so ?seed= replays the same map.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const BUILDINGS = {
  house: {
    name: 'House', w: 2, h: 2, cost: { wood: 20, stone: 10 },
    desc: 'Homes for 4 colonists. No house, no growth.',
    color: 0xb5651d, roof: 0x8b3a2a, icon: '🏠',
  },
  farm: {
    name: 'Farm', w: 3, h: 2, cost: { wood: 15, stone: 0 },
    desc: 'Grows food. Needs a farmer to work the rows.',
    color: 0x7fae4c, roof: 0x5d8a37, icon: '🌾',
  },
  sawmill: {
    name: 'Sawmill', w: 2, h: 2, cost: { wood: 25, stone: 10 },
    desc: 'Turns forest into wood. Needs a lumberjack.',
    color: 0x9c7a4a, roof: 0x6e5230, icon: '🪵',
  },
  quarry: {
    name: 'Quarry', w: 2, h: 2, cost: { wood: 20, stone: 15 },
    desc: 'Cuts stone from the rocks. Needs a miner.',
    color: 0x8d99ae, roof: 0x5c677d, icon: '⛏️',
  },
  storehouse: {
    name: 'Storehouse', w: 2, h: 2, cost: { wood: 30, stone: 10 },
    desc: 'Colonists haul goods here. +200 storage.',
    color: 0xa67c52, roof: 0x7a5230, icon: '📦',
  },
  well: {
    name: 'Well', w: 1, h: 1, cost: { wood: 0, stone: 10 },
    desc: 'Fresh water. Colonists nearby work happier.',
    color: 0x6fa8b8, roof: 0x4a7d8c, icon: '💧',
  },
  workshop: {
    name: 'Workshop', w: 2, h: 2, cost: { wood: 30, stone: 20 },
    desc: 'Crafts tools and gold from wood + stone.',
    color: 0xc08552, roof: 0x8a5a2b, icon: '🔨',
  },
  tavern: {
    name: 'Tavern', w: 2, h: 2, cost: { wood: 35, stone: 15 },
    desc: 'Warm meals and songs. Big happiness boost.',
    color: 0xd9a441, roof: 0x9c6b1e, icon: '🍺',
  },
};

export const BUILD_ORDER = ['house', 'farm', 'sawmill', 'quarry', 'storehouse', 'well', 'workshop', 'tavern'];

export const COLONIST_NAMES = [
  'Sari', 'Budi', 'Dewi', 'Agus', 'Rina', 'Joko', 'Maya', 'Eko',
  'Lestari', 'Bambang', 'Putri', 'Andi', 'Wulan', 'Dedi', 'Ayu', 'Rizky',
  'Nina', 'Fajar', 'Tari', 'Yoga', 'Ratna', 'Hendra', 'Sinta', 'Bagus',
];
export const SHIRT_COLORS = [0xe74c3c, 0x3498db, 0x2ecc71, 0xf39c12, 0x9b59b6, 0x1abc9c, 0xe67e22, 0xfd79a8];

export const JOBS = {
  farmer: { label: 'Farmer', building: 'farm', verb: 'tending crops', produce: 'food', rate: 0.55 },
  lumberjack: { label: 'Lumberjack', building: 'sawmill', verb: 'chopping timber', produce: 'wood', rate: 0.4 },
  miner: { label: 'Miner', building: 'quarry', verb: 'cutting stone', produce: 'stone', rate: 0.35 },
  carrier: { label: 'Carrier', building: 'storehouse', verb: 'hauling goods', produce: null, rate: 0 },
  crafter: { label: 'Crafter', building: 'workshop', verb: 'crafting tools', produce: 'gold', rate: 0.25 },
  idle: { label: 'Settler', building: null, verb: 'looking for work', produce: null, rate: 0 },
};

// Scripted + random events. day = the day they fire on (scripted), or picked at random.
export const EVENTS = [
  { day: 3, title: '🧭 Traveling Trader', text: 'A trader offers 15 food for 10 wood. The deal is struck — the colony eats well tonight.', effect: (s) => { s.res.wood = Math.max(0, s.res.wood - 10); s.res.food += 15; } },
  { day: 6, title: '🐺 Wolves at the Edge', text: 'Wolves prowl the treeline at night. The colonists bar the doors — 5 food is lost to the scare.', effect: (s) => { s.res.food = Math.max(0, s.res.food - 5); s.happiness = Math.max(0, s.happiness - 4); } },
  { day: 9, title: '🌻 Bountiful Harvest', text: 'The fields overflow! A bumper crop adds 25 food to the stores.', effect: (s) => { s.res.food += 25; s.happiness = Math.min(100, s.happiness + 5); } },
  { day: 12, title: '⛈️ Heavy Storm', text: 'Rain hammers the roofs for a full day. Farms rest, but nobody is hurt.', effect: (s) => { s.stormDays = 1; } },
  { day: 15, title: '👨‍👩‍👧 Wandering Family', text: 'A family of two, lost on the road, asks to join Emberfall. Two new colonists settle in!', effect: (s) => { s.pendingArrivals += 2; } },
  { day: 18, title: '🎻 Wandering Bard', text: 'A bard sings in the tavern square. Spirits lift across the colony!', effect: (s) => { s.happiness = Math.min(100, s.happiness + 10); } },
  { day: 22, title: '🦌 Deer in the Fields', text: 'A deer herd grazes near the farms. Hunters bring in 20 food.', effect: (s) => { s.res.food += 20; } },
  { day: 26, title: '❄️ First Frost', text: 'Winter bites early. Colonists huddle by the fires — farms slow until spring.', effect: (s) => { s.happiness = Math.max(0, s.happiness - 3); } },
];

export const GOALS = [
  { id: 'pop10', label: 'Grow to 10 colonists', test: (s) => s.colonists.length >= 10 },
  { id: 'food150', label: 'Store 150 food', test: (s) => s.res.food >= 150 },
  { id: 'build8', label: 'Raise 8 buildings', test: (s) => s.buildings.length >= 8 },
  { id: 'day15', label: 'Survive to Day 15', test: (s) => s.day >= 15 },
  { id: 'gold30', label: 'Craft 30 gold', test: (s) => s.res.gold >= 30 },
];
