export const FIGHTERS = [
  {
    id: 'tarek',
    name: 'Tarek',
    role: 'Heavy Vanguard',
    color: '#22d3ee',
    maxHp: 220,
    stats: { spd: 2, pwr: 5, rng: 3, rec: 4 },
    special: { name: 'Overwind Strike', desc: 'Armored heavy command strike with high momentum gain.' },
  },
  {
    id: 'zain',
    name: 'Zain',
    role: 'Rushdown Striker',
    color: '#38bdf8',
    maxHp: 195,
    stats: { spd: 5, pwr: 3, rng: 2, rec: 3 },
    special: { name: 'Drift Feint', desc: 'Fast forward drift dash that slips past mid pokes.' },
  },
  {
    id: 'dorian',
    name: 'Dorian',
    role: 'Prism Zoner',
    color: '#a855f7',
    maxHp: 190,
    stats: { spd: 3, pwr: 4, rng: 5, rec: 2 },
    special: { name: 'Shard Burst', desc: 'Radial shard pulse pushing back close-range pressure.' },
  },
  {
    id: 'arjun',
    name: 'Arjun',
    role: 'Echo Duelist',
    color: '#f59e0b',
    maxHp: 200,
    stats: { spd: 4, pwr: 4, rng: 3, rec: 3 },
    special: { name: 'Afterimage Strike', desc: 'Quick lunging strike backed by an afterimage echo.' },
  },
  {
    id: 'nyxara',
    name: 'Nyxara',
    role: 'Shadow Trickster',
    color: '#f43f5e',
    maxHp: 185,
    stats: { spd: 5, pwr: 3, rng: 3, rec: 4 },
    special: { name: 'Paper Swap', desc: 'Evasive blink step leaving a decoy behind.' },
  },
  {
    id: 'soraia',
    name: 'Soraia',
    role: 'Aegis Counter',
    color: '#34d399',
    maxHp: 210,
    stats: { spd: 3, pwr: 4, rng: 3, rec: 5 },
    special: { name: 'Prism Wall', desc: 'Defensive counter stance that punishes mistimed hits.' },
  },
];

export const statMods = (id) => {
  const f = getFighter(id);
  const st = f?.stats || { spd: 3, pwr: 3, rng: 3, rec: 3 };
  return {
    speedMul: 0.85 + (st.spd ?? 3) * 0.06,
    powerMul: 0.85 + (st.pwr ?? 3) * 0.06,
    rangeMul: 0.9 + (st.rng ?? 3) * 0.04,
    recoveryMul: 1.15 - (st.rec ?? 3) * 0.05,
  };
};

export const getFighter = (id) =>
  Array.isArray(FIGHTERS) ? FIGHTERS.find((f) => f.id === id) || FIGHTERS[0] : FIGHTERS?.[id];