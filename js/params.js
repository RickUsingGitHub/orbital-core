/**
 * Orbital Core Studio — Parameters, Modes, Presets, URL Hash & JSON Persistence.
 */

export const APP_VERSION = "1.0.0";

export const MODES = [
  { id: "classic",   label: "Classic",   desc: "deg ≤ 3", maxDeg: 3 },
  { id: "labyrinth", label: "Labyrinth", desc: "deg ≤ 4", maxDeg: 4 },
];

export const MODE_MAP = Object.fromEntries(MODES.map((m) => [m.id, m]));

export const DEFAULT_PARAMS = {
  name: "orbital_core",
  mode: "classic",     // "classic" | "labyrinth"
  orbDia: 48.0,        // 44..56 mm
  clearance: 0.30,     // 0.22..0.38 mm
  clipFit: 0.18,       // 0.10..0.28 mm snap clip clearance
  seed: 2026,
  minLevel: 0,
  bedX: 256,
  bedY: 256,
};

export const PRESETS = [
  {
    id: "pocket",
    label: "Pocket Orb",
    desc: "Ø44 mm · deg ≤ 3 · fast",
    tip: "Palm-size 44 mm icosahedral sphere with crisp walls and quick print time.",
    params: { mode: "classic", orbDia: 44.0, clearance: 0.30, clipFit: 0.18, seed: 108 },
  },
  {
    id: "astrolabe",
    label: "Astrolabe",
    desc: "Ø48 mm · balanced",
    tip: "Sweet-spot 48 mm trackball feel with deep 72° non-commutative rotations.",
    params: { mode: "classic", orbDia: 48.0, clearance: 0.30, clipFit: 0.18, seed: 2026 },
  },
  {
    id: "labyrinth",
    label: "Deep Core",
    desc: "Ø50 mm · deg ≤ 4",
    tip: "Allows 4-way hubs on the sphere for denser loops and trickier dead ends.",
    params: { mode: "labyrinth", orbDia: 50.0, clearance: 0.30, clipFit: 0.18, seed: 505 },
  },
  {
    id: "grand",
    label: "Grand Orrery",
    desc: "Ø54 mm · chunky grip",
    tip: "Generous 54 mm desk puzzle that rolls smoothly with one or two hands.",
    params: { mode: "labyrinth", orbDia: 54.0, clearance: 0.32, clipFit: 0.20, seed: 888 },
  },
];

export function clampParams(raw) {
  const p = { ...DEFAULT_PARAMS, ...(raw || {}) };
  p.name = String(p.name || "orbital_core").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48) || "orbital_core";
  p.mode = MODE_MAP[p.mode] ? p.mode : "classic";
  p.orbDia = round1(clamp(Number.isFinite(Number(p.orbDia)) ? Number(p.orbDia) : 48.0, 44.0, 56.0));
  p.clearance = round2(clamp(Number.isFinite(Number(p.clearance)) ? Number(p.clearance) : 0.30, 0.22, 0.38));
  p.clipFit = round2(clamp(Number.isFinite(Number(p.clipFit)) ? Number(p.clipFit) : 0.18, 0.10, 0.28));
  p.seed = Math.abs(Math.round(Number(p.seed) || 0)) % 999999999;
  const ml = Math.round(Number(p.minLevel) || 0);
  p.minLevel = ml >= 6 ? clamp(ml, 6, 42) : 0;
  p.bedX = Math.round(clamp(Number(p.bedX) || 256, 100, 600));
  p.bedY = Math.round(clamp(Number(p.bedY) || 256, 100, 600));
  return p;
}

export function puzzleKey(p) {
  return `${p.mode}|${p.seed}`;
}

export function paramsToHash(params) {
  const p = clampParams(params);
  const q = new URLSearchParams();
  q.set("m", p.mode);
  q.set("d", String(p.orbDia));
  q.set("c", String(p.clearance));
  q.set("cf", String(p.clipFit));
  q.set("seed", String(p.seed));
  if (p.minLevel >= 6) q.set("ml", String(p.minLevel));
  if (p.name !== DEFAULT_PARAMS.name) q.set("name", p.name);
  return "#" + q.toString();
}

export function paramsFromHash(hashStr) {
  if (!hashStr || hashStr.length < 2) return null;
  const raw = hashStr.startsWith("#") ? hashStr.slice(1) : hashStr;
  const q = new URLSearchParams(raw);
  if (!q.has("m") && !q.has("d") && !q.has("seed") && !q.has("ml")) return null;
  const out = { ...DEFAULT_PARAMS };
  if (q.has("m")) out.mode = q.get("m");
  if (q.has("d")) out.orbDia = Number(q.get("d"));
  if (q.has("c")) out.clearance = Number(q.get("c"));
  if (q.has("cf")) out.clipFit = Number(q.get("cf"));
  if (q.has("seed")) out.seed = Number(q.get("seed"));
  if (q.has("ml")) out.minLevel = Number(q.get("ml"));
  if (q.has("name")) out.name = q.get("name");
  return clampParams(out);
}

export function serializeDesign(params, puzzle) {
  return JSON.stringify({
    format: "orbital-core",
    version: APP_VERSION,
    params: clampParams(params),
    puzzle: puzzle
      ? {
          mode: puzzle.mode,
          arcs: puzzle.arcs,
          startU: puzzle.startU,
          startV: puzzle.startV,
          exitU: puzzle.exitU,
          exitV: puzzle.exitV,
        }
      : null,
  }, null, 2);
}

export function parseDesign(jsonText) {
  const obj = JSON.parse(jsonText);
  if (!obj || obj.format !== "orbital-core") {
    throw new Error("Not a valid .ocore design file.");
  }
  return {
    params: clampParams(obj.params),
    rawPuzzle: obj.puzzle || null,
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

function round2(v) {
  return Math.round(v * 100) / 100;
}
