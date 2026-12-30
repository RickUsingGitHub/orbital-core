/**
 * Orbital Core Studio — 2D Concentric Icosahedral Sphere Map & Live Pin Position Tracker.
 *
 * Projection lays out all 12 icosahedral vertices with zero overlap:
 *   - V[0] (South Pole):  center
 *   - V[1..5] (Lower):    inner pentagon (r = 0.34)
 *   - V[6..10] (Upper):   outer pentagon (r = 0.68)
 *   - V[11] (North Pole): rim marker (r = 0.93, top) with curved spokes to upper ring
 */

import { ICO_VERTS, getOrbPoseAtStep } from "./solver.js";

function nodePos2D(idx, cx, cy, R) {
  if (idx === 0) return [cx, cy];
  if (idx === 11) return [cx, cy - R * 0.92];
  const v = ICO_VERTS[idx];
  const ang = Math.atan2(v[1], v[0]);
  const r = idx <= 5 ? R * 0.34 : R * 0.66;
  return [cx + Math.cos(ang) * r, cy - Math.sin(ang) * r];
}

export function drawSphereMapOnContext(ctx, x, y, w, h, puzzle, stepFloat = 0, darkTheme = true) {
  if (!puzzle) return;
  const cx = x + w * 0.5;
  const cy = y + h * 0.5 + 4;
  const R = Math.min(w, h) * 0.44;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Concentric latitude guide rings
  ctx.strokeStyle = darkTheme ? "rgba(94,122,156,0.22)" : "rgba(100,116,139,0.28)";
  ctx.lineWidth = 1.2;
  for (const rf of [0.34, 0.66, 0.92]) {
    ctx.beginPath(); ctx.arc(cx, cy, R * rf, 0, Math.PI * 2); ctx.stroke();
  }

  // Draw curved 72° bowed arcs slightly bent away from center vertex
  for (const a of puzzle.arcs) {
    const [ax, ay] = nodePos2D(a.a, cx, cy, R);
    const [bx, by] = nodePos2D(a.b, cx, cy, R);
    const [ccx, ccy] = nodePos2D(a.center, cx, cy, R);
    const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5;
    let dx = mx - ccx, dy = my - ccy;
    const dl = Math.hypot(dx, dy) || 1;
    dx /= dl; dy /= dl;
    const bend = a.a === 11 || a.b === 11 ? 16 : 11;
    const qx = mx + dx * bend, qy = my + dy * bend;

    ctx.strokeStyle = a.width === "W"
      ? (darkTheme ? "#F472B6" : "#BE185D")
      : (darkTheme ? "#2DD4BF" : "#0F766E");
    ctx.lineWidth = a.width === "W" ? 5.2 : 2.8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(qx, qy, bx, by);
    ctx.stroke();
  }

  // Draw all 12 icosahedral vertex dots
  for (let i = 0; i < 12; i++) {
    const [px, py] = nodePos2D(i, cx, cy, R);
    ctx.fillStyle = darkTheme ? "#1E293B" : "#CBD5E1";
    ctx.strokeStyle = darkTheme ? "#64748B" : "#475569";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(px, py, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // Start pair (dashed green rings)
  const [suX, suY] = nodePos2D(puzzle.startU, cx, cy, R);
  const [svX, svY] = nodePos2D(puzzle.startV, cx, cy, R);
  ctx.save();
  ctx.strokeStyle = "#3DD68C";
  ctx.lineWidth = 2.2;
  ctx.setLineDash([4, 3]);
  ctx.beginPath(); ctx.arc(suX, suY, 10, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(svX, svY, 8, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();

  // Exit pair (gold / teal rings)
  const [euX, euY] = nodePos2D(puzzle.exitU, cx, cy, R);
  const [evX, evY] = nodePos2D(puzzle.exitV, cx, cy, R);
  ctx.strokeStyle = "#F5BE58";
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(euX, euY, 11, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = "#38E8D0";
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(evX, evY, 8.5, 0, Math.PI * 2); ctx.stroke();

  // Live pin positions at current step
  const pose = getOrbPoseAtStep(puzzle, stepFloat);
  const [puX, puY] = nodePos2D(pose.u, cx, cy, R);
  const [pvX, pvY] = nodePos2D(pose.v, cx, cy, R);
  ctx.strokeStyle = darkTheme ? "rgba(255,255,255,0.85)" : "#0F172A";
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(puX, puY); ctx.lineTo(pvX, pvY); ctx.stroke();

  ctx.fillStyle = "#F5BE58";
  ctx.strokeStyle = "#0B0E17";
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(puX, puY, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  ctx.fillStyle = "#38E8D0";
  ctx.beginPath(); ctx.arc(pvX, pvY, 5.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  ctx.restore();
}

export class SphereMapView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.puzzle = null;
    this.step = 0;
  }

  setData(puzzle) {
    this.puzzle = puzzle;
    this.draw();
  }

  setStep(s) {
    this.step = s;
    this.draw();
  }

  draw() {
    const w = this.canvas.width, h = this.canvas.height;
    this.ctx.clearRect(0, 0, w, h);
    this.ctx.fillStyle = "#0C101A";
    this.ctx.fillRect(0, 0, w, h);
    drawSphereMapOnContext(this.ctx, 8, 8, w - 16, h - 16, this.puzzle, this.step, true);
  }
}
