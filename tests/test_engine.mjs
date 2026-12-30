/**
 * Automated Engine & 5-Part 360° Bayonet CAD Physics Test Suite for Orbital Core Studio (v2.0.0).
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

  // --- Full 5-Part Manifold-3D Geometry, Overhangs, Islands, Bayonet Mechanics & Anti-Cheat ---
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
    const g = buildOrbitalCoreGeometry(wasm, p, pz, { collisionCheck: true, deepCheatCheck: true });
    const a = g.audit;

    const parts = [
      ["cup", a.cup, g.printCup, g.plateOffsets.cup],
      ["collar", a.collar, g.printCollar, g.plateOffsets.collar],
      ["north", a.north, g.printNorth, g.plateOffsets.north],
      ["south", a.south, g.printSouth, g.plateOffsets.south],
      ["clip", a.clip, g.printClip, g.plateOffsets.clip],
    ];
    for (const [pname, part, mesh] of parts) {
      assert.equal(part.status, "NoError", `${label}.${pname} status ${part.status}`);
      assert.equal(part.comps, 1, `${label}.${pname} comps=${part.comps}`);
      assert.equal(edgeCheck(mesh.indices).ok, true, `${label}.${pname} edgeCheck failed`);
      assert.equal(part.floatingIslands, 0, `${label}.${pname} isl=${part.floatingIslands}`);
      if (pname === "cup" || pname === "collar" || pname === "clip") {
        assert.ok(part.maxOverhangDeg <= 45.0, `${label}.${pname} overhang ${part.maxOverhangDeg.toFixed(2)} > 45.0`);
        assert.equal(part.facesOver45, 0, `${label}.${pname} facesOver45=${part.facesOver45}`);
      }
    }

    assert.equal(a.bayonetTwistColl, 0, `${label} bayonet twist coll ${a.bayonetTwistColl}`);
    assert.equal(a.bayonetLiftColl, 0, `${label} bayonet lift coll ${a.bayonetLiftColl}`);
    assert.ok(a.bayonetLockZ > 100, `${label} bayonet axial lock too weak: ${a.bayonetLockZ}`);
    assert.ok(a.bayonetStopCW > 8, `${label} CW hard stop too weak: ${a.bayonetStopCW}`);
    assert.ok(a.bayonetStopCCW > 8, `${label} CCW hard stop too weak: ${a.bayonetStopCCW}`);

    assert.equal(a.maxPathColl, 0, `${label} path collision ${a.maxPathColl}`);
    assert.equal(a.maxUnlockColl, 0, `${label} bayonet unlock collision ${a.maxUnlockColl}`);
    assert.ok(a.cageRetentionZ > 900, `${label} 360° cage retention too weak: ${a.cageRetentionZ}`);
    assert.ok(a.startTwistBlock > 4, `${label} start twist-unlock block too weak: ${a.startTwistBlock}`);
    assert.ok(a.backwardsTwistBlock > 4, `${label} backwards twist-unlock block too weak: ${a.backwardsTwistBlock}`);
    assert.equal(a.coupledCheats, 0, `${label} coupled spin+twist cheats=${a.coupledCheats}`);
    assert.ok(a.lockArrowClearanceMm >= 3.3, `${label} Lock Arrow too close to groove/seam: ${a.lockArrowClearanceMm.toFixed(2)} mm`);
    assert.ok(a.lockArrowPolarDeg <= 38, `${label} Lock Arrow outside thumb window: ${a.lockArrowPolarDeg.toFixed(1)}°`);

    assert.ok(g.cupShellAsm.verts.length > 0 && g.collarShellAsm.verts.length > 0);
    assert.ok(g.bigPinAsm.verts.length > 0 && g.smallPinAsm.verts.length > 0);
    assert.ok(g.northAsm.verts.length > 0 && g.southAsm.verts.length > 0 && g.clipAsm.verts.length > 0);
    assert.equal(a.fitsBed, true, `${label} plate ${a.plateWidthMm.toFixed(0)}x${a.plateDepthMm.toFixed(0)} exceeds 256 bed`);
    if (label === "astrolabe") {
      assert.ok(a.plateWidthMm <= 180 && a.plateDepthMm <= 180, `astrolabe plate ${a.plateWidthMm.toFixed(0)}x${a.plateDepthMm.toFixed(0)} exceeds 180 bed`);
    }

    // Verify all 5 parts on the 2-row Print Plate have zero XY bounding-box overlap
    const bbs = parts.map(([pname, , mesh, off]) => {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < mesh.verts.length; i += 3) {
        const x = mesh.verts[i] + off[0], y = mesh.verts[i + 1] + off[1];
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
      return { pname, minX, maxX, minY, maxY };
    });
    for (let i = 0; i < bbs.length; i++) {
      for (let j = i + 1; j < bbs.length; j++) {
        const A = bbs[i], B = bbs[j];
        const ovX = Math.min(A.maxX, B.maxX) - Math.max(A.minX, B.minX);
        const ovY = Math.min(A.maxY, B.maxY) - Math.max(A.minY, B.minY);
        assert.ok(ovX <= -7.0 || ovY <= -7.0, `${label} plate overlap/tight gap between ${A.pname} & ${B.pname} (ovX=${ovX.toFixed(1)}, ovY=${ovY.toFixed(1)})`);
      }
    }

    console.log(
      `   [GEOM OK] ${label.padEnd(10)} Ø${p.orbDia}mm LVL ${String(pz.turns).padEnd(2)} ` +
      `cage/clip=${a.cupCollarClipOverhangDeg.toFixed(1)}° isl=${a.floatingIslands} ` +
      `cc=${a.bayonetTwistColl.toFixed(3)}/${a.bayonetLiftColl.toFixed(3)} lkZ=${a.bayonetLockZ.toFixed(0)} ` +
      `path=${a.maxPathColl.toFixed(3)} unlk=${a.maxUnlockColl.toFixed(3)} cageZ=${a.cageRetentionZ.toFixed(0)} ` +
      `cheats=${a.coupledCheats} plate=${a.plateWidthMm.toFixed(0)}x${a.plateDepthMm.toFixed(0)} ~${a.totalGrams.toFixed(0)}g`
    );

    if (label === "astrolabe") {
      const stlCup = buildBinarySTL(g.printCup.verts, g.printCup.indices, "Base Cup");
      const stlCol = buildBinarySTL(g.printCollar.verts, g.printCollar.indices, "Bayonet Collar");
      assert.equal(stlCup.byteLength, 84 + 50 * (g.printCup.indices.length / 3));
      assert.equal(stlCol.byteLength, 84 + 50 * (g.printCollar.indices.length / 3));
      const plate = mergeMeshes([
        translateMesh(g.printCup, g.plateOffsets.cup),
        translateMesh(g.printCollar, g.plateOffsets.collar),
        translateMesh(g.printNorth, g.plateOffsets.north),
        translateMesh(g.printSouth, g.plateOffsets.south),
        translateMesh(g.printClip, g.plateOffsets.clip),
      ]);
      assert.equal(buildBinarySTL(plate.verts, plate.indices, "Plate").byteLength, 84 + 50 * (plate.indices.length / 3));
      const tmf = build3MF([
        { name: "Base Cup", verts: g.printCup.verts, indices: g.printCup.indices, colorHex: "#253244", extruder: 1, offset: [g.plateOffsets.cup[0] + 128, g.plateOffsets.cup[1] + 128, 0] },
        { name: "Bayonet Collar", verts: g.printCollar.verts, indices: g.printCollar.indices, colorHex: "#3D5675", extruder: 1, offset: [g.plateOffsets.collar[0] + 128, g.plateOffsets.collar[1] + 128, 0] },
        { name: "North Dome", verts: g.printNorth.verts, indices: g.printNorth.indices, colorHex: "#D88A56", extruder: 2, offset: [g.plateOffsets.north[0] + 128, g.plateOffsets.north[1] + 128, 0] },
        { name: "South Dome", verts: g.printSouth.verts, indices: g.printSouth.indices, colorHex: "#D88A56", extruder: 2, offset: [g.plateOffsets.south[0] + 128, g.plateOffsets.south[1] + 128, 0] },
        { name: "Snap Clip", verts: g.printClip.verts, indices: g.printClip.indices, colorHex: "#3D5675", extruder: 1, offset: [g.plateOffsets.clip[0] + 128, g.plateOffsets.clip[1] + 128, 0] },
      ], "Orbital Core Test");
      const bytes = new Uint8Array(tmf);
      assert.equal(bytes[0], 0x50);
      assert.equal(bytes[1], 0x4B);
      const text = new TextDecoder().decode(bytes);
      assert.ok(text.includes("3D/3dmodel.model") && text.includes("Bayonet Collar") && text.includes('extruder" value="2"'));
      console.log(`3. Binary STL (Cup ${stlCup.byteLength} B / Collar ${stlCol.byteLength} B) & 5-part 3MF (${tmf.byteLength} B) exporters OK`);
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
