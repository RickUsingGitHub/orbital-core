/**
 * Automated Engine & 4-Part CAD Physics Test Suite for Orbital Core Studio.
 * Run: node tests/test_engine.mjs
 */

import assert from "node:assert/strict";
import Module from "../vendor/manifold.js";
import { DEFAULT_PARAMS, clampParams, paramsFromHash, paramsToHash, parseDesign, serializeDesign } from "../js/params.js";
import {
  ICO_ADJ, arcIdKey, estimateLevelRange, evolvePuzzle, rebuildFromRawPuzzle, searchPuzzleForMinLevel,
} from "../js/solver.js";
import { buildOrbitalCoreGeometry } from "../js/geometry.js";
import { build3MF, buildBinarySTL, edgeCheck, mergeMeshes, translateMesh } from "../js/exporters.js";

function checkNoOrphans(pz, label) {
  const arcMap = new Map(pz.arcs.map((a) => [arcIdKey(a.center, a.a, a.b), a]));
  const used = new Set();
  for (const [u, v] of pz.reachableStates) {
    const uR = ICO_ADJ[u], iV = uR.indexOf(v);
    for (const dir of [-1, 1]) {
      const v2 = uR[(iV + dir + 5) % 5];
      const k = arcIdKey(u, v, v2);
      if (arcMap.has(k)) used.add(k);
    }
    const vR = ICO_ADJ[v], iU = vR.indexOf(u);
    for (const dir of [-1, 1]) {
      const u2 = vR[(iU + dir + 5) % 5];
      const k = arcIdKey(v, u, u2);
      const a = arcMap.get(k);
      if (a && a.width === "W") used.add(k);
    }
  }
  for (const a of pz.arcs) {
    assert.ok(used.has(arcIdKey(a.center, a.a, a.b)), `${label} orphan arc c=${a.center} ${a.a}-${a.b}`);
  }
}

async function main() {
  const wasm = await Module();
  wasm.setup();
  console.log("1. Manifold-3D WASM initialized OK");

  // --- Evolution across both modes, invariants, zero orphans & determinism ---
  for (const [mode, seed, maxDegCap] of [["classic", 108, 3], ["classic", 2026, 3], ["labyrinth", 505, 4], ["labyrinth", 888, 4]]) {
    const t0 = performance.now();
    const pz = evolvePuzzle({ mode, seed });
    const dt = performance.now() - t0;
    assert.ok(pz.turns >= 12, `${mode} too shallow: ${pz.turns}`);
    assert.equal(pz.exitVIsNarrow, true, `${mode} exitV must be strictly Narrow`);
    assert.ok(pz.maxDeg <= maxDegCap, `${mode} maxDeg ${pz.maxDeg} > ${maxDegCap}`);
    assert.ok(pz.startU !== pz.exitU && pz.startV !== pz.exitV, `${mode} start too close to exit`);
    checkNoOrphans(pz, `${mode}:${seed}`);
    console.log(`   evolve ${mode.padEnd(9)} seed=${String(seed).padEnd(4)}: LVL ${pz.turns} (${pz.nSpin}S/${pz.nTilt}T, ${pz.deadEnds} dead, ${pz.reachable}/60 states) (${dt.toFixed(1)} ms)`);
  }
  for (const mode of ["classic", "labyrinth"]) {
    for (const seed of [11, 42, 77, 1337, 4242, 9999, 12345, 54321]) {
      checkNoOrphans(evolvePuzzle({ mode, seed }), `${mode}:${seed}`);
    }
  }
  const d1 = evolvePuzzle({ mode: "classic", seed: 777 });
  const d2 = evolvePuzzle({ mode: "classic", seed: 777 });
  assert.deepEqual(d1.moves, d2.moves, "evolution must be deterministic");
  console.log("2. Icosahedral A5 evolution, zero-orphan invariants & determinism OK");

  // --- Full 4-Part Manifold-3D Geometry, Overhangs, Islands, 3D Rotation Collision & Z-Lock ---
  const configs = [
    ["pocket",    { ...DEFAULT_PARAMS, mode: "classic",   orbDia: 44.0, clearance: 0.30, clipFit: 0.18, seed: 108 }],
    ["astrolabe", { ...DEFAULT_PARAMS, mode: "classic",   orbDia: 48.0, clearance: 0.30, clipFit: 0.18, seed: 2026 }],
    ["labyrinth", { ...DEFAULT_PARAMS, mode: "labyrinth", orbDia: 50.0, clearance: 0.30, clipFit: 0.18, seed: 505 }],
    ["tight_024", { ...DEFAULT_PARAMS, mode: "classic",   orbDia: 48.0, clearance: 0.24, clipFit: 0.14, seed: 2026 }],
    ["loose_038", { ...DEFAULT_PARAMS, mode: "classic",   orbDia: 52.0, clearance: 0.38, clipFit: 0.24, seed: 2026 }],
  ];

  for (const [label, raw] of configs) {
    const p = clampParams(raw);
    const pz = evolvePuzzle(p);
    const g = buildOrbitalCoreGeometry(wasm, p, pz, { collisionCheck: true });
    const a = g.audit;

    for (const [pname, part, mesh] of [
      ["cup", a.cup, g.printCup],
      ["north", a.north, g.printNorth],
      ["south", a.south, g.printSouth],
      ["clip", a.clip, g.printClip],
    ]) {
      assert.equal(part.status, "NoError", `${label}.${pname} status ${part.status}`);
      assert.equal(part.comps, 1, `${label}.${pname} comps=${part.comps}`);
      assert.equal(edgeCheck(mesh.indices).ok, true, `${label}.${pname} edgeCheck failed`);
      assert.equal(part.floatingIslands, 0, `${label}.${pname} isl=${part.floatingIslands}`);
      if (pname === "cup" || pname === "clip") {
        assert.ok(part.maxOverhangDeg <= 45.0, `${label}.${pname} overhang ${part.maxOverhangDeg.toFixed(2)} > 45.0`);
        assert.equal(part.facesOver45, 0, `${label}.${pname} facesOver45=${part.facesOver45}`);
      }
    }

    assert.equal(a.maxPathColl, 0, `${label} path collision ${a.maxPathColl}`);
    assert.equal(a.maxExitColl, 0, `${label} exit slide collision ${a.maxExitColl}`);
    assert.ok(a.startLiftBlock > 8.0, `${label} start +E_Z lock too weak: ${a.startLiftBlock}`);
    assert.ok(a.backwardsExitBlock > 8.0, `${label} backwards exit not blocked: ${a.backwardsExitBlock}`);
    assert.ok(a.minMidStepBlock > 4.0, `${label} mid-turn retention too weak: ${a.minMidStepBlock}`);
    assert.ok(a.startUpBlock > 150.0, `${label} straight-up C-Hood lock too weak: ${a.startUpBlock}`);
    assert.ok(a.startAwayBlock > 60.0, `${label} away-from-Pin-S C-Hood lock too weak: ${a.startAwayBlock}`);
    assert.ok(g.cupShellAsm.verts.length > 0 && g.bigPinAsm.verts.length > 0 && g.smallPinAsm.verts.length > 0);
    assert.ok(g.northAsm.verts.length > 0 && g.southAsm.verts.length > 0 && g.clipAsm.verts.length > 0);

    // Verify asymmetric C-Hood Cup and North Dome have >= 7.5 mm gap on the Print Plate
    let cupMaxX = -Infinity, northMinX = Infinity;
    for (let i = 0; i < g.printCup.verts.length; i += 3) {
      cupMaxX = Math.max(cupMaxX, g.printCup.verts[i] + g.plateOffsets.cup[0]);
    }
    for (let i = 0; i < g.printNorth.verts.length; i += 3) {
      northMinX = Math.min(northMinX, g.printNorth.verts[i] + g.plateOffsets.north[0]);
    }
    const cupNorthGap = northMinX - cupMaxX;
    assert.ok(cupNorthGap >= 7.5, `${label} Cup-to-North plate gap too small: ${cupNorthGap.toFixed(2)} mm`);

    console.log(
      `   [GEOM OK] ${label.padEnd(10)} Ø${p.orbDia}mm LVL ${String(pz.turns).padEnd(2)} ` +
      `cup/clip=${a.cupClipOverhangDeg.toFixed(1)}° N/S=${a.north.maxOverhangDeg.toFixed(1)}/${a.south.maxOverhangDeg.toFixed(1)}° ` +
      `isl=${a.floatingIslands} coll=${a.maxPathColl.toFixed(4)} ` +
      `lock=${a.startLiftBlock.toFixed(1)}/${a.backwardsExitBlock.toFixed(1)} mid=${a.minMidStepBlock.toFixed(1)} ` +
      `hood=${a.startUpBlock.toFixed(0)}/${a.startAwayBlock.toFixed(0)} mm³ gap=${cupNorthGap.toFixed(1)} ~${a.totalGrams.toFixed(0)}g`
    );

    if (label === "astrolabe") {
      const stlCup = buildBinarySTL(g.printCup.verts, g.printCup.indices, "Cup");
      assert.equal(stlCup.byteLength, 84 + 50 * (g.printCup.indices.length / 3));
      const plate = mergeMeshes([
        translateMesh(g.printCup, g.plateOffsets.cup),
        translateMesh(g.printNorth, g.plateOffsets.north),
        translateMesh(g.printSouth, g.plateOffsets.south),
        translateMesh(g.printClip, g.plateOffsets.clip),
      ]);
      assert.equal(buildBinarySTL(plate.verts, plate.indices, "Plate").byteLength, 84 + 50 * (plate.indices.length / 3));
      const tmf = build3MF([
        { name: "Cup", verts: g.printCup.verts, indices: g.printCup.indices, colorHex: "#2E3B4E", extruder: 1, offset: [g.plateOffsets.cup[0] + 128, 128, 0] },
        { name: "North Dome", verts: g.printNorth.verts, indices: g.printNorth.indices, colorHex: "#D88A56", extruder: 2, offset: [g.plateOffsets.north[0] + 128, 128, 0] },
        { name: "South Dome", verts: g.printSouth.verts, indices: g.printSouth.indices, colorHex: "#D88A56", extruder: 2, offset: [g.plateOffsets.south[0] + 128, 128, 0] },
        { name: "Snap Clip", verts: g.printClip.verts, indices: g.printClip.indices, colorHex: "#2E3B4E", extruder: 1, offset: [g.plateOffsets.clip[0] + 128, 128, 0] },
      ], "Orbital Core Test");
      const bytes = new Uint8Array(tmf);
      assert.equal(bytes[0], 0x50);
      assert.equal(bytes[1], 0x4B);
      const text = new TextDecoder().decode(bytes);
      assert.ok(text.includes("3D/3dmodel.model") && text.includes('extruder" value="2"'));
      console.log(`3. Binary STL (${stlCup.byteLength} B) & 4-part 3MF (${tmf.byteLength} B) exporters OK`);
    }
  }

  // --- URL Hash, JSON Round-Trip & Min LVL Search ---
  const customP = clampParams({ ...DEFAULT_PARAMS, mode: "labyrinth", orbDia: 52.0, clearance: 0.34, clipFit: 0.22, seed: 999, minLevel: 30, name: "my_orb" });
  assert.deepEqual(paramsFromHash(paramsToHash(customP)), customP);

  const pz0 = evolvePuzzle(DEFAULT_PARAMS);
  const rebuilt = rebuildFromRawPuzzle(parseDesign(serializeDesign(DEFAULT_PARAMS, pz0)).rawPuzzle);
  assert.equal(rebuilt.turns, pz0.turns);
  assert.deepEqual(rebuilt.moves, pz0.moves);

  for (const mode of ["classic", "labyrinth"]) {
    const r = estimateLevelRange({ mode });
    assert.ok(r.typicalLo <= r.typicalHi && r.typicalHi <= r.reliableMax && r.reliableMax <= r.maxAchievable);
  }
  const hit = await searchPuzzleForMinLevel({ mode: "labyrinth", seed: 1 }, { minLevel: 34, maxAttempts: 40 });
  assert.equal(hit.metTarget, true);
  assert.ok(hit.puzzle.turns >= 34);
  assert.deepEqual(evolvePuzzle({ mode: "labyrinth", seed: hit.seed }).moves, hit.puzzle.moves);

  console.log(`4. Hash, JSON, level ranges & Min LVL retry OK (hit LVL ${hit.puzzle.turns} in ${hit.attempts} tries)`);
  console.log("\nALL ORBITAL CORE ENGINE TESTS PASSED");
}

main().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
