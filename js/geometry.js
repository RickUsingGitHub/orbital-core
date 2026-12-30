/**
 * Orbital Core Studio — Exact Support-Free 4-Part manifold-3d WASM Builder:
 *   1. Cradle Cup (cupPrint):     41° foot + 28° over-equator C-Hood cradle + Pin B (ψ=36°) + Pin S (44.5° teardrop)
 *                                 + front rim witness notch at +X (also split into shell/bigPin/smallPin for X-Ray!)
 *   2. North Dome (northPrint):   Upper hemisphere (z >= 0) with icosahedral grooves, 28° exit chute,
 *                                 Lock Emblem (arrow centered on top when Fully Locked), & keyed snap socket
 *   3. South Dome (southPrint):   Lower hemisphere (z <= 0, flipped) with identical keyed snap socket
 *   4. Snap Clip  (clipPrint):    Flat-printed double-ended split-tine spring fork (0° overhang, zero glue!)
 *
 * Includes real slicer overhang/floating-island audits on ALL 4 printed parts, continuous 72° 3D rotation
 * collision checks, 28° exit-slide checks, and multi-direction + mid-turn retention verification.
 */

import {
  E_X, E_Y, E_Z, EXIT_THETA_DEG, ICO_CA, ICO_SA, ICO_VERTS, M_EXIT, P_B, P_S,
  cross3, dot3, getOrbPoseAtStep, matFromBasis, matT, norm3, scale3, stateMat, sub3,
} from "./solver.js";

const TAN45 = Math.tan((44.5 * Math.PI) / 180.0); // 0.9827 (strictly < 45° for zero facesOver45)
const TAN41 = Math.tan((41.0 * Math.PI) / 180.0); // smooth C-Hood foot slope (maxOh ~44.6°, 0 facesOver45)

// Pin & groove specs (mm)
const D_GR = 2.80;
const R_BIG = 1.85;
const R_SM = 1.20;
const CUP_WALL = 3.20;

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
      if (isl.area() > 0.01 && ov.area() <= 1e-6) floatingIslands++;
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

function makeArcCut(wasm, R, clr, cIdx, aIdx, bIdx, isWide) {
  const { CrossSection, Manifold } = wasm;
  const c = ICO_VERTS[cIdx], a = ICO_VERTS[aIdx], b = ICO_VERTS[bIdx];
  const rTr = (isWide ? R_BIG : R_SM) + clr;
  const uR = [ICO_CA, ICO_SA];
  const uT = [-ICO_SA, ICO_CA];
  const pt = (dr, dt) => [uR[0] * (R + dr) + uT[0] * dt, uR[1] * (R + dr) + uT[1] * dt];
  const fl = 0.50; // crisp chamfered lip keeps groove walls steep enough for solid Z-lock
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

function makeLockEmblemCut(wasm, R, puzzle) {
  const { CrossSection, Manifold } = wasm;
  // Lock Arrow at Start's world top (0, 0, +1) pointing toward +X (Cup rim witness notch!)
  const M_st_inv = matT(stateMat(puzzle.startU, puzzle.startV));
  const depth = 0.65;
  const zTop = R + 1.4;
  const zBot = R - depth;
  // Small crisp arrowhead + ring pointing +X
  const arrowCs = new CrossSection([[
    [-3.2, -1.0],
    [0.8, -1.0],
    [0.8, -2.5],
    [4.4, 0.0],
    [0.8, 2.5],
    [0.8, 1.0],
    [-3.2, 1.0],
  ]]);
  const arrow = Manifold.extrude(arrowCs, zTop - zBot).translate([0, 0, zBot]).transform(M_st_inv);
  arrowCs.delete();
  return arrow;
}

function makeSnapSocket(wasm, clipFit, offsetX) {
  const { CrossSection, Manifold } = wasm;
  const hw = 5.05 + clipFit; // throat half-width along X
  const hwCatch = hw + 1.05; // internal barb pocket
  const hT = 5.20 + clipFit * 1.4; // slot thickness along Y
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
  // Flat-printed double-ended split-tine spring fork (XY plane -> 0° overhang, strong lengthwise layer lines!)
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

function makeCapsuleAlongE(wasm, rad, cylH) {
  const { CrossSection, Manifold } = wasm;
  // Single seamless revolve in E-frame: lower hemisphere (-pi/2..0) + cylinder (0..cylH)
  const pts = [[0, -rad]];
  const nArc = 36;
  for (let i = 1; i <= nArc; i++) {
    const ang = -Math.PI * 0.5 + (Math.PI * 0.5) * (i / nArc);
    pts.push([rad * Math.cos(ang), rad * Math.sin(ang)]);
  }
  pts.push([rad, cylH], [0, cylH]);
  const cs = new CrossSection([pts]);
  const mf = Manifold.revolve(cs, 72).transform(M_EXIT);
  cs.delete();
  return mf;
}

function buildCupParts(wasm, R, clr) {
  const { CrossSection, Manifold } = wasm;
  const R_CUP_IN = R + clr;
  const R_CUP_OUT = R_CUP_IN + CUP_WALL;
  const Z_CUP_BOT = -(R_CUP_IN + 2.4);
  const THETA = (EXIT_THETA_DEG * Math.PI) / 180.0;

  // Seamless outer capsule along E_Z + 41.0° foot cone (0 facesOver45!)
  const angJoin = (-41.0 * Math.PI) / 180.0;
  const xJ = R_CUP_OUT * Math.cos(angJoin);
  const zJ = R_CUP_OUT * Math.sin(angJoin);
  const rFoot = Math.max(10, xJ - (zJ - Z_CUP_BOT) * TAN41);
  const footCs = new CrossSection([[[0, Z_CUP_BOT], [rFoot, Z_CUP_BOT], [xJ, zJ], [0, zJ]]]);
  const footMf = Manifold.revolve(footCs, 72);
  footCs.delete();
  const capOut = makeCapsuleAlongE(wasm, R_CUP_OUT, R * 1.4);
  const outerFull = Manifold.union([footMf, capOut]);
  footMf.delete();
  capOut.delete();

  // Sleek sloped over-equator C-Hood trim: high on back (-X), low in front (+X) for thumb access
  const zBack = R_CUP_IN * Math.sin(THETA) + 2.6;
  const zFront = 2.8;
  const trimXz = new CrossSection([[
    [-80, Z_CUP_BOT - 2], [80, Z_CUP_BOT - 2],
    [80, zFront], [R * 0.28, zFront], [-R * 0.45, zBack], [-80, zBack],
  ]]);
  const trimSolid = Manifold.extrude(trimXz, 160, 0, 0, [1, 1], true)
    .transform(matFromBasis([1, 0, 0], [0, 0, 1], [0, -1, 0]));
  trimXz.delete();

  const innerCav = makeCapsuleAlongE(wasm, R_CUP_IN, R * 2.2);
  const cupOuterTrimmed = Manifold.intersection(outerFull, trimSolid);
  outerFull.delete();
  trimSolid.delete();
  const cupShellRaw = Manifold.difference(cupOuterTrimmed, innerCav);
  innerCav.delete();

  // Crisp 44.5° V-notch Lock Witness Tick on the front +X rim (aligns with Orb's Lock Arrow at Step 0!)
  const xRimFront = (R_CUP_IN + zFront * Math.sin(THETA)) / Math.cos(THETA) + CUP_WALL * 0.5;
  const notchCs = new CrossSection([[[-1.6, 0], [1.6, 0], [0, -1.6]]]);
  const notch = Manifold.extrude(notchCs, CUP_WALL + 4.0, 0, 0, [1, 1], true)
    .transform(matFromBasis([0, 1, 0], [0, 0, 1], [1, 0, 0], [xRimFront, 0, zFront + 0.05]));
  notchCs.delete();
  const cupShell = Manifold.difference(cupShellRaw, notch);
  cupShellRaw.delete();
  notch.delete();

  // Pin B deep inside cup at P_B (ψ=36°, clipped cleanly to cupOuterTrimmed)
  const tipR = R - D_GR + 0.45;
  const pinBLen = (R_CUP_IN + 2.5) - tipR;
  const pinBCs = new CrossSection([[[0, 0], [R_BIG, 0], [R_BIG, pinBLen - 0.55], [R_BIG - 0.5, pinBLen], [0, pinBLen]]]);
  const bZ = scale3(P_B, -1);
  const bX = norm3(cross3([0, 0, 1], bZ));
  const bY = cross3(bZ, bX);
  const pinBRaw = Manifold.revolve(pinBCs, 28).transform(matFromBasis(bX, bY, bZ, scale3(P_B, R_CUP_IN + 2.5)));
  pinBCs.delete();
  const pinB = Manifold.intersection(pinBRaw, cupOuterTrimmed);
  pinBRaw.delete();

  // Pin S at equator rim P_S (+X) with 44.5° wedge underside + teardrop cross-section, fused into tilted front wall
  const xTip = tipR;
  const xWall = R_CUP_OUT / Math.cos(THETA) + 2.5;
  const zTipBot = 0.0, zTop = R_SM;
  const zWallBot = zTipBot - (xWall - xTip) / TAN45;
  const pinSXz = new CrossSection([[[xTip, zTipBot], [xWall, zWallBot], [xWall, zTop], [xTip + 0.35, zTop], [xTip, zTop - 0.35]]]);
  const pinSExtr = Manifold.extrude(pinSXz, R_SM * 2.2, 0, 0, [1, 1], true).transform(matFromBasis([1, 0, 0], [0, 0, 1], [0, -1, 0]));
  pinSXz.delete();

  const tdPts = [[-R_SM, 0], [0, -R_SM / TAN45], [R_SM, 0]];
  for (let i = 1; i < 8; i++) {
    const th = (Math.PI * i) / 8;
    tdPts.push([R_SM * Math.cos(th), R_SM * Math.sin(th)]);
  }
  const pinSTd = new CrossSection([tdPts]);
  const pinSBody = Manifold.extrude(pinSTd, xWall - xTip + 1).transform(matFromBasis([0, 1, 0], [0, 0, 1], [1, 0, 0], [xTip - 0.5, 0, 0]));
  pinSTd.delete();
  const pinSInt = Manifold.intersection(pinSExtr, pinSBody);
  pinSExtr.delete();
  pinSBody.delete();
  const pinS = Manifold.intersection(pinSInt, cupOuterTrimmed);
  pinSInt.delete();
  cupOuterTrimmed.delete();

  const cupAsm = Manifold.union([cupShell, pinB, pinS]);
  return { cupAsm, cupShell, pinB, pinS, Z_CUP_BOT, R_CUP_OUT, R_CUP_IN };
}

function buildOrbAndSplits(wasm, params, puzzle, R) {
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

  // Exit Chute at (exitU, exitV) sweeping Pin S & Pin B along -E_Z in Orb frame so Orb slides out along +E_Z (28°)
  const M_ex = stateMat(puzzle.exitU, puzzle.exitV);
  const M_ex_inv = matT(M_ex);
  const tipR = R - D_GR + 0.45;
  const rSmTr = R_SM + clr;
  const eXMin = dot3([tipR, 0, R_SM], E_X) - clr - 0.25;
  const eZMax = dot3([tipR, 0, R_SM], E_Z) + clr + 0.5;
  const exCs = new CrossSection([[
    [eXMin, -rSmTr], [R + 6, -rSmTr - 0.4],
    [R + 6, rSmTr + 0.4], [eXMin, rSmTr],
  ]]);
  const exSlot = Manifold.extrude(exCs, eZMax + R + 3)
    .translate([0, 0, -(R + 3)])
    .transform(M_EXIT)
    .transform(M_ex_inv);
  exCs.delete();
  cuts.push(exSlot);

  // Pin B exit relief: hull sweep of Pin B footprint along -E_Z from tipR to R + 1
  const rBigTr = R_BIG + clr;
  const bTipE = [dot3(P_B, E_X) * tipR, dot3(P_B, E_Y) * tipR, dot3(P_B, E_Z) * tipR];
  const bRimE = [dot3(P_B, E_X) * (R + 1), dot3(P_B, E_Y) * (R + 1), dot3(P_B, E_Z) * (R + 1)];
  const bCyl1 = Manifold.cylinder(12.0, rBigTr, rBigTr, 24).translate([bTipE[0], bTipE[1], bTipE[2] - 11.5]);
  const bCyl2 = Manifold.cylinder(12.0, rBigTr, rBigTr, 24).translate([bRimE[0], bRimE[1], bRimE[2] - 11.5]);
  const exBSlot = Manifold.hull([bCyl1, bCyl2]).transform(M_EXIT).transform(M_ex_inv);
  bCyl1.delete();
  bCyl2.delete();
  cuts.push(exBSlot);

  // Lock Witness Arrow at Start top (points toward Cup rim notch when Fully Locked!)
  cuts.push(makeLockEmblemCut(wasm, R, puzzle));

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

  return { orbFull, northPrint, southPrint, clipPrint };
}

function overlapOrb(wasm, cupAsm, orbFull, mat, shiftVec = [0, 0, 0]) {
  const posed = orbFull.transform(mat).translate(shiftVec);
  const inter = wasm.Manifold.intersection(cupAsm, posed);
  const vol = inter.volume();
  inter.delete();
  posed.delete();
  return vol;
}

export function buildOrbitalCoreGeometry(wasm, params, puzzle, options = {}) {
  const runCollision = options.collisionCheck !== false;
  const R = params.orbDia * 0.5;
  const clr = params.clearance;

  const { cupAsm, cupShell, pinB, pinS, Z_CUP_BOT, R_CUP_OUT } = buildCupParts(wasm, R, clr);
  const { orbFull, northPrint, southPrint, clipPrint } = buildOrbAndSplits(wasm, params, puzzle, R);

  const cupPrintMf = cupAsm.translate([0, 0, -Z_CUP_BOT]);
  const cupShellPrintMf = cupShell.translate([0, 0, -Z_CUP_BOT]);
  const pinBPrintMf = pinB.translate([0, 0, -Z_CUP_BOT]);
  const pinSPrintMf = pinS.translate([0, 0, -Z_CUP_BOT]);

  const printCup = extractMesh(cupPrintMf);
  const printNorth = extractMesh(northPrint);
  const printSouth = extractMesh(southPrint);
  const printClip = extractMesh(clipPrint);

  const audCup = auditSlicer(wasm, cupPrintMf, printCup);
  const audNorth = auditSlicer(wasm, northPrint, printNorth);
  const audSouth = auditSlicer(wasm, southPrint, printSouth);
  const audClip = auditSlicer(wasm, clipPrint, printClip);

  // Assembled-frame meshes (sphere center at (0, 0, 0))
  const orbAsm = extractMesh(orbFull);
  const cupShellAsm = extractMesh(cupShell);
  const bigPinAsm = extractMesh(pinB);
  const smallPinAsm = extractMesh(pinS);
  const southAsmMf = southPrint.rotate([180, 0, 0]);
  const northAsm = extractMesh(northPrint);
  const southAsm = extractMesh(southAsmMf);
  const clipAsmMf = clipPrint.rotate([90, 0, 0]).translate([1.2, 2.5, 0]);
  const clipAsm = extractMesh(clipAsmMf);
  southAsmMf.delete();
  clipAsmMf.delete();

  // Build 3D spherical arc ribbon coordinates in Orb frame for X-Ray visualization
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

  // Real continuous 3D rotation collision, 28° exit slide & multi-direction / mid-turn retention checks
  let maxPathColl = 0, maxExitColl = 0;
  let startLiftBlock = 0, backwardsExitBlock = 0;
  let startUpBlock = 0, startAwayBlock = 0, minMidStepBlock = runCollision ? Infinity : 0;
  if (runCollision) {
    const awayDir = norm3([-E_X[0] * 0.3 + E_Z[0], 0, -E_X[2] * 0.3 + E_Z[2]]);
    for (let i = 0; i < puzzle.steps.length; i++) {
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        const pose = getOrbPoseAtStep(puzzle, i + t);
        const v = overlapOrb(wasm, cupAsm, orbFull, pose.mat, [0, 0, 0]);
        if (v > maxPathColl) maxPathColl = v;
      }
      for (const t of [0.25, 0.5, 0.75]) {
        const pose = getOrbPoseAtStep(puzzle, i + t);
        let b = 0;
        for (const d of [3, 6, 9]) b = Math.max(b, overlapOrb(wasm, cupAsm, orbFull, pose.mat, scale3(E_Z, d)));
        if (b < minMidStepBlock) minMidStepBlock = b;
      }
    }
    if (!Number.isFinite(minMidStepBlock)) minMidStepBlock = 0;
    const M_ex = stateMat(puzzle.exitU, puzzle.exitV);
    for (const d of [0, 2, 5, 10, 15, 22]) {
      const v = overlapOrb(wasm, cupAsm, orbFull, M_ex, scale3(E_Z, d));
      if (v > maxExitColl) maxExitColl = v;
    }
    const M_st = stateMat(puzzle.startU, puzzle.startV);
    const M_bk = stateMat(puzzle.exitV, puzzle.exitU);
    for (const d of [3, 6, 9]) {
      startLiftBlock = Math.max(startLiftBlock, overlapOrb(wasm, cupAsm, orbFull, M_st, scale3(E_Z, d)));
      startUpBlock = Math.max(startUpBlock, overlapOrb(wasm, cupAsm, orbFull, M_st, [0, 0, d]));
      startAwayBlock = Math.max(startAwayBlock, overlapOrb(wasm, cupAsm, orbFull, M_st, scale3(awayDir, d)));
    }
    for (const d of [0, 3, 6, 9]) {
      backwardsExitBlock = Math.max(backwardsExitBlock, overlapOrb(wasm, cupAsm, orbFull, M_bk, scale3(E_Z, d)));
    }
  }

  // Print Plate layout (Cup | North Dome | South Dome | Snap Clip) along X, accounting for asymmetric C-Hood
  const bbCup = cupPrintMf.boundingBox();
  const gap = 8.0;
  const wCup = bbCup.max[0] - bbCup.min[0];
  const dCup = bbCup.max[1] - bbCup.min[1];
  const cupShiftX = -(bbCup.min[0] + bbCup.max[0]) * 0.5;
  const wOrb = R * 2;
  const wClip = 14.0;
  const totalW = wCup + wOrb + wOrb + wClip + gap * 3;
  const x0 = -totalW * 0.5;
  const plateOffsets = {
    cup:   [x0 + wCup * 0.5 + cupShiftX, 0, 0],
    north: [x0 + wCup + gap + wOrb * 0.5, 0, 0],
    south: [x0 + wCup + wOrb + gap * 2 + wOrb * 0.5, 0, 0],
    clip:  [x0 + wCup + wOrb * 2 + gap * 3 + wClip * 0.5, 0, 0],
  };

  const gCup = audCup.volCm3 * 0.42 * 1.24;
  const gNorth = audNorth.volCm3 * 0.34 * 1.24;
  const gSouth = audSouth.volCm3 * 0.34 * 1.24;
  const gClip = audClip.volCm3 * 1.0 * 1.24;

  // Clean up WASM handles
  for (const m of [cupAsm, cupShell, pinB, pinS, cupPrintMf, cupShellPrintMf, pinBPrintMf, pinSPrintMf, orbFull, northPrint, southPrint, clipPrint]) {
    m.delete();
  }

  const maxOverhangDeg = Math.max(audCup.maxOverhangDeg, audNorth.maxOverhangDeg, audSouth.maxOverhangDeg, audClip.maxOverhangDeg);
  const facesOver45 = audCup.facesOver45 + audNorth.facesOver45 + audSouth.facesOver45 + audClip.facesOver45;
  const cupClipOverhangDeg = Math.max(audCup.maxOverhangDeg, audClip.maxOverhangDeg);
  const cupClipFacesOver45 = audCup.facesOver45 + audClip.facesOver45;
  const floatingIslands = audCup.floatingIslands + audNorth.floatingIslands + audSouth.floatingIslands + audClip.floatingIslands;

  return {
    R,
    rCupOut: R_CUP_OUT,
    zCupBot: Z_CUP_BOT,
    printCup,
    printNorth,
    printSouth,
    printClip,
    orbAsm,
    cupShellAsm,
    bigPinAsm,
    smallPinAsm,
    northAsm,
    southAsm,
    clipAsm,
    arcCurves,
    plateOffsets,
    audit: {
      cup:   { ...audCup, grams: gCup },
      north: { ...audNorth, grams: gNorth },
      south: { ...audSouth, grams: gSouth },
      clip:  { ...audClip, grams: gClip },
      maxOverhangDeg,
      facesOver45,
      cupClipOverhangDeg,
      cupClipFacesOver45,
      floatingIslands,
      maxPathColl,
      maxExitColl,
      startLiftBlock,
      backwardsExitBlock,
      startUpBlock,
      startAwayBlock,
      minMidStepBlock,
      totalGrams: gCup + gNorth + gSouth + gClip,
      plateWidthMm: totalW,
      plateDepthMm: Math.max(dCup, wOrb),
      fitsBed: totalW <= params.bedX && Math.max(dCup, wOrb) <= params.bedY,
    },
  };
}
