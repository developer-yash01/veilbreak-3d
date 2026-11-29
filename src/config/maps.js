// Stage definitions — updated per 12_AGENT_G_CHARACTERS_AND_SCOPE_OVERRIDE.md
// Shared by Agent C (visuals), Agent A (hazard & bound rules), and Agent E (stage select UI).

export const MAPS = {
  monsoon: {
    id: 'monsoon',
    name: 'Monsoon Neon Overpass',
    desc: 'Night rain-soaked asphalt beneath towering highway pillars and flickering cyan/magenta billboards.',
    hdri: 'monsoon.hdr',
    fog: { color: 0x060913, density: 0.025 },
    palette: {
      bgTop: '#040710',
      bgHorizon: '#121d38',
      bgBottom: '#060810',
      floor: 0x0f1622,
      floorRoughness: 0.2,
      floorMetalness: 0.38,
      trim: 0x22d3ee,
      accent1: 0x00e5ff,
      accent2: 0xff2a85,
      keyLight: 0xdbeafe,
      fillLight: 0x1e3a5f,
    },
    boundRate: 0.18,
    hazard: {
      type: 'wetEdge',
      label: 'Wet Edge: Back-dash slides +20% near boundary',
      edgeDist: 1.5,
      backDashMult: 1.2,
      period: 0,
      duration: 0,
      force: 0,
    },
    bgm: 'fight_a',
  },

  saltflats: {
    id: 'saltflats',
    name: 'Salt Mirror Flats',
    desc: 'Minimalist near-mirror white expanse under a dusk teal-to-gold sky and horizon light posts.',
    hdri: 'saltflats.hdr',
    fog: { color: 0x1d3545, density: 0.011 },
    palette: {
      bgTop: '#0b2d3c',
      bgHorizon: '#e8a246',
      bgBottom: '#1c2b3a',
      floor: 0xdbe4ee,
      floorRoughness: 0.08,
      floorMetalness: 0.55,
      trim: 0x38bdf8,
      accent1: 0x2dd4bf,
      accent2: 0xf59e0b,
      keyLight: 0xfff3dc,
      fillLight: 0x3b6978,
    },
    boundRate: 0.28,
    hazard: {
      type: 'fastBound',
      label: 'Rapid OOB: Boundary closes ×1.55 faster in last 20s',
      boundMult: 1.55,
      period: 0,
      duration: 0,
      force: 0,
    },
    bgm: 'fight_a',
  },
};

export const MAP_LIST = Object.values(MAPS);

export function getMap(id) {
  return MAPS[id] || MAPS.monsoon;
}