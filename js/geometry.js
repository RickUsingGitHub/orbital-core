/**
 * Orbital Core Studio — Exact Support-Free 5-Part manifold-3d WASM Builder (v2.0.0):
 *   1. Base Cup (cupPrint):       Prints upright (43.5° max overhang, 0 faces >45°). Holds stout Pin B (ψ=36°),
 *                                 3 asymmetric poka-yoke outward bayonet lugs, CW/CCW hard stops (0° / +55°),
 *                                 and crisp 0° LOCK / +55° OPEN alignment ticks on the foot cone.
 *   2. Bayonet Collar (collarPrint): Prints upside-down (43.5° max overhang, 0 faces >45°). Wraps all 360°
 *                                 over the equator up to lat=+34°, carries zero-cantilever Pin S directly on
 *                                 the inner equatorial wall, 3 mating 43.5° inward bayonet hooks, and a 0° V-notch.
 *   3. North Dome (northPrint):   Upper hemisphere (z >= 0) with icosahedral grooves, L-shaped bayonet unlock chute,
 *                                 Lock Emblem (arrow centered on top pointing at 0° notch), & keyed snap socket.
 *   4. South Dome (southPrint):   Lower hemisphere (z <= 0, flipped) with identical keyed snap socket.
 *   5. Snap Clip  (clipPrint):    Flat-printed double-ended split-tine spring fork (0° overhang, zero glue!).
 *
 * Audits all 5 parts for watertightness, overhangs, floating islands, bayonet twist/lift/lock/stop clearances,
 * continuous 72° 3D rotation collision, valid +55° bayonet unlock collision, 360° cage retention, and
 * coupled orb-spin + collar-twist anti-cheat!
 */

import {
  BAYONET_TWIST_DEG, ICO_CA, ICO_SA, ICO_VERTS, P_B,
  cross3, dot3, getOrbPoseAtStep, matFromBasis, matMul, matT, matVec, norm3, rotAxisMat, scale3, stateMat, sub3,
} from "./solver.js";

const TAN45 = Math.tan((44.5 * Math.PI) / 180.0);
const TAN44 = Math.tan((43.5 * Math.PI) / 180.0);
const SIN44 = Math.sin((43.5 * Math.PI) / 180.0);

// Pin, groove & 360° bayonet cage specs (mm)
const D_GR = 2.80;
const R_BIG = 1.85;
const R_SM = 1.20;
const CUP_WALL = 2.80;
const LUG_RAD = 2.20;
const COLLAR_WALL = 2.60;
const HOOD_LAT_DEG = 34;

// Asymmetric 3-lug poka-yoke spans (single unique drop-in angle at +55° OPEN, hard stops at 0° & +55°!)
const LUG_SPANS = [[0, 30], [100, 124], [225, 249]];
const HOOK_SPANS = [[2, 28], [102, 122], [227, 247]];
const STOP_SPANS = [[-9, -1.2], [86, 99], [180, 188], [218, 224], [305, 325]];

export function extractMesh(mf) {
  const m = mf.getMesh();
  const numProp = m.numProp;
  const nVerts = (m.vertProperties.length / numProp) | 0;
  let verts;
  if (numProp === 3) {
    verts = new Float32Array(m.vertProperties);
  } else {
    verts = new Float32Array(nVerts * 3);
    for (let i = 0; i < nVerts; i++) {
      verts[i * 3] = m.vertProperties[i * numProp];
      verts[i * 3 + 1] = m.vertProperties[i * numProp + 1];
      verts[i * 3 + 2] = m.vertProperties[i * numProp + 2];
    }
  }
  return { verts, indices: new Uint32Array(m.triVerts) };
}

function auditSlicer(wasm, mf, mesh) {
  const bb = mf.boundingBox();
  let prevCs = mf.slice(0.05);
  let floatingIslands = 0;
  for (let z = 0.25; z < bb.max[2] - 0.15; z += 0.5) {
    const cs = mf.slice(z);
    for (const isl of cs.decompose()) {
      const ov = wasm.CrossSection.intersection(isl, prevCs);
      if (isl.area() > 0.04 && ov.area() <= 1e-6) floatingIslands++;
      ov.delete();
      isl.delete();
    }
    prevCs.delete();
    prevCs = cs;
  }
  prevCs.delete();

  const { verts, indices } = mesh;
  let maxOhDeg = 0, facesOver45 = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3, i1 = indices[i + 1] * 3, i2 = indices[i + 2] * 3;
    if (Math.max(verts[i0 + 2], verts[i1 + 2], verts[i2 + 2]) <= 0.05) continue;
    const ax = verts[i1] - verts[i0], ay = verts[i1 + 1] - verts[i0 + 1], az = verts[i1 + 2] - verts[i0 + 2];
    const bx = verts[i2] - verts[i0], by = verts[i2 + 1] - verts[i0 + 1], bz = verts[i2 + 2] - verts[i0 + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-9) continue;
    const uz = nz / len;
    if (uz < -0.01) {
      const oh = (Math.asin(Math.min(1, -uz)) * 180) / Math.PI;
      if (oh > maxOhDeg) maxOhDeg = oh;
      if (uz < -Math.SQRT1_2 - 0.005) facesOver45++;
    }
  }
  return {
    bbox: [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]],
    comps: mf.decompose().length,
    status: mf.status(),
    maxOverhangDeg: maxOhDeg,
    facesOver45,
    floatingIslands,
    volCm3: mf.volume() / 1000,
  };
}

function makeRevolvedSector(wasm, profilePts, ang0Deg, ang1Deg) {
  const cs = new wasm.CrossSection([profilePts]);
  // Always pass full-circle segment count (72) so small angular arcs never chord inward!
  const mf = wasm.Manifold.revolve(cs, 72, ang1Deg - ang0Deg).rotate([0, 0, ang0Deg]);
  cs.delete();
  return mf;
}

function makeArcCut(wasm, R, clr, cIdx, aIdx, bIdx, isWide) {
  const { CrossSection, Manifold } = wasm;
  const c = ICO_VERTS[cIdx], a = ICO_VERTS[aIdx], b = ICO_VERTS[bIdx];
  const rTr = (isWide ? R_BIG : R_SM) + clr;
  const uR = [ICO_CA, ICO_SA];
  const uT = [-ICO_SA, ICO_CA];
  const pt = (dr, dt) => [uR[0] * (R + dr) + uT[0] * dt, uR[1] * (R + dr) + uT[1] * dt];
  const fl = 0.50;
  const cs = new CrossSection([[
    pt(-D_GR, -rTr),
    pt(1.5, -(rTr + fl)),
    pt(1.5, rTr + fl),
    pt(-D_GR, rTr),
  ]]);
  const e1 = norm3(sub3(a, scale3(c, dot3(c, a))));
  const e2 = cross3(c, e1);
  const angB = Math.atan2(dot3(b, e2), dot3(b, e1));
  const ex = angB > 0 ? e1 : norm3(sub3(b, scale3(c, dot3(c, b))));
  const m = Manifold.revolve(cs, 18, 72).transform(matFromBasis(ex, cross3(c, ex), c));
  cs.delete();
  return m;
}

function makePocketCut(wasm, R, clr, vIdx, isWide) {
  const { CrossSection, Manifold } = wasm;
  const v = ICO_VERTS[vIdx];
  const rTr = (isWide ? R_BIG : R_SM) + clr;
  const fl = 0.50;
  const cs = new CrossSection([[
    [0, R - D_GR],
    [rTr, R - D_GR],
    [rTr + fl, R + 1.5],
    [0, R + 1.5],
  ]]);
  const ref = Math.abs(v[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const ex = norm3(cross3(ref, v));
  const m = Manifold.revolve(cs, 24).transform(matFromBasis(ex, cross3(v, ex), v));
  cs.delete();
  return m;
}

function arrowClearanceMm(pOrb, puzzle, R, clr) {
  let minClr = Infinity;
  const fl = 0.50;
  // 1) Equator split seam z_orb = 0 (keep arrow completely on ONE hemisphere!)
  minClr = Math.min(minClr, Math.abs(Math.asin(Math.max(-1, Math.min(1, pOrb[2])))) * R);

  // 2) All vertex pockets
  for (const nw of puzzle.nodeWidths) {
    const v = ICO_VERTS[nw.node];
    const rTr = (nw.width === "W" ? R_BIG : R_SM) + clr + fl;
    minClr = Math.min(minClr, Math.acos(Math.max(-1, Math.min(1, dot3(pOrb, v)))) * R - rTr);
  }

  // 3) All 72° bowed maze arcs
  for (const a of puzzle.arcs) {
    const c = ICO_VERTS[a.center], pA = ICO_VERTS[a.a], pB = ICO_VERTS[a.b];
    const rTr = (a.width === "W" ? R_BIG : R_SM) + clr + fl;
    const e1 = norm3(sub3(pA, scale3(c, dot3(c, pA))));
    const e2 = cross3(c, e1);
    const angB = Math.atan2(dot3(pB, e2), dot3(pB, e1));
    let bestDot = -1;
    for (let i = 0; i <= 12; i++) {
      const th = (angB * i) / 12;
      const d = [
        c[0] * ICO_SA + (e1[0] * Math.cos(th) + e2[0] * Math.sin(th)) * ICO_CA,
        c[1] * ICO_SA + (e1[1] * Math.cos(th) + e2[1] * Math.sin(th)) * ICO_CA,
        c[2] * ICO_SA + (e1[2] * Math.cos(th) + e2[2] * Math.sin(th)) * ICO_CA,
      ];
      const dp = dot3(pOrb, d);
      if (dp > bestDot) bestDot = dp;
    }
    minClr = Math.min(minClr, Math.acos(Math.max(-1, Math.min(1, bestDot))) * R - rTr);
  }

  // 4) L-shaped Bayonet Unlock Chute in Exit frame
  const pEx = matVec(stateMat(puzzle.exitU, puzzle.exitV), pOrb);
  const rEx = R_SM + clr + fl;
  let bestExDot = -1;
  for (let i = 0; i <= 10; i++) {
    const phi = ((BAYONET_TWIST_DEG * i) / 10) * (Math.PI / 180);
    const dp = dot3(pEx, [Math.cos(phi), Math.sin(phi), 0]);
    if (dp > bestExDot) bestExDot = dp;
  }
  const phiEx = (BAYONET_TWIST_DEG * Math.PI) / 180;
  for (let i = 0; i <= 8; i++) {
    const lat = ((36 * i) / 8) * (Math.PI / 180);
    const dp = dot3(pEx, [Math.cos(lat) * Math.cos(phiEx), Math.cos(lat) * Math.sin(phiEx), Math.sin(lat)]);
    if (dp > bestExDot) bestExDot = dp;
  }
  minClr = Math.min(minClr, Math.acos(Math.max(-1, Math.min(1, bestExDot))) * R - rEx);
  return minClr;
}

function findBestLockArrowSpot(puzzle, R, clr) {
  const M_st_inv = matT(stateMat(puzzle.startU, puzzle.startV));
  const cands = [[0, 0, 1]];
  for (const polarDeg of [8, 16, 24, 32, 38]) {
    const pol = (polarDeg * Math.PI) / 180;
    const nAz = polarDeg <= 10 ? 12 : 24;
    for (let k = 0; k < nAz; k++) {
      const az = (k * 2 * Math.PI) / nAz;
      cands.push([Math.sin(pol) * Math.cos(az), Math.sin(pol) * Math.sin(az), Math.cos(pol)]);
    }
  }
  let best = null;
  for (const dw of cands) {
    const c = arrowClearanceMm(matVec(M_st_inv, dw), puzzle, R, clr);
    const polarDeg = (Math.acos(Math.min(1, dw[2])) * 180) / Math.PI;
    const score = c >= 4.2 ? 100 - polarDeg * 0.4 + Math.min(c, 7) * 0.5 : c * 10 - polarDeg * 0.05;
    if (!best || score > best.score) best = { dw, clr: c, polarDeg, score };
  }
  return best;
}

function makeLockEmblemCut(wasm, R, clr, puzzle, rTopIn, zTop) {
  const { CrossSection, Manifold } = wasm;
  // Smart Lock Arrow on unbroken visible copper inside the thumb window, pointing at Collar 0° notch!
  const spot = findBestLockArrowSpot(puzzle, R, clr);
  const ez = spot.dw;
  const target = [rTopIn, 0, zTop];
  const toNotch = sub3(target, scale3(ez, R));
  const ex = norm3(sub3(toNotch, scale3(ez, dot3(ez, toNotch))));
  const ey = cross3(ez, ex);

  const M_st_inv = matT(stateMat(puzzle.startU, puzzle.startV));
  const depth = 0.72;
  const zTopCut = R + 1.5;
  const zBot = R - depth;
  const arrowCs = new CrossSection([[
    [-2.8, -0.85],
    [0.5, -0.85],
    [0.5, -2.0],
    [3.2, 0.0],
    [0.5, 2.0],
    [0.5, 0.85],
    [-2.8, 0.85],
  ]]);
  const arrow = Manifold.extrude(arrowCs, zTopCut - zBot)
    .translate([0, 0, zBot])
    .transform(matFromBasis(ex, ey, ez))
    .transform(M_st_inv);
  arrowCs.delete();
  return { cut: arrow, clearanceMm: spot.clr, polarDeg: spot.polarDeg };
}

function makeSnapSocket(wasm, clipFit, offsetX) {
  const { CrossSection, Manifold } = wasm;
  const hw = 5.05 + clipFit;
  const hwCatch = hw + 1.05;
  const hT = 5.20 + clipFit * 1.4;
  const zBarb0 = 3.6, zBarb1 = 4.9, zTop0 = 7.3;
  const zRoof = zTop0 + hwCatch / TAN45;

  const xz = new CrossSection([[
    [-hw, -0.5], [hw, -0.5], [hw, zBarb0],
    [hwCatch, zBarb1], [hwCatch, zTop0],
    [0, zRoof],
    [-hwCatch, zTop0], [-hwCatch, zBarb1], [-hw, zBarb0],
  ]]);
  const boxXZ = Manifold.extrude(xz, hT, 0, 0, [1, 1], true).transform(matFromBasis([1, 0, 0], [0, 0, 1], [0, -1, 0]));
  xz.delete();

  const yz = new CrossSection([[
    [-hT * 0.5, -0.5], [hT * 0.5, -0.5], [hT * 0.5, zTop0],
    [0, zTop0 + (hT * 0.5) / TAN45],
    [-hT * 0.5, zTop0],
  ]]);
  const boxYZ = Manifold.extrude(yz, hwCatch * 2 + 4, 0, 0, [1, 1], true).transform(matFromBasis([0, 1, 0], [0, 0, 1], [1, 0, 0]));
  yz.delete();

  const out = Manifold.intersection(boxXZ, boxYZ).translate([offsetX, 0, 0]);
  boxXZ.delete();
  boxYZ.delete();
  return out;
}

function makeSnapClip(wasm) {
  const { CrossSection, Manifold } = wasm;
  const hw = 4.95, hwBarb = 5.85, slotW = 1.55, yMid = 3.6, yBarb = 4.9, yTip = 7.0, colY = 0.55;
  const outer = new CrossSection([[
    [hw, colY], [hw, yMid], [hwBarb, yBarb], [hw * 0.72, yTip], [slotW, yTip], [slotW, colY + 0.8],
    [-slotW, colY + 0.8], [-slotW, yTip], [-hw * 0.72, yTip], [-hwBarb, yBarb], [-hw, yMid], [-hw, colY],
    [-hw, -colY], [-hw, -yMid], [-hwBarb, -yBarb], [-hw * 0.72, -yTip], [-slotW, -yTip], [-slotW, -colY - 0.8],
    [slotW, -colY - 0.8], [slotW, -yTip], [hw * 0.72, -yTip], [hwBarb, -yBarb], [hw, -yMid], [hw, -colY],
  ]]);
  const clip = Manifold.extrude(outer, 5.0);
  outer.delete();
  return clip;
}

function makeVertVTick(wasm, rAt, z0, z1, width, depth, angDeg) {
  const { CrossSection, Manifold } = wasm;
  const hw = width * 0.5;
  const cs = new CrossSection([[
    [rAt + 2.2, -hw],
    [rAt + 2.2, hw],
    [rAt - depth, 0],
  ]]);
  const mf = Manifold.extrude(cs, z1 - z0).translate([0, 0, z0]).rotate([0, 0, angDeg]);
  cs.delete();
  return mf;
}

function makeConeVTick(wasm, rBase, zBase, rTop, zTop, width, depth, angDeg) {
  const { CrossSection, Manifold } = wasm;
  const hw = width * 0.5;
  const dr = rTop - rBase;
  const dz = zTop - zBase;
  const len = Math.hypot(dr, dz);
  const tiltDeg = (Math.atan2(dr, dz) * 180) / Math.PI;
  // Local +Z along the cone slope, local +X outward normal, local +Y tangent
  const cs = new CrossSection([[
    [depth + 2.5, -hw],
    [depth + 2.5, hw],
    [-depth, 0],
  ]]);
  const mf = Manifold.extrude(cs, len + 2.0)
    .translate([0, 0, -1.0])
    .rotate([0, tiltDeg, 0])
    .translate([rBase, 0, zBase])
    .rotate([0, 0, angDeg]);
  cs.delete();
  return mf;
}

function buildBayonetCageParts(wasm, R, clr) {
  const { CrossSection, Manifold } = wasm;
  const bayClr = Math.max(0.30, clr);
  const R_IN = R + clr;
  const R_MID = R_IN + CUP_WALL;
  const R_LUG = R_MID + LUG_RAD;
  const R_COL_IN = R_LUG + bayClr;
  const R_COL_OUT = R_COL_IN + COLLAR_WALL;
  const Z_CUP_BOT = -(R_IN + 2.4);
  const Z_TOP = R_IN * Math.sin((HOOD_LAT_DEG * Math.PI) / 180.0);

  // Vertical stations — EVERY slope strictly 43.5° (0 faces >45° on BOTH Cup & upside-down Collar!)
  const zConeEnd = -(R_COL_IN - R_IN) / TAN44;
  const zLugTop = zConeEnd - bayClr - 0.35;
  const zLugMid = zLugTop - 2.0;
  const zLugBot = zLugMid - LUG_RAD / TAN44;
  const zHookTop = zLugMid - (bayClr + 0.30) / SIN44;
  const zHookMid = zHookTop - LUG_RAD / TAN44;
  const zSkirtBot = zHookMid - 2.0;
  const zStBot = zSkirtBot - LUG_RAD / TAN44;
  const zCylBot = zStBot - 1.2;
  const rFoot = Math.max(10, R_MID - (zCylBot - Z_CUP_BOT) * TAN44);
  const zRimTop = -(bayClr + 0.35) / SIN44;
  const zRimBevel = zRimTop - (R_MID - R_IN) / TAN44;

  // --- 1. BASE CUP (upright) ---
  const cupPts = [
    [0, Z_CUP_BOT], [rFoot, Z_CUP_BOT],
    [R_MID, zCylBot], [R_MID, zRimBevel], [R_IN, zRimTop],
  ];
  for (let i = 24; i >= 0; i--) {
    const a = -Math.PI * 0.5 + (Math.PI * 0.5) * (i / 24);
    if (R_IN * Math.sin(a) < zRimTop - 0.05) cupPts.push([R_IN * Math.cos(a), R_IN * Math.sin(a)]);
  }
  const cupCs = new CrossSection([cupPts]);
  const cupBase = Manifold.revolve(cupCs, 72);
  cupCs.delete();

  // Add 3 asymmetric poka-yoke bayonet lugs + 5 CW/CCW hard stops (continuous 43.5° underside!)
  const cupLugs = [];
  for (const [a0, a1] of LUG_SPANS) {
    cupLugs.push(makeRevolvedSector(wasm, [
      [R_MID - 0.8, zLugBot - 0.8 / TAN44],
      [R_LUG, zLugMid],
      [R_LUG, zLugTop],
      [R_MID - 0.8, zLugTop],
    ], a0, a1));
  }
  for (const [s0, s1] of STOP_SPANS) {
    cupLugs.push(makeRevolvedSector(wasm, [
      [R_MID - 0.8, zStBot - 0.8 / TAN44],
      [R_LUG, zSkirtBot],
      [R_LUG, zLugTop],
      [R_MID - 0.8, zLugTop],
    ], s0, s1));
  }
  const cupUnnotched = Manifold.union([cupBase, ...cupLugs]);
  cupBase.delete();
  for (const m of cupLugs) m.delete();

  // Crisp cone-parallel alignment ticks on the exposed 43.5° foot cone (zero ceiling / 0 faces >45°!):
  // Single groove at 0° (LOCK) and twin-tick at +55° (OPEN)
  const tickLock = makeConeVTick(wasm, rFoot, Z_CUP_BOT, R_MID, zCylBot, 2.0, 0.85, 0);
  const tickOpenA = makeConeVTick(wasm, rFoot, Z_CUP_BOT, R_MID, zCylBot, 1.4, 0.75, BAYONET_TWIST_DEG - 2.8);
  const tickOpenB = makeConeVTick(wasm, rFoot, Z_CUP_BOT, R_MID, zCylBot, 1.4, 0.75, BAYONET_TWIST_DEG + 2.8);
  const cupTicks = Manifold.union([tickLock, tickOpenA, tickOpenB]);
  tickLock.delete(); tickOpenA.delete(); tickOpenB.delete();
  const cupShell = Manifold.difference(cupUnnotched, cupTicks);
  cupUnnotched.delete();
  cupTicks.delete();

  // Stout Pin B deep inside Base Cup (ψ = 36°, zero cantilever)
  const tipR = R - D_GR + 0.45;
  const pinBLen = (R_IN + 1.8) - tipR;
  const pinBCs = new CrossSection([[[0, 0], [R_BIG, 0], [R_BIG, pinBLen - 0.55], [R_BIG - 0.5, pinBLen], [0, pinBLen]]]);
  const bZ = scale3(P_B, -1);
  const bX = norm3(cross3([0, 0, 1], bZ));
  const bY = cross3(bZ, bX);
  const pinB = Manifold.revolve(pinBCs, 28).transform(matFromBasis(bX, bY, bZ, scale3(P_B, R_IN + 1.8)));
  pinBCs.delete();

  const cupAsm = Manifold.union([cupShell, pinB]);

  // --- 2. BAYONET COLLAR (assembled frame; prints UPSIDE-DOWN flipped 180° around X!) ---
  const rTopIn = R_IN * Math.cos((HOOD_LAT_DEG * Math.PI) / 180.0);
  const rTopOut = rTopIn + 3.0;
  const zChamf = Z_TOP - (R_COL_OUT - rTopOut) / TAN44;
  const colPts = [
    [R_COL_IN, zSkirtBot], [R_COL_OUT, zSkirtBot], [R_COL_OUT, zChamf],
    [rTopOut, Z_TOP], [rTopIn, Z_TOP],
  ];
  for (let i = 20; i >= 0; i--) {
    const a = ((HOOD_LAT_DEG * i) / 20) * (Math.PI / 180.0);
    colPts.push([R_IN * Math.cos(a), R_IN * Math.sin(a)]);
  }
  colPts.push([R_COL_IN, zConeEnd]);
  const colCs = new CrossSection([colPts]);
  const colShellRaw = Manifold.revolve(colCs, 72);
  colCs.delete();

  // Bold full-width 0° V-notch across the entire flat top ring of the Collar (CCW polygon! 43.5° walls -> 0 faces >45°!)
  // plus matching vertical V-tick on the outer skirt!
  const notchW = 1.4;
  const notchCs = new CrossSection([[[0, -notchW / TAN44], [notchW, 0], [-notchW, 0]]]);
  const topNotchLen = (rTopOut - rTopIn) + 2.2;
  const topNotch = Manifold.extrude(notchCs, topNotchLen)
    .translate([0, 0, -topNotchLen * 0.5])
    .transform(matFromBasis([0, 1, 0], [0, 0, 1], [1, 0, 0], [(rTopIn + rTopOut) * 0.5 + 0.2, 0, Z_TOP + 0.05]));
  notchCs.delete();
  const skirtTick = makeVertVTick(wasm, R_COL_OUT, zSkirtBot - 0.1, zChamf, 1.8, 0.9, 0);
  const colCuts = Manifold.union([topNotch, skirtTick]);
  topNotch.delete();
  skirtTick.delete();
  const colNotched = Manifold.difference(colShellRaw, colCuts);
  colShellRaw.delete();
  colCuts.delete();

  // 3 mating inward 43.5° bayonet hooks
  const colHooks = [];
  for (const [a0, a1] of HOOK_SPANS) {
    colHooks.push(makeRevolvedSector(wasm, [
      [R_MID + bayClr, zSkirtBot],
      [R_COL_IN + 0.8, zSkirtBot],
      [R_COL_IN + 0.8, zHookTop + 0.8 / TAN44],
      [R_MID + bayClr, zHookMid],
    ], a0, a1));
  }
  const collarShell = Manifold.union([colNotched, ...colHooks]);
  colNotched.delete();
  for (const m of colHooks) m.delete();

  // Stout zero-cantilever Pin S on Collar's inner equatorial wall at (+1, 0, 0)
  // Printed upside-down: 43.5° teardrop faces +Z_asm; bottom clipped cleanly along Collar's 43.5° cone!
  const xTip = tipR;
  const xWall = R_IN + 2.4;
  const tdPts = [[R_SM, 0], [0, R_SM / TAN44], [-R_SM, 0]];
  for (let i = 1; i < 8; i++) {
    const th = Math.PI + (Math.PI * i) / 8;
    tdPts.push([R_SM * Math.cos(th), R_SM * Math.sin(th)]);
  }
  const tdCs = new CrossSection([tdPts]);
  const pinSBody = Manifold.extrude(tdCs, xWall - xTip + 0.5)
    .transform(matFromBasis([0, 1, 0], [0, 0, 1], [1, 0, 0], [xTip, 0, 0]));
  tdCs.delete();
  const pinSXz = new CrossSection([[
    [xTip, -R_SM + 0.35], [xTip + 0.35, -R_SM],
    [R_IN - 0.15, -R_SM], [R_IN - 0.15, -0.35],
    [xWall, -0.35 - (xWall - (R_IN - 0.15)) / TAN44],
    [xWall, (xWall - xTip) / TAN44],
    [xTip, 0],
  ]]);
  const pinSExtr = Manifold.extrude(pinSXz, R_SM * 2.2, 0, 0, [1, 1], true)
    .transform(matFromBasis([1, 0, 0], [0, 0, 1], [0, -1, 0]));
  pinSXz.delete();
  const pinS = Manifold.intersection(pinSBody, pinSExtr);
  pinSBody.delete();
  pinSExtr.delete();

  const collarAsm = Manifold.union([collarShell, pinS]);

  return {
    cupAsm, cupShell, pinB,
    collarAsm, collarShell, pinS,
    Z_CUP_BOT, Z_TOP, R_COL_OUT, R_MID, rTopIn,
  };
}

function buildOrbAndSplits(wasm, params, puzzle, R, rTopIn, zTop) {
  const { CrossSection, Manifold } = wasm;
  const clr = params.clearance;
  const orbRaw = Manifold.sphere(R, 48);
  const cuts = [];

  for (const a of puzzle.arcs) {
    cuts.push(makeArcCut(wasm, R, clr, a.center, a.a, a.b, a.width === "W"));
  }
  for (const nw of puzzle.nodeWidths) {
    cuts.push(makePocketCut(wasm, R, clr, nw.node, nw.width === "W"));
  }

  // L-shaped Bayonet Unlock Chute at (exitU, exitV):
  //   Leg 1: 0° -> +55° CCW equatorial twist groove around +Z (Pin S stays in Collar wall!)
  //   Elbow: pocket at +55°, z=0
  //   Leg 2: vertical +Z lift-out slot at +55° so Collar lifts straight off the Orb!
  const M_ex = stateMat(puzzle.exitU, puzzle.exitV);
  const M_ex_inv = matT(M_ex);
  const rSmTr = R_SM + clr;

  const twCs = new CrossSection([[
    [R - D_GR, -rSmTr], [R + 1.5, -(rSmTr + 0.5)],
    [R + 1.5, rSmTr + 0.5], [R - D_GR, rSmTr],
  ]]);
  cuts.push(Manifold.revolve(twCs, 48, BAYONET_TWIST_DEG).transform(M_ex_inv));
  twCs.delete();

  const elbCs = new CrossSection([[
    [0, R - D_GR], [rSmTr, R - D_GR],
    [rSmTr + 0.5, R + 1.5], [0, R + 1.5],
  ]]);
  cuts.push(Manifold.revolve(elbCs, 24)
    .transform(matFromBasis([0, 1, 0], [0, 0, 1], [1, 0, 0]))
    .rotate([0, 0, BAYONET_TWIST_DEG])
    .transform(M_ex_inv));
  elbCs.delete();

  const liftCs = new CrossSection([[
    [-rSmTr, R - D_GR], [rSmTr, R - D_GR],
    [rSmTr + 0.5, R + 2.0], [-rSmTr - 0.5, R + 2.0],
  ]]);
  cuts.push(Manifold.extrude(liftCs, R + 4.0)
    .transform(matFromBasis([0, 1, 0], [1, 0, 0], [0, 0, 1], [0, 0, -rSmTr]))
    .rotate([0, 0, BAYONET_TWIST_DEG])
    .transform(M_ex_inv));
  liftCs.delete();

  // Smart Lock Witness Arrow on unbroken visible copper inside thumb window (points at Collar's 0° notch!)
  const lockArrow = makeLockEmblemCut(wasm, R, clr, puzzle, rTopIn, zTop);
  cuts.push(lockArrow.cut);

  const cutUnion = Manifold.union(cuts);
  for (const c of cuts) c.delete();
  const orbFull = Manifold.difference(orbRaw, cutUnion);
  orbRaw.delete();
  cutUnion.delete();

  // Split into North & South domes with keyed poka-yoke snap sockets (offsetX = +1.2 mm)
  const clipBoxN = Manifold.cube([R * 4, R * 4, R * 4], true).translate([0, 0, R * 2]);
  const clipBoxS = Manifold.cube([R * 4, R * 4, R * 4], true).translate([0, 0, -R * 2]);
  const sockN = makeSnapSocket(wasm, params.clipFit, 1.2);
  const sockS = makeSnapSocket(wasm, params.clipFit, 1.2);

  const northRaw = Manifold.intersection(orbFull, clipBoxN);
  const southRaw = Manifold.intersection(orbFull, clipBoxS).rotate([180, 0, 0]);
  clipBoxN.delete();
  clipBoxS.delete();

  const northPrint = Manifold.difference(northRaw, sockN);
  const southPrint = Manifold.difference(southRaw, sockS);
  northRaw.delete();
  southRaw.delete();
  sockN.delete();
  sockS.delete();

  const clipPrint = makeSnapClip(wasm);
  return {
    orbFull, northPrint, southPrint, clipPrint,
    lockArrowClearanceMm: lockArrow.clearanceMm,
    lockArrowPolarDeg: lockArrow.polarDeg,
  };
}

function overlapPair(wasm, a, b) {
  const inter = wasm.Manifold.intersection(a, b);
  const vol = inter.volume();
  inter.delete();
  return vol;
}

function countCoupledCheats(wasm, orbFull, pinS, puzzle, deepMode) {
  const candidates = [];
  if (deepMode) {
    for (const [u, v] of [...puzzle.reachableStates, [puzzle.exitV, puzzle.exitU]]) {
      if (u !== puzzle.exitU) candidates.push([u, v]);
    }
  } else {
    candidates.push([puzzle.startU, puzzle.startV]);
    if (puzzle.exitV !== puzzle.exitU) candidates.push([puzzle.exitV, puzzle.exitU]);
  }

  let cheats = 0;
  const degSteps = [11, 22, 33, 44, BAYONET_TWIST_DEG];
  for (const [u, v] of candidates) {
    const M0 = stateMat(u, v);
    let cur = [0];
    let esc = true;
    for (const deg of degSteps) {
      const next = [];
      const pRot = pinS.rotate([0, 0, deg]);
      for (const sp of cur) {
        for (const ds of [-9, -3, 0, 3, 9]) {
          const s2 = sp + ds;
          if (Math.abs(s2) > 72 || next.includes(s2)) continue;
          const po = orbFull.transform(matMul(rotAxisMat(P_B, (s2 * Math.PI) / 180), M0));
          const vol = overlapPair(wasm, po, pRot);
          po.delete();
          if (vol < 0.3) next.push(s2);
        }
      }
      pRot.delete();
      cur = next;
      if (!cur.length) { esc = false; break; }
    }
    if (esc) {
      for (const s2 of cur) {
        const po = orbFull.transform(matMul(rotAxisMat(P_B, (s2 * Math.PI) / 180), M0));
        let maxL = 0;
        for (const dz of [2, 5, 9, 13]) {
          const pLift = pinS.rotate([0, 0, BAYONET_TWIST_DEG]).translate([0, 0, dz]);
          maxL = Math.max(maxL, overlapPair(wasm, po, pLift));
          pLift.delete();
        }
        po.delete();
        if (maxL < 0.3) { cheats++; break; }
      }
    }
  }
  return cheats;
}

export function buildOrbitalCoreGeometry(wasm, params, puzzle, options = {}) {
  const runCollision = options.collisionCheck !== false;
  const deepCheatCheck = options.deepCheatCheck === true;
  const R = params.orbDia * 0.5;
  const clr = params.clearance;

  const {
    cupAsm, cupShell, pinB, collarAsm, collarShell, pinS,
    Z_CUP_BOT, Z_TOP, R_COL_OUT, R_MID, rTopIn,
  } = buildBayonetCageParts(wasm, R, clr);
  const {
    orbFull, northPrint, southPrint, clipPrint,
    lockArrowClearanceMm, lockArrowPolarDeg,
  } = buildOrbAndSplits(wasm, params, puzzle, R, rTopIn, Z_TOP);

  const cupPrintMf = cupAsm.translate([0, 0, -Z_CUP_BOT]);
  const collarPrintMf = collarAsm.rotate([180, 0, 0]).translate([0, 0, Z_TOP]);

  const printCup = extractMesh(cupPrintMf);
  const printCollar = extractMesh(collarPrintMf);
  const printNorth = extractMesh(northPrint);
  const printSouth = extractMesh(southPrint);
  const printClip = extractMesh(clipPrint);

  const audCup = auditSlicer(wasm, cupPrintMf, printCup);
  const audCollar = auditSlicer(wasm, collarPrintMf, printCollar);
  const audNorth = auditSlicer(wasm, northPrint, printNorth);
  const audSouth = auditSlicer(wasm, southPrint, printSouth);
  const audClip = auditSlicer(wasm, clipPrint, printClip);

  // Assembled-frame meshes (sphere center at (0, 0, 0))
  const orbAsm = extractMesh(orbFull);
  const cupShellAsm = extractMesh(cupShell);
  const collarShellAsm = extractMesh(collarShell);
  const bigPinAsm = extractMesh(pinB);
  const smallPinAsm = extractMesh(pinS);
  const southAsmMf = southPrint.rotate([180, 0, 0]);
  const northAsm = extractMesh(northPrint);
  const southAsm = extractMesh(southAsmMf);
  const clipAsmMf = clipPrint.rotate([90, 0, 0]).translate([1.2, 2.5, 0]);
  const clipAsm = extractMesh(clipAsmMf);
  southAsmMf.delete();
  clipAsmMf.delete();

  // 3D spherical arc ribbons in Orb frame for X-Ray visualization
  const arcCurves = [];
  for (const a of puzzle.arcs) {
    const c = ICO_VERTS[a.center], pA = ICO_VERTS[a.a], pB = ICO_VERTS[a.b];
    const e1 = norm3(sub3(pA, scale3(c, dot3(c, pA))));
    const e2 = cross3(c, e1);
    const angB = Math.atan2(dot3(pB, e2), dot3(pB, e1));
    const pts = [];
    const rRib = R + 0.55;
    for (let i = 0; i <= 10; i++) {
      const th = (angB * i) / 10;
      const d = [
        c[0] * ICO_SA + (e1[0] * Math.cos(th) + e2[0] * Math.sin(th)) * ICO_CA,
        c[1] * ICO_SA + (e1[1] * Math.cos(th) + e2[1] * Math.sin(th)) * ICO_CA,
        c[2] * ICO_SA + (e1[2] * Math.cos(th) + e2[2] * Math.sin(th)) * ICO_CA,
      ];
      pts.push([d[0] * rRib, d[1] * rRib, d[2] * rRib]);
    }
    arcCurves.push({ width: a.width, pts });
  }

  // Real physical audits: Bayonet mechanics + 72° orb rotation + +55° unlock + 360° cage retention + anti-cheat
  let bayonetTwistColl = 0, bayonetLiftColl = 0, bayonetLockZ = 0, bayonetStopCW = 0, bayonetStopCCW = 0;
  let maxPathColl = 0, maxUnlockColl = 0, cageRetentionZ = 0;
  let startTwistBlock = 0, backwardsTwistBlock = 0, coupledCheats = 0;

  if (runCollision) {
    // 1. Bayonet Cup <-> Collar clearances, axial lock & hard stops
    for (const deg of [0, 11, 22, 33, 44, BAYONET_TWIST_DEG]) {
      const c = collarAsm.rotate([0, 0, deg]);
      bayonetTwistColl = Math.max(bayonetTwistColl, overlapPair(wasm, cupAsm, c));
      c.delete();
    }
    for (const dz of [0, 3, 8, 16]) {
      const c = collarAsm.rotate([0, 0, BAYONET_TWIST_DEG]).translate([0, 0, dz]);
      bayonetLiftColl = Math.max(bayonetLiftColl, overlapPair(wasm, cupAsm, c));
      c.delete();
    }
    for (const dz of [1.5, 3, 5]) {
      const c = collarAsm.translate([0, 0, dz]);
      bayonetLockZ = Math.max(bayonetLockZ, overlapPair(wasm, cupAsm, c));
      c.delete();
    }
    const cCW = collarAsm.rotate([0, 0, -5]);
    const cCCW = collarAsm.rotate([0, 0, BAYONET_TWIST_DEG + 5]);
    bayonetStopCW = overlapPair(wasm, cupAsm, cCW);
    bayonetStopCCW = overlapPair(wasm, cupAsm, cCCW);
    cCW.delete(); cCCW.delete();

    // 2. Orb continuous 72° path collision inside locked 360° cage
    const cageLocked = wasm.Manifold.union([cupAsm, collarAsm]);
    for (let i = 0; i < puzzle.steps.length; i++) {
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        const pose = getOrbPoseAtStep(puzzle, i + t);
        const po = orbFull.transform(pose.mat);
        maxPathColl = Math.max(maxPathColl, overlapPair(wasm, cageLocked, po));
        po.delete();
      }
    }
    cageLocked.delete();

    // 3. Valid +55° Bayonet unlock (twist + lift Collar straight off!)
    const orbEx = orbFull.transform(stateMat(puzzle.exitU, puzzle.exitV));
    for (const deg of [0, 11, 22, 33, 44, BAYONET_TWIST_DEG]) {
      const c = collarAsm.rotate([0, 0, deg]);
      maxUnlockColl = Math.max(maxUnlockColl, overlapPair(wasm, orbEx, c));
      c.delete();
    }
    for (const dz of [0, 3, 8, 16]) {
      const c = collarAsm.rotate([0, 0, BAYONET_TWIST_DEG]).translate([0, 0, dz]);
      maxUnlockColl = Math.max(maxUnlockColl, overlapPair(wasm, orbEx, c));
      c.delete();
    }
    orbEx.delete();

    // 4. 360° cage retention block + Start/Backwards twist-unlock blocking
    const orbSt = orbFull.transform(stateMat(puzzle.startU, puzzle.startV));
    for (const dz of [3, 6, 10]) {
      const p = orbSt.translate([0, 0, dz]);
      cageRetentionZ = Math.max(cageRetentionZ, overlapPair(wasm, collarAsm, p));
      p.delete();
    }
    for (const deg of [11, 22, 33, 44, BAYONET_TWIST_DEG]) {
      const p = pinS.rotate([0, 0, deg]);
      startTwistBlock = Math.max(startTwistBlock, overlapPair(wasm, orbSt, p));
      p.delete();
    }
    for (const dz of [2, 6, 10]) {
      const p = pinS.rotate([0, 0, BAYONET_TWIST_DEG]).translate([0, 0, dz]);
      startTwistBlock = Math.max(startTwistBlock, overlapPair(wasm, orbSt, p));
      p.delete();
    }
    orbSt.delete();

    const orbBk = orbFull.transform(stateMat(puzzle.exitV, puzzle.exitU));
    for (const deg of [11, 22, 33, 44, BAYONET_TWIST_DEG]) {
      const p = pinS.rotate([0, 0, deg]);
      backwardsTwistBlock = Math.max(backwardsTwistBlock, overlapPair(wasm, orbBk, p));
      p.delete();
    }
    for (const dz of [2, 6, 10]) {
      const p = pinS.rotate([0, 0, BAYONET_TWIST_DEG]).translate([0, 0, dz]);
      backwardsTwistBlock = Math.max(backwardsTwistBlock, overlapPair(wasm, orbBk, p));
      p.delete();
    }
    orbBk.delete();

    // 5. Coupled orb-spin + collar-twist anti-cheat
    coupledCheats = countCoupledCheats(wasm, orbFull, pinS, puzzle, deepCheatCheck);
  }

  // Compact 2-Row 5-Part Print Plate Layout (centered at (0, 0, 0))
  const gap = 8.0;
  const bbCup = cupPrintMf.boundingBox();
  const bbCol = collarPrintMf.boundingBox();
  const wCup = bbCup.max[0] - bbCup.min[0];
  const dCup = bbCup.max[1] - bbCup.min[1];
  const wCol = bbCol.max[0] - bbCol.min[0];
  const dCol = bbCol.max[1] - bbCol.min[1];
  const cupCx = (bbCup.min[0] + bbCup.max[0]) * 0.5;
  const cupCy = (bbCup.min[1] + bbCup.max[1]) * 0.5;
  const colCx = (bbCol.min[0] + bbCol.max[0]) * 0.5;
  const colCy = (bbCol.min[1] + bbCol.max[1]) * 0.5;
  const wOrb = R * 2;
  const wClip = 14.0;

  const backD = Math.max(dCup, dCol);
  const backW = wCup + gap + wCol;
  const frontW = wOrb + gap + wOrb + gap + wClip;
  const totalW = Math.max(backW, frontW);
  const totalD = backD + gap + wOrb;
  const yBack = (totalD * 0.5) - backD * 0.5;
  const yFront = -(totalD * 0.5) + wOrb * 0.5;
  const xb0 = -backW * 0.5;
  const xf0 = -frontW * 0.5;

  const plateOffsets = {
    cup:    [xb0 + wCup * 0.5 - cupCx, yBack - cupCy, 0],
    collar: [xb0 + wCup + gap + wCol * 0.5 - colCx, yBack - colCy, 0],
    north:  [xf0 + wOrb * 0.5, yFront, 0],
    south:  [xf0 + wOrb + gap + wOrb * 0.5, yFront, 0],
    clip:   [xf0 + wOrb * 2 + gap * 2 + wClip * 0.5, yFront, 0],
  };

  const gCup = audCup.volCm3 * 0.42 * 1.24;
  const gCollar = audCollar.volCm3 * 0.42 * 1.24;
  const gNorth = audNorth.volCm3 * 0.34 * 1.24;
  const gSouth = audSouth.volCm3 * 0.34 * 1.24;
  const gClip = audClip.volCm3 * 1.0 * 1.24;

  // Clean up WASM handles
  for (const m of [
    cupAsm, cupShell, pinB, collarAsm, collarShell, pinS,
    cupPrintMf, collarPrintMf, orbFull, northPrint, southPrint, clipPrint,
  ]) {
    m.delete();
  }

  const maxOverhangDeg = Math.max(
    audCup.maxOverhangDeg, audCollar.maxOverhangDeg,
    audNorth.maxOverhangDeg, audSouth.maxOverhangDeg, audClip.maxOverhangDeg
  );
  const facesOver45 =
    audCup.facesOver45 + audCollar.facesOver45 +
    audNorth.facesOver45 + audSouth.facesOver45 + audClip.facesOver45;
  const cupCollarClipOverhangDeg = Math.max(audCup.maxOverhangDeg, audCollar.maxOverhangDeg, audClip.maxOverhangDeg);
  const cupCollarClipFacesOver45 = audCup.facesOver45 + audCollar.facesOver45 + audClip.facesOver45;
  const floatingIslands =
    audCup.floatingIslands + audCollar.floatingIslands +
    audNorth.floatingIslands + audSouth.floatingIslands + audClip.floatingIslands;

  return {
    R,
    rCupOut: R_COL_OUT,
    rCupMid: R_MID,
    rThumbWindow: rTopIn,
    zCupBot: Z_CUP_BOT,
    zCollarTop: Z_TOP,
    printCup,
    printCollar,
    printNorth,
    printSouth,
    printClip,
    orbAsm,
    cupShellAsm,
    collarShellAsm,
    bigPinAsm,
    smallPinAsm,
    northAsm,
    southAsm,
    clipAsm,
    arcCurves,
    plateOffsets,
    audit: {
      cup:    { ...audCup, grams: gCup },
      collar: { ...audCollar, grams: gCollar },
      north:  { ...audNorth, grams: gNorth },
      south:  { ...audSouth, grams: gSouth },
      clip:   { ...audClip, grams: gClip },
      maxOverhangDeg,
      facesOver45,
      cupCollarClipOverhangDeg,
      cupCollarClipFacesOver45,
      floatingIslands,
      bayonetTwistColl,
      bayonetLiftColl,
      bayonetLockZ,
      bayonetStopCW,
      bayonetStopCCW,
      maxPathColl,
      maxUnlockColl,
      cageRetentionZ,
      startTwistBlock,
      backwardsTwistBlock,
      coupledCheats,
      lockArrowClearanceMm,
      lockArrowPolarDeg,
      totalGrams: gCup + gCollar + gNorth + gSouth + gClip,
      plateWidthMm: totalW,
      plateDepthMm: totalD,
      fitsBed: totalW <= params.bedX && totalD <= params.bedY,
    },
  };
}
