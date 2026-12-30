/**
 * Orbital Core Studio — Celestial Orrery Three.js PBR Viewport.
 *
 * Views:
 *   - assembled: Orb tumbling smoothly inside the 2-part 360° Bayonet Cage
 *                (X-Ray fades only Cup & Collar shells, keeping brass/teal pins 100% solid opaque!)
 *   - cage:      Explodes Base Cup and twist-off Bayonet Collar (+55°, +20 mm) to inspect lugs & pins
 *   - split:     Exploded glue-free Snap Clip view (North +14 mm, South -14 mm, Clip centered)
 *   - plate:     All 5 parts flat on the build plate (2 compact rows)
 *   - orb:       Carved Orb with glowing spherical paths on its own
 */

import * as THREE from "three";
import { OrbitControls } from "../vendor/OrbitControls.js";
import { BAYONET_TWIST_DEG, getOrbPoseAtStep } from "./solver.js";

const COLOR_CUP = 0x253244;
const EDGE_CUP = 0x567194;
const COLOR_COLLAR = 0x3D5675;
const EDGE_COLLAR = 0x7BA4D1;
const COLOR_ORB = 0xD88A56;
const EDGE_ORB = 0x5E3016;
const COLOR_CLIP = 0x3C6E91;
const EDGE_CLIP = 0x8BC3E8;

function buildCreasedGeometry(verts, indices, creaseDeg = 28) {
  const nTris = (indices.length / 3) | 0;
  const fNx = new Float32Array(nTris);
  const fNy = new Float32Array(nTris);
  const fNz = new Float32Array(nTris);
  const nVerts = (verts.length / 3) | 0;
  const vertTris = Array.from({ length: nVerts }, () => []);

  for (let t = 0; t < nTris; t++) {
    const a = indices[t * 3], b = indices[t * 3 + 1], c = indices[t * 3 + 2];
    const ax = verts[b * 3] - verts[a * 3], ay = verts[b * 3 + 1] - verts[a * 3 + 1], az = verts[b * 3 + 2] - verts[a * 3 + 2];
    const bx = verts[c * 3] - verts[a * 3], by = verts[c * 3 + 1] - verts[a * 3 + 1], bz = verts[c * 3 + 2] - verts[a * 3 + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz) || 1;
    fNx[t] = nx / len; fNy[t] = ny / len; fNz[t] = nz / len;
    vertTris[a].push(t); vertTris[b].push(t); vertTris[c].push(t);
  }

  const cosThresh = Math.cos((creaseDeg * Math.PI) / 180);
  const posOut = new Float32Array(nTris * 9);
  const norOut = new Float32Array(nTris * 9);

  for (let t = 0; t < nTris; t++) {
    const nx0 = fNx[t], ny0 = fNy[t], nz0 = fNz[t];
    for (let k = 0; k < 3; k++) {
      const vi = indices[t * 3 + k];
      const o = t * 9 + k * 3;
      posOut[o] = verts[vi * 3]; posOut[o + 1] = verts[vi * 3 + 1]; posOut[o + 2] = verts[vi * 3 + 2];
      let sx = 0, sy = 0, sz = 0;
      const list = vertTris[vi];
      for (let j = 0; j < list.length; j++) {
        const tj = list[j];
        if (nx0 * fNx[tj] + ny0 * fNy[tj] + nz0 * fNz[tj] >= cosThresh) {
          sx += fNx[tj]; sy += fNy[tj]; sz += fNz[tj];
        }
      }
      const sl = Math.hypot(sx, sy, sz) || 1;
      norOut[o] = sx / sl; norOut[o + 1] = sy / sl; norOut[o + 2] = sz / sl;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(posOut, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(norOut, 3));
  return geo;
}

export class StudioViewer {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.5, 1600);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(60, -110, 88);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 0, 0);

    const hemi = new THREE.HemisphereLight(0xDCEBFF, 0x262C3D, 1.05);
    hemi.position.set(0, 0, 220);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xFFF1DA, 1.95);
    key.position.set(120, -100, 190);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0x9FD2FF, 0.95);
    fill.position.set(-150, 80, 90);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xF5B582, 0.72);
    rim.position.set(-20, 160, -80);
    this.scene.add(rim);

    this.bedGroup = new THREE.Group();
    this.scene.add(this.bedGroup);
    this._buildBedGrid(256, 256);

    this.modelGroup = new THREE.Group();
    this.scene.add(this.modelGroup);

    this.meshes = {};
    this.geomData = null;
    this.puzzle = null;
    this.viewMode = "assembled";
    this.xray = false;
    this.showEdges = true;
    this.solveStep = 0;

    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);
    this.resize();

    const loop = () => {
      this._rafId = requestAnimationFrame(loop);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  _buildBedGrid(bx, by) {
    const pts = [];
    const hx = bx * 0.5, hy = by * 0.5;
    for (let x = -hx; x <= hx + 0.01; x += 16) pts.push(x, -hy, -0.05, x, hy, -0.05);
    for (let y = -hy; y <= hy + 0.01; y += 16) pts.push(-hx, y, -0.05, hx, y, -0.05);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    this.bedGroup.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x263142, transparent: true, opacity: 0.6 })));
  }

  _makePart(meshData, colorHex, edgeHex, metalness = 0.25) {
    const geo = buildCreasedGeometry(meshData.verts, meshData.indices, 28);
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.36,
      metalness,
      side: THREE.FrontSide,
    });
    const mesh = new THREE.Mesh(geo, mat);

    const idxGeo = new THREE.BufferGeometry();
    idxGeo.setAttribute("position", new THREE.BufferAttribute(meshData.verts, 3));
    idxGeo.setIndex(new THREE.BufferAttribute(meshData.indices, 1));
    const edgesGeo = new THREE.EdgesGeometry(idxGeo, 25);
    idxGeo.dispose();

    const edgesMat = new THREE.LineBasicMaterial({ color: edgeHex, transparent: true, opacity: 0.5 });
    const edges = new THREE.LineSegments(edgesGeo, edgesMat);
    edges.visible = this.showEdges;

    const grp = new THREE.Group();
    grp.add(mesh);
    grp.add(edges);
    grp.userData = { mesh, edges, mat, edgesMat };
    return grp;
  }

  _makeArcOverlay(gd) {
    const grp = new THREE.Group();
    for (const seg of gd.arcCurves) {
      const col = seg.width === "W" ? 0xF472B6 : 0x2DD4BF;
      const curve = new THREE.CatmullRomCurve3(seg.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
      grp.add(new THREE.Mesh(
        new THREE.TubeGeometry(curve, 12, 0.36, 8, false),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.78 })
      ));
    }
    return grp;
  }

  _disposeGroup(grp) {
    grp.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }

  setGeometry(geomData, puzzle) {
    this.geomData = geomData;
    this.puzzle = puzzle;
    while (this.modelGroup.children.length) {
      const c = this.modelGroup.children.pop();
      this._disposeGroup(c);
    }

    const orbGroup = new THREE.Group();
    const orbBody = this._makePart(geomData.orbAsm, COLOR_ORB, EDGE_ORB, 0.34);
    const arcOv = this._makeArcOverlay(geomData);
    orbGroup.add(orbBody);
    orbGroup.add(arcOv);
    orbGroup.userData = { parts: [orbBody], arcOv };
    orbGroup.matrixAutoUpdate = false;

    const cupAsmGroup = new THREE.Group();
    const cupShellAsm = this._makePart(geomData.cupShellAsm, COLOR_CUP, EDGE_CUP, 0.24);
    const bigPin = this._makePart(geomData.bigPinAsm, 0xF5BE58, 0x7A4E0A, 0.35);
    cupAsmGroup.add(cupShellAsm);
    cupAsmGroup.add(bigPin);
    cupAsmGroup.userData = { parts: [cupShellAsm, bigPin], shell: cupShellAsm };

    const collarAsmGroup = new THREE.Group();
    const collarShellAsm = this._makePart(geomData.collarShellAsm, COLOR_COLLAR, EDGE_COLLAR, 0.28);
    const smallPin = this._makePart(geomData.smallPinAsm, 0x38E8D0, 0x0B5C52, 0.30);
    collarAsmGroup.add(collarShellAsm);
    collarAsmGroup.add(smallPin);
    collarAsmGroup.userData = { parts: [collarShellAsm, smallPin], shell: collarShellAsm };

    this.meshes = {
      cupPrint: this._makePart(geomData.printCup, COLOR_CUP, EDGE_CUP, 0.24),
      collarPrint: this._makePart(geomData.printCollar, COLOR_COLLAR, EDGE_COLLAR, 0.28),
      northPrint: this._makePart(geomData.printNorth, COLOR_ORB, EDGE_ORB, 0.34),
      southPrint: this._makePart(geomData.printSouth, COLOR_ORB, EDGE_ORB, 0.34),
      clipPrint: this._makePart(geomData.printClip, COLOR_CLIP, EDGE_CLIP, 0.25),

      cupAsmGroup,
      collarAsmGroup,
      orbAsmGroup: orbGroup,

      northAsm: this._makePart(geomData.northAsm, COLOR_ORB, EDGE_ORB, 0.34),
      southAsm: this._makePart(geomData.southAsm, COLOR_ORB, EDGE_ORB, 0.34),
      clipAsm: this._makePart(geomData.clipAsm, COLOR_CLIP, EDGE_CLIP, 0.25),
    };

    for (const grp of Object.values(this.meshes)) this.modelGroup.add(grp);
    this.applyState();
  }

  setViewMode(mode, refit = true) {
    this.viewMode = mode;
    this.applyState();
    if (refit) this.fitView(true);
  }

  setXray(on) { this.xray = !!on; this.applyState(); }
  setEdges(on) { this.showEdges = !!on; this.applyState(); }
  setSolveStep(s) { this.solveStep = s; this.applyState(); }

  applyState() {
    if (!this.geomData || !this.puzzle) return;
    const ms = this.meshes;
    const gd = this.geomData;
    const zShift = -gd.zCupBot;

    for (const g of Object.values(ms)) {
      g.visible = false;
      if (g.matrixAutoUpdate) {
        g.position.set(0, 0, 0);
        g.rotation.set(0, 0, 0);
      } else {
        g.matrix.identity();
        g.matrixWorldNeedsUpdate = true;
      }
      if (g.userData.edges) g.userData.edges.visible = this.showEdges;
      if (g.userData.parts) {
        for (const p of g.userData.parts) if (p.userData.edges) p.userData.edges.visible = this.showEdges;
      }
    }

    const setOp = (g, op) => {
      g.userData.mat.transparent = op < 1;
      g.userData.mat.opacity = op;
      g.userData.mat.depthWrite = op >= 1;
      g.userData.edgesMat.opacity = op < 1 ? 0.16 : 0.50;
      g.userData.mat.needsUpdate = true;
    };

    const poseOrb = (stepFloat, zBase = zShift) => {
      const pose = getOrbPoseAtStep(this.puzzle, stepFloat);
      const m4 = new THREE.Matrix4().fromArray(pose.mat);
      const tr = new THREE.Matrix4().makeTranslation(0, 0, zBase);
      ms.orbAsmGroup.matrix.multiplyMatrices(tr, m4);
      ms.orbAsmGroup.matrixWorldNeedsUpdate = true;
      return pose;
    };

    const m = this.viewMode;
    this.bedGroup.visible = m !== "split";

    if (m === "assembled") {
      const pose = poseOrb(this.solveStep, zShift);
      ms.cupAsmGroup.visible = true;
      ms.cupAsmGroup.position.set(0, 0, zShift);
      setOp(ms.cupAsmGroup.userData.shell, this.xray ? 0.14 : 1.0);

      ms.collarAsmGroup.visible = true;
      ms.collarAsmGroup.position.set(0, 0, zShift + (pose.collarLiftZ || 0));
      ms.collarAsmGroup.rotation.set(0, 0, THREE.MathUtils.degToRad(pose.collarRotDeg || 0));
      setOp(ms.collarAsmGroup.userData.shell, this.xray ? 0.16 : 1.0);

      ms.orbAsmGroup.visible = true;
      ms.orbAsmGroup.userData.arcOv.visible = this.xray;
      setOp(ms.orbAsmGroup.userData.parts[0], this.xray ? 0.78 : 1.0);
    } else if (m === "cage") {
      ms.cupAsmGroup.visible = true;
      ms.cupAsmGroup.position.set(0, 0, zShift);
      setOp(ms.cupAsmGroup.userData.shell, this.xray ? 0.28 : 1.0);

      ms.collarAsmGroup.visible = true;
      ms.collarAsmGroup.position.set(0, 0, zShift + 20.0);
      ms.collarAsmGroup.rotation.set(0, 0, THREE.MathUtils.degToRad(BAYONET_TWIST_DEG));
      setOp(ms.collarAsmGroup.userData.shell, this.xray ? 0.28 : 1.0);
    } else if (m === "split") {
      ms.northAsm.visible = true;
      ms.northAsm.position.set(0, 0, 14.0);
      ms.southAsm.visible = true;
      ms.southAsm.position.set(0, 0, -14.0);
      ms.clipAsm.visible = true;
      ms.clipAsm.position.set(0, 0, 0);
      setOp(ms.northAsm, this.xray ? 0.40 : 1.0);
      setOp(ms.southAsm, this.xray ? 0.40 : 1.0);
      setOp(ms.clipAsm, 1.0);
    } else if (m === "plate") {
      ms.cupPrint.visible = true;
      ms.collarPrint.visible = true;
      ms.northPrint.visible = true;
      ms.southPrint.visible = true;
      ms.clipPrint.visible = true;
      ms.cupPrint.position.set(...gd.plateOffsets.cup);
      ms.collarPrint.position.set(...gd.plateOffsets.collar);
      ms.northPrint.position.set(...gd.plateOffsets.north);
      ms.southPrint.position.set(...gd.plateOffsets.south);
      ms.clipPrint.position.set(...gd.plateOffsets.clip);
      setOp(ms.cupPrint, 1.0);
      setOp(ms.collarPrint, 1.0);
      setOp(ms.northPrint, 1.0);
      setOp(ms.southPrint, 1.0);
      setOp(ms.clipPrint, 1.0);
    } else if (m === "orb") {
      ms.orbAsmGroup.visible = true;
      ms.orbAsmGroup.userData.arcOv.visible = this.xray;
      setOp(ms.orbAsmGroup.userData.parts[0], 1.0);
      poseOrb(this.solveStep, zShift);
    }
  }

  fitView(resetAngles = false) {
    const box = new THREE.Box3();
    for (const g of Object.values(this.meshes)) {
      if (g.visible) box.expandByObject(g);
    }
    if (box.isEmpty()) return;
    const ctr = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(ctr);
    box.getSize(size);
    const radius = Math.max(size.length() * 0.5, 28);
    const dist = (radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov * 0.5))) * 1.18;

    this.controls.target.copy(ctr);
    if (resetAngles) {
      let dir;
      if (this.viewMode === "plate") dir = new THREE.Vector3(0.05, -0.78, 1.05).normalize();
      else if (this.viewMode === "split") dir = new THREE.Vector3(0.55, -0.96, 0.58).normalize();
      else if (this.viewMode === "cage") dir = new THREE.Vector3(0.62, -0.96, 0.58).normalize();
      else if (this.viewMode === "orb") dir = new THREE.Vector3(0.65, -0.85, 0.55).normalize();
      else dir = new THREE.Vector3(0.58, -0.92, 0.62).normalize();
      this.camera.position.copy(ctr).addScaledVector(dir, dist);
    } else {
      const dir = this.camera.position.clone().sub(ctr).normalize();
      this.camera.position.copy(ctr).addScaledVector(dir, dist);
    }
    this.controls.update();
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }
}
