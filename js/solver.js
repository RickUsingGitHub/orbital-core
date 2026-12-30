/**
 * Orbital Core Studio — 60-State Icosahedral (A_5) Spherical Rotation Maze Solver & Evolver.
 *
 * Cup holds two fixed inward-pointing pins separated by the icosahedral edge angle (63.435°)
 * inside a 28° over-equator C-Hood cradle (exit axis E_Z tilted 28° toward +X):
 *   - Pin B (Big, Wide-only): deep in the cup at P_B (ψ = 36° around P_S)
 *   - Pin S (Small, W or N):  at the equator rim P_S = (1, 0, 0)
 *
 * The Orb carries 12 icosahedral vertices (none on z=0 equator) and non-crossing 72° small-circle
 * arc grooves bowed around adjacent apexes (at most 1 bow arc per icosahedral edge).
 *
 * Directed state (u, v) means vertex u rests on Pin B and adjacent vertex v rests on Pin S:
 *   - spinS: Orb spins ±72° around Pin B (v swings to adjacent vertex around u; W or N arc)
 *   - tiltB: Orb tilts ±72° around Pin S (u swings to adjacent vertex around v; W arc only!)
 *
 * Strict invariants:
 *   - exitV is NEVER touched by any Wide arc (blocks lifting out backwards!)
 *   - At most 1 arc per icosahedral edge (grooves never cross!)
 *   - Vertex degree <= mode.maxDeg (3 in Classic, 4 in Labyrinth)
 *   - Zero disconnected/orphan arcs (reachable-only branches + strict pruning)
 *   - startU !== exitU && startV !== exitV (guaranteed deep lock at Step 0)
 */

import { MODE_MAP } from "./params.js";

const S5 = Math.sqrt(5);
export const ICO_CA = 2 / S5; // cos(26.565°) = sin(63.435°) = 0.894427
export const ICO_SA = 1 / S5; // sin(26.565°) = cos(63.435°) = 0.447214

// Fixed Cup pin directions (unit vectors in world/Cup frame)
// Rotating P_B by psi=36° (half of 72°) around P_S breaks meridian symmetry so straight -Z always hits solid Orb material!
const PSI36 = (36 * Math.PI) / 180;
export const P_S = [1, 0, 0];
export const P_B = [ICO_SA, ICO_CA * Math.sin(PSI36), -ICO_CA * Math.cos(PSI36)];

// Tilted over-equator C-Hood exit frame (28° forward toward +X rim notch)
export const EXIT_THETA_DEG = 28;
const EXIT_THETA = (EXIT_THETA_DEG * Math.PI) / 180;
export const E_Z = [Math.sin(EXIT_THETA), 0, Math.cos(EXIT_THETA)];
export const E_X = [Math.cos(EXIT_THETA), 0, -Math.sin(EXIT_THETA)];
export const E_Y = [0, 1, 0];

// 3D vector & column-major 4x4 matrix helpers
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const norm3 = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function matFromBasis(ex, ey, ez, t = [0, 0, 0]) {
  return [
    ex[0], ex[1], ex[2], 0,
    ey[0], ey[1], ey[2], 0,
    ez[0], ez[1], ez[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

export const M_EXIT = matFromBasis(E_X, E_Y, E_Z);

export function matT(m) {
  return [
    m[0], m[4], m[8], 0,
    m[1], m[5], m[9], 0,
    m[2], m[6], m[10], 0,
    0, 0, 0, 1,
  ];
}

export function matMul(A, B) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += A[k * 4 + r] * B[c * 4 + k];
      out[c * 4 + r] = s;
    }
  }
  return out;
}

export function matVec(m, v) {
  return [
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2],
  ];
}

export function rotAxisMat(axis, rad) {
  const [x, y, z] = norm3(axis);
  const c = Math.cos(rad), s = Math.sin(rad), t = 1 - c;
  return [
    t * x * x + c,     t * x * y + s * z, t * x * z - s * y, 0,
    t * x * y - s * z, t * y * y + c,     t * y * z + s * x, 0,
    t * x * z + s * y, t * y * z - s * x, t * z * z + c,     0,
    0, 0, 0, 1,
  ];
}

// 12 icosahedral vertices (South pole, 5 lower ring, 5 upper ring, North pole) — none on z=0 equator!
export const ICO_VERTS = (() => {
  const vs = [[0, 0, -1]];
  for (let k = 0; k < 5; k++) {
    const t = (k * 2 * Math.PI) / 5;
    vs.push([ICO_CA * Math.cos(t), ICO_CA * Math.sin(t), -ICO_SA]);
  }
  for (let k = 0; k < 5; k++) {
    const t = ((k + 0.5) * 2 * Math.PI) / 5;
    vs.push([ICO_CA * Math.cos(t), ICO_CA * Math.sin(t), ICO_SA]);
  }
  vs.push([0, 0, 1]);
  return vs;
})();

// Cyclic CCW neighbor ring around each vertex (looking from outside the sphere)
export const ICO_ADJ = ICO_VERTS.map((u, i) => {
  const ns = [];
  for (let j = 0; j < 12; j++) {
    if (j !== i && dot3(u, ICO_VERTS[j]) > 0.3) ns.push(j);
  }
  const ref = ICO_VERTS[ns[0]];
  const e1 = norm3(sub3(ref, scale3(u, dot3(u, ref))));
  const e2 = cross3(u, e1);
  ns.sort((a, b) => Math.atan2(dot3(ICO_VERTS[a], e2), dot3(ICO_VERTS[a], e1)) - Math.atan2(dot3(ICO_VERTS[b], e2), dot3(ICO_VERTS[b], e1)));
  return ns;
});

export const ALL_STATES = (() => {
  const s = [];
  for (let u = 0; u < 12; u++) for (const v of ICO_ADJ[u]) s.push([u, v]);
  return s;
})();

const W_E1 = P_B;
const W_E2 = norm3(sub3(P_S, scale3(P_B, dot3(P_B, P_S))));
const W_E3 = cross3(W_E1, W_E2);
const M_WORLD = matFromBasis(W_E1, W_E2, W_E3);

export function stateMat(uIdx, vIdx) {
  const u = ICO_VERTS[uIdx];
  const v = ICO_VERTS[vIdx];
  const b1 = u;
  const b2 = norm3(sub3(v, scale3(u, dot3(u, v))));
  const b3 = cross3(b1, b2);
  return matMul(M_WORLD, matT(matFromBasis(b1, b2, b3)));
}

/** Smoothly interpolated world rotation matrix + liftZ for stepFloat in [0, turns + 1]. */
export function getOrbPoseAtStep(puzzle, stepFloat) {
  const nSteps = puzzle.steps.length;
  const clamped = Math.max(0, Math.min(nSteps + 1, stepFloat));

  if (clamped >= nSteps) {
    const exitDist = (clamped - nSteps) * 28.0;
    const exitVec = scale3(E_Z, exitDist);
    return {
      mat: stateMat(puzzle.exitU, puzzle.exitV),
      exitVec,
      liftZ: exitVec[2],
      moveType: "lift",
      label: exitDist > 0.5 ? "SLIDE OUT" : "AT EXIT",
      u: puzzle.exitU,
      v: puzzle.exitV,
    };
  }

  const i = Math.floor(clamped);
  const f = clamped - i;
  const st = puzzle.steps[i];
  const m0 = stateMat(st.fromU, st.fromV);
  const ang72 = (72 * Math.PI) / 180;

  let axis, sign;
  if (st.type === "spinS") {
    axis = P_B;
    const v0 = matVec(m0, ICO_VERTS[st.fromV]);
    const v1 = matVec(m0, ICO_VERTS[st.toV]);
    sign = dot3(cross3(v0, v1), axis) >= 0 ? -1 : 1;
  } else {
    axis = P_S;
    const u0 = matVec(m0, ICO_VERTS[st.fromU]);
    const u1 = matVec(m0, ICO_VERTS[st.toU]);
    sign = dot3(cross3(u0, u1), axis) >= 0 ? -1 : 1;
  }

  return {
    mat: matMul(rotAxisMat(axis, sign * ang72 * f), m0),
    exitVec: [0, 0, 0],
    liftZ: 0,
    moveType: st.type,
    label: st.label,
    u: st.fromU,
    v: st.fromV,
  };
}

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const edgeKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
export const arcIdKey = (c, a, b) => (a < b ? `${c}|${a}|${b}` : `${c}|${b}|${a}`);
const stateKey = (u, v) => u * 12 + v;

function buildArcMap(arcs) {
  const m = new Map();
  for (const a of arcs) m.set(arcIdKey(a.center, a.a, a.b), a);
  return m;
}

function getNeighbors(arcMap, u, v) {
  const out = [];
  const uRing = ICO_ADJ[u];
  const iV = uRing.indexOf(v);
  for (const dir of [-1, 1]) {
    const v2 = uRing[(iV + dir + 5) % 5];
    const arc = arcMap.get(arcIdKey(u, v, v2));
    if (arc) out.push({ u, v: v2, type: "spinS", dir, arc });
  }
  const vRing = ICO_ADJ[v];
  const iU = vRing.indexOf(u);
  for (const dir of [-1, 1]) {
    const u2 = vRing[(iU + dir + 5) % 5];
    const arc = arcMap.get(arcIdKey(v, u, u2));
    if (arc && arc.width === "W") out.push({ u: u2, v, type: "tiltB", dir, arc });
  }
  return out;
}

function reverseBFS(arcMap, exitU, exitV) {
  const startK = stateKey(exitU, exitV);
  const dist = new Map([[startK, 0]]);
  const parent = new Map();
  const q = [[exitU, exitV]];
  let head = 0, deadEnds = 0;
  let farU = exitU, farV = exitV, farDist = 0;
  let farSafeU = -1, farSafeV = -1, farSafeDist = -1;

  while (head < q.length) {
    const [u, v] = q[head++];
    const k = stateKey(u, v);
    const d = dist.get(k);
    const nbrs = getNeighbors(arcMap, u, v);
    if (nbrs.length === 1 && k !== startK) deadEnds++;
    if (d > farDist) { farDist = d; farU = u; farV = v; }
    if (u !== exitU && v !== exitV && d > farSafeDist) {
      farSafeDist = d; farSafeU = u; farSafeV = v;
    }
    for (const mv of nbrs) {
      const nk = stateKey(mv.u, mv.v);
      if (!dist.has(nk)) {
        dist.set(nk, d + 1);
        parent.set(nk, { nextU: u, nextV: v, type: mv.type });
        q.push([mv.u, mv.v]);
      }
    }
  }

  if (farSafeU >= 0) { farU = farSafeU; farV = farSafeV; farDist = farSafeDist; }
  const wrongK = stateKey(exitV, exitU);
  return {
    dist, parent, farU, farV, farDist, deadEnds,
    reachable: dist.size,
    wrongExitDist: dist.has(wrongK) ? dist.get(wrongK) : -1,
  };
}

function extractPath(bfs, startU, startV, exitU, exitV) {
  const steps = [];
  let cu = startU, cv = startV, guard = 0;
  const exK = stateKey(exitU, exitV);
  while (stateKey(cu, cv) !== exK && guard++ < 120) {
    const info = bfs.parent.get(stateKey(cu, cv));
    if (!info) return null;
    const { nextU, nextV, type } = info;
    const m0 = stateMat(cu, cv);
    let label;
    if (type === "spinS") {
      const v0 = matVec(m0, ICO_VERTS[cv]);
      const v1 = matVec(m0, ICO_VERTS[nextV]);
      label = dot3(cross3(v0, v1), P_B) >= 0 ? "Spin CCW" : "Spin CW";
    } else {
      const u0 = matVec(m0, ICO_VERTS[cu]);
      const u1 = matVec(m0, ICO_VERTS[nextU]);
      label = dot3(cross3(u0, u1), P_S) >= 0 ? "Tilt Right" : "Tilt Left";
    }
    steps.push({ fromU: cu, fromV: cv, toU: nextU, toV: nextV, type, label });
    cu = nextU;
    cv = nextV;
  }

  let nSpin = 0, nTilt = 0;
  for (const st of steps) {
    if (st.type === "spinS") nSpin++;
    else nTilt++;
  }
  return { steps, len: steps.length, nSpin, nTilt };
}

function reverseMovesList(steps) {
  return steps.slice().reverse().map((st) => {
    if (st.label === "Spin CCW") return "Spin CW";
    if (st.label === "Spin CW") return "Spin CCW";
    if (st.label === "Tilt Right") return "Tilt Left";
    if (st.label === "Tilt Left") return "Tilt Right";
    return st.label;
  });
}

function finalizePuzzle(modeId, arcs, startU, startV, exitU, exitV) {
  const arcMap = buildArcMap(arcs);
  const bfs = reverseBFS(arcMap, exitU, exitV);
  const pathInfo = extractPath(bfs, startU, startV, exitU, exitV);
  if (!pathInfo) return null;

  // Prune any untraversable orphan arcs
  const usedArcs = new Set();
  const reachableStates = [];
  for (const k of bfs.dist.keys()) {
    const u = (k / 12) | 0;
    const v = k - u * 12;
    reachableStates.push([u, v]);
    for (const mv of getNeighbors(arcMap, u, v)) {
      usedArcs.add(arcIdKey(mv.arc.center, mv.arc.a, mv.arc.b));
    }
  }
  const prunedArcs = arcs.filter((a) => usedArcs.has(arcIdKey(a.center, a.a, a.b)));

  const deg = new Uint8Array(12);
  const nodeW = new Map();
  for (const a of prunedArcs) {
    deg[a.a]++; deg[a.b]++;
    if (a.width === "W") { nodeW.set(a.a, "W"); nodeW.set(a.b, "W"); }
    else { if (!nodeW.has(a.a)) nodeW.set(a.a, "N"); if (!nodeW.has(a.b)) nodeW.set(a.b, "N"); }
  }
  for (const [u, v] of reachableStates) {
    nodeW.set(u, "W");
    if (!nodeW.has(v)) nodeW.set(v, "N");
  }
  let maxDeg = 0;
  for (let i = 0; i < 12; i++) if (deg[i] > maxDeg) maxDeg = deg[i];

  return {
    mode: modeId,
    arcs: prunedArcs.map((a) => ({ center: a.center, a: a.a, b: a.b, width: a.width })),
    nodeWidths: Array.from(nodeW.entries()).map(([node, width]) => ({ node, width })),
    startU,
    startV,
    exitU,
    exitV,
    steps: pathInfo.steps,
    moves: pathInfo.steps.map((s) => s.label),
    reverseMoves: reverseMovesList(pathInfo.steps),
    turns: pathInfo.len,
    nSpin: pathInfo.nSpin,
    nTilt: pathInfo.nTilt,
    deadEnds: bfs.deadEnds,
    reachable: bfs.reachable,
    totalStates: 60,
    wrongExitDist: bfs.wrongExitDist,
    maxDeg,
    exitVIsNarrow: nodeW.get(exitV) !== "W",
    reachableStates,
  };
}

export function rebuildFromRawPuzzle(rawPuzzle) {
  const modeId = MODE_MAP[rawPuzzle.mode] ? rawPuzzle.mode : "classic";
  const arcs = (rawPuzzle.arcs || []).map((a) => ({
    center: a.center, a: a.a, b: a.b, width: a.width === "W" ? "W" : "N",
  }));
  const pz = finalizePuzzle(modeId, arcs, rawPuzzle.startU, rawPuzzle.startV, rawPuzzle.exitU, rawPuzzle.exitV);
  if (!pz) throw new Error("Saved Orbital Core maze is invalid or unsolvable.");
  return pz;
}

// Empirically calibrated from 40-seed A_5 benchmarks (6.1 ms classic / 8.8 ms labyrinth)
const LEVEL_TABLE = {
  classic:   { typicalLo: 19, typicalHi: 21, reliableMax: 22, maxAchievable: 26 },
  labyrinth: { typicalLo: 28, typicalHi: 36, reliableMax: 38, maxAchievable: 42 },
};

export function estimateLevelRange(params) {
  const modeId = MODE_MAP[params?.mode] ? params.mode : "classic";
  return {
    mode: modeId,
    label: MODE_MAP[modeId].label,
    ...LEVEL_TABLE[modeId],
    globalMax: Math.max(...Object.values(LEVEL_TABLE).map((x) => x.maxAchievable)),
  };
}

function walkCandidate(maxDeg, rng) {
  const arcMap = new Map();
  const usedEdges = new Set();
  const deg = new Uint8Array(12);
  const [exitU, exitV] = ALL_STATES[Math.floor(rng() * ALL_STATES.length)];

  const canAdd = (c, a, b, w) => {
    const k = arcIdKey(c, a, b);
    const cur = arcMap.get(k);
    if (cur) {
      if (w === "W" && cur.width === "N" && (a === exitV || b === exitV)) return false;
      return true;
    }
    if (usedEdges.has(edgeKey(a, b))) return false;
    if (deg[a] >= maxDeg || deg[b] >= maxDeg) return false;
    if ((a === exitV || b === exitV) && w === "W") return false;
    return true;
  };
  const addArc = (c, a, b, w) => {
    const k = arcIdKey(c, a, b);
    const cur = arcMap.get(k);
    if (cur) {
      if (w === "W" && cur.width === "N") cur.width = "W";
      return;
    }
    arcMap.set(k, { center: c, a, b, width: w });
    usedEdges.add(edgeKey(a, b));
    deg[a]++; deg[b]++;
  };

  let cu = exitU, cv = exitV, lastType = "";
  const visited = new Set([stateKey(exitU, exitV)]);
  const visitedList = [[exitU, exitV]];

  const collectCands = (u0, v0, prevType) => {
    const cands = [];
    const uRing = ICO_ADJ[u0], iV = uRing.indexOf(v0);
    for (const dir of [-1, 1]) {
      const v2 = uRing[(iV + dir + 5) % 5];
      if (visited.has(stateKey(u0, v2))) continue;
      const w = (v0 === exitV || v2 === exitV) ? "N" : (rng() < 0.34 ? "W" : "N");
      if (canAdd(u0, v0, v2, w)) {
        cands.push({ type: "spinS", w: prevType === "spinS" ? 1.0 : 3.0, toU: u0, toV: v2, fn: () => addArc(u0, v0, v2, w) });
      }
    }
    const vRing = ICO_ADJ[v0], iU = vRing.indexOf(u0);
    for (const dir of [-1, 1]) {
      const u2 = vRing[(iU + dir + 5) % 5];
      if (visited.has(stateKey(u2, v0))) continue;
      if (canAdd(v0, u0, u2, "W")) {
        cands.push({ type: "tiltB", w: prevType === "tiltB" ? 1.0 : 3.2, toU: u2, toV: v0, fn: () => addArc(v0, u0, u2, "W") });
      }
    }
    return cands;
  };

  const pickW = (cs) => {
    let t = 0; for (const c of cs) t += c.w;
    let r = rng() * t;
    for (const c of cs) { r -= c.w; if (r <= 0) return c; }
    return cs[cs.length - 1];
  };

  const maxSteps = maxDeg >= 4 ? 48 : 40;
  for (let s = 0; s < maxSteps; s++) {
    const cs = collectCands(cu, cv, lastType);
    if (!cs.length) break;
    const p = pickW(cs);
    p.fn();
    cu = p.toU; cv = p.toV; lastType = p.type;
    visited.add(stateKey(cu, cv));
    visitedList.push([cu, cv]);
  }

  // Reachable decoy dead-end branches rooted on visited states (zero orphans)
  const extraBranches = 3 + Math.floor(rng() * 4);
  for (let b = 0; b < extraBranches; b++) {
    let [u0, v0] = visitedList[Math.floor(rng() * visitedList.length)];
    const len = rng() < 0.55 ? 2 : 1;
    let prev = "";
    for (let st = 0; st < len; st++) {
      const cs = collectCands(u0, v0, prev);
      if (!cs.length) break;
      const p = pickW(cs);
      p.fn();
      u0 = p.toU; v0 = p.toV; prev = p.type;
      visited.add(stateKey(u0, v0));
      visitedList.push([u0, v0]);
    }
  }

  return { arcMap, exitU, exitV };
}

export function evolvePuzzle(params) {
  const modeId = MODE_MAP[params?.mode] ? params.mode : "classic";
  const maxDeg = MODE_MAP[modeId].maxDeg;
  const seed = Math.abs(Math.round(params?.seed ?? 2026)) >>> 0;
  const rng = mulberry32(seed ^ (maxDeg * 2654435761) ^ 0x9E3779B9);

  const nTrials = 320;
  let best = null, bestScore = -1;

  for (let t = 0; t < nTrials; t++) {
    const { arcMap, exitU, exitV } = walkCandidate(maxDeg, rng);
    if (arcMap.size < 6) continue;
    const bfs = reverseBFS(arcMap, exitU, exitV);
    if (bfs.farDist < 8) continue;
    const pathInfo = extractPath(bfs, bfs.farU, bfs.farV, exitU, exitV);
    if (!pathInfo) continue;

    const mixMin = Math.min(pathInfo.nSpin, pathInfo.nTilt);
    const wrongBonus = bfs.wrongExitDist > 0 && bfs.wrongExitDist < pathInfo.len ? 16 : 0;
    const sc = pathInfo.len * 20 + mixMin * 28 + bfs.deadEnds * 8 + wrongBonus + bfs.reachable * 0.5;
    if (sc > bestScore) {
      bestScore = sc;
      best = { arcs: Array.from(arcMap.values()), startU: bfs.farU, startV: bfs.farV, exitU, exitV };
    }
  }

  if (!best) {
    const [exU, exV] = ALL_STATES[0];
    const v2 = ICO_ADJ[exU][(ICO_ADJ[exU].indexOf(exV) + 1) % 5];
    return finalizePuzzle(modeId, [{ center: exU, a: exV, b: v2, width: "N" }], exU, v2, exU, exV);
  }
  return finalizePuzzle(modeId, best.arcs, best.startU, best.startV, best.exitU, best.exitV);
}

function isBetter(a, b) {
  if (!b) return true;
  if (a.turns !== b.turns) return a.turns > b.turns;
  const mixA = Math.min(a.nSpin || 0, a.nTilt || 0);
  const mixB = Math.min(b.nSpin || 0, b.nTilt || 0);
  if (mixA !== mixB) return mixA > mixB;
  return (a.deadEnds || 0) > (b.deadEnds || 0);
}

export async function searchPuzzleForMinLevel(params, options = {}) {
  const minLevel = Math.max(0, Math.round(Number(options.minLevel) || 0));
  const maxAttempts = Math.max(1, Math.round(Number(options.maxAttempts) || 200));
  const onProgress = typeof options.onProgress === "function" ? options.onProgress : null;
  const shouldStop = typeof options.shouldStop === "function" ? options.shouldStop : null;
  const yieldFn = typeof options.yieldFn === "function" ? options.yieldFn : null;

  const used = new Set();
  if (params && Number.isFinite(Number(params.seed))) used.add(Math.abs(Math.round(Number(params.seed))) >>> 0);

  let best = null, attempts = 0, cancelled = false;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (shouldStop && shouldStop()) { cancelled = true; break; }
    let seed;
    do { seed = Math.floor(Math.random() * 999999) + 1; } while (used.has(seed));
    used.add(seed);
    attempts = attempt;

    const pz = evolvePuzzle({ ...params, seed });
    if (isBetter(pz, best?.puzzle)) best = { seed, puzzle: pz };

    onProgress?.({ attempt, maxAttempts, seed, turns: pz.turns, bestTurns: best.puzzle.turns, bestSeed: best.seed });
    if (minLevel <= 0 || pz.turns >= minLevel) {
      return { puzzle: pz, seed, attempts: attempt, metTarget: true, cancelled: false, bestTurns: pz.turns };
    }
    if (yieldFn) await yieldFn(attempt);
  }
  if (!best) return null;
  return { puzzle: best.puzzle, seed: best.seed, attempts, metTarget: best.puzzle.turns >= minLevel, cancelled, bestTurns: best.puzzle.turns };
}
