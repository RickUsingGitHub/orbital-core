/**
 * Orbital Core Studio — Zero-Dependency Exporters:
 *   - Binary STL (exact 84 + 50 * nTris bytes)
 *   - Multi-Object 4-Part 2-Color 3MF Plate (STORE ZIP + CRC32)
 *   - Printable Quarter-Fold "No-Peeking" Solution Card PNG (A4)
 */

export function translateMesh(mesh, offset) {
  const out = new Float32Array(mesh.verts.length);
  const ox = offset[0], oy = offset[1], oz = offset[2];
  for (let i = 0; i < mesh.verts.length; i += 3) {
    out[i] = mesh.verts[i] + ox;
    out[i + 1] = mesh.verts[i + 1] + oy;
    out[i + 2] = mesh.verts[i + 2] + oz;
  }
  return { verts: out, indices: mesh.indices };
}

export function mergeMeshes(items) {
  let vLen = 0, iLen = 0;
  for (const m of items) { vLen += m.verts.length; iLen += m.indices.length; }
  const verts = new Float32Array(vLen);
  const indices = new Uint32Array(iLen);
  let vOff = 0, iOff = 0, vBase = 0;
  for (const m of items) {
    verts.set(m.verts, vOff);
    for (let k = 0; k < m.indices.length; k++) indices[iOff + k] = m.indices[k] + vBase;
    vOff += m.verts.length;
    iOff += m.indices.length;
    vBase += (m.verts.length / 3) | 0;
  }
  return { verts, indices };
}

export function buildBinarySTL(verts, indices, headerText = "Orbital Core Studio") {
  const nTris = (indices.length / 3) | 0;
  const buf = new ArrayBuffer(84 + nTris * 50);
  const view = new DataView(buf);
  const enc = new TextEncoder().encode(headerText.slice(0, 80));
  new Uint8Array(buf, 0, Math.min(80, enc.length)).set(enc.subarray(0, 80));
  view.setUint32(80, nTris, true);

  let pos = 84;
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3, i1 = indices[i + 1] * 3, i2 = indices[i + 2] * 3;
    const x0 = verts[i0], y0 = verts[i0 + 1], z0 = verts[i0 + 2];
    const x1 = verts[i1], y1 = verts[i1 + 1], z1 = verts[i1 + 2];
    const x2 = verts[i2], y2 = verts[i2 + 1], z2 = verts[i2 + 2];
    const ax = x1 - x0, ay = y1 - y0, az = z1 - z0;
    const bx = x2 - x0, by = y2 - y0, bz = z2 - z0;
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz) || 1;
    view.setFloat32(pos, nx / len, true);
    view.setFloat32(pos + 4, ny / len, true);
    view.setFloat32(pos + 8, nz / len, true);
    view.setFloat32(pos + 12, x0, true);
    view.setFloat32(pos + 16, y0, true);
    view.setFloat32(pos + 20, z0, true);
    view.setFloat32(pos + 24, x1, true);
    view.setFloat32(pos + 28, y1, true);
    view.setFloat32(pos + 32, z1, true);
    view.setFloat32(pos + 36, x2, true);
    view.setFloat32(pos + 40, y2, true);
    view.setFloat32(pos + 44, z2, true);
    view.setUint16(pos + 48, 0, true);
    pos += 50;
  }
  return buf;
}

export function edgeCheck(indices) {
  const directed = new Set();
  const nTris = (indices.length / 3) | 0;
  for (let i = 0; i < nTris; i++) {
    const a = indices[i * 3], b = indices[i * 3 + 1], c = indices[i * 3 + 2];
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const k = u * 1048576 + v;
      if (directed.has(k)) return { ok: false, reason: `duplicate edge ${u}->${v}` };
      directed.add(k);
    }
  }
  for (const k of directed) {
    const u = Math.floor(k / 1048576);
    const v = k - u * 1048576;
    if (!directed.has(v * 1048576 + u)) return { ok: false, reason: `boundary edge ${u}->${v}` };
  }
  return { ok: true, reason: "closed, oriented 2-manifold" };
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function buildStoreZip(files) {
  const enc = new TextEncoder();
  const entries = files.map((f) => {
    const nameBytes = enc.encode(f.name);
    const data = typeof f.data === "string" ? enc.encode(f.data) : f.data;
    return { nameBytes, data, crc: crc32(data) };
  });

  let localSize = 0, cdSize = 0;
  for (const e of entries) {
    localSize += 30 + e.nameBytes.length + e.data.length;
    cdSize += 46 + e.nameBytes.length;
  }
  const buf = new ArrayBuffer(localSize + cdSize + 22);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);
  let off = 0;
  const offsets = [];

  for (const e of entries) {
    offsets.push(off);
    view.setUint32(off, 0x04034b50, true);
    view.setUint16(off + 4, 20, true);
    view.setUint32(off + 14, e.crc, true);
    view.setUint32(off + 18, e.data.length, true);
    view.setUint32(off + 22, e.data.length, true);
    view.setUint16(off + 26, e.nameBytes.length, true);
    out.set(e.nameBytes, off + 30);
    out.set(e.data, off + 30 + e.nameBytes.length);
    off += 30 + e.nameBytes.length + e.data.length;
  }

  const cdStart = off;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    view.setUint32(off, 0x02014b50, true);
    view.setUint16(off + 4, 20, true);
    view.setUint16(off + 6, 20, true);
    view.setUint32(off + 16, e.crc, true);
    view.setUint32(off + 20, e.data.length, true);
    view.setUint32(off + 24, e.data.length, true);
    view.setUint16(off + 28, e.nameBytes.length, true);
    view.setUint32(off + 42, offsets[i], true);
    out.set(e.nameBytes, off + 46);
    off += 46 + e.nameBytes.length;
  }

  view.setUint32(off, 0x06054b50, true);
  view.setUint16(off + 8, entries.length, true);
  view.setUint16(off + 10, entries.length, true);
  view.setUint32(off + 12, off - cdStart, true);
  view.setUint32(off + 16, cdStart, true);
  return buf;
}

export function build3MF(objects, title = "Orbital Core Plate") {
  const matEntries = objects
    .map((o) => `      <base name="${o.name}" displaycolor="${o.colorHex}" />`)
    .join("\n");

  const objXml = objects.map((o, idx) => {
    const id = idx + 1;
    const vs = [];
    for (let i = 0; i < o.verts.length; i += 3) {
      vs.push(`          <vertex x="${o.verts[i].toFixed(3)}" y="${o.verts[i + 1].toFixed(3)}" z="${o.verts[i + 2].toFixed(3)}" />`);
    }
    const ts = [];
    for (let i = 0; i < o.indices.length; i += 3) {
      ts.push(`          <triangle v1="${o.indices[i]}" v2="${o.indices[i + 1]}" v3="${o.indices[i + 2]}" />`);
    }
    return `    <object id="${id}" type="model" name="${o.name}" pid="10" pindex="${idx}">
      <mesh>
        <vertices>
${vs.join("\n")}
        </vertices>
        <triangles>
${ts.join("\n")}
        </triangles>
      </mesh>
    </object>`;
  }).join("\n");

  const itemsXml = objects.map((o, idx) => {
    const [ox, oy, oz] = o.offset || [0, 0, 0];
    return `    <item objectid="${idx + 1}" transform="1 0 0 0 1 0 0 0 1 ${ox.toFixed(3)} ${oy.toFixed(3)} ${oz.toFixed(3)}" />`;
  }).join("\n");

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Title">${title}</metadata>
  <resources>
    <basematerials id="10">
${matEntries}
    </basematerials>
${objXml}
  </resources>
  <build>
${itemsXml}
  </build>
</model>`;

  const settingsXml = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <plate>
    <metadata key="plater_id" value="1" />
    <metadata key="plater_name" value="${title}" />
  </plate>
${objects.map((o, idx) => `  <object id="${idx + 1}">
    <metadata key="name" value="${o.name}" />
    <metadata key="extruder" value="${o.extruder ?? (idx + 1)}" />
  </object>`).join("\n")}
</config>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml" />
  <Default Extension="config" ContentType="text/xml" />
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>`;

  return buildStoreZip([
    { name: "[Content_Types].xml", data: contentTypes },
    { name: "_rels/.rels", data: rels },
    { name: "3D/3dmodel.model", data: modelXml },
    { name: "Metadata/model_settings.config", data: settingsXml },
  ]);
}

export function renderSolutionCardCanvas(params, puzzle, audit, drawMapFn) {
  const W = 1654, H = 2339;
  const hw = W / 2, hh = H / 2;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#F7F4EE";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#CFC5B2";
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 10]);
  ctx.beginPath(); ctx.moveTo(hw, 0); ctx.lineTo(hw, H); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, hh); ctx.lineTo(W, hh); ctx.stroke();
  ctx.setLineDash([]);

  // ---- FRONT COVER ----
  const fx = hw + 72, fw = hw - 144, fy = hh + 72;
  ctx.fillStyle = "#B56A36";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("3D SPHERICAL ROTATION MAZE", fx + fw / 2, fy + 80);
  ctx.fillStyle = "#111622";
  ctx.font = "800 62px system-ui, sans-serif";
  ctx.fillText("ORBITAL", fx + fw / 2, fy + 170);
  ctx.fillText("CORE", fx + fw / 2, fy + 236);

  const cx = fx + fw / 2, cy = fy + 465;
  ctx.fillStyle = "#D88A56";
  ctx.beginPath(); ctx.arc(cx, cy - 18, 128, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#2E3B4E";
  ctx.lineWidth = 22;
  ctx.beginPath(); ctx.arc(cx, cy - 18, 146, 0.12, Math.PI - 0.12); ctx.stroke();
  ctx.strokeStyle = "#0F172A";
  ctx.lineWidth = 10;
  ctx.beginPath(); ctx.arc(cx + 30, cy - 42, 82, 0.7, 2.3); ctx.stroke();
  ctx.strokeStyle = "#2DD4BF";
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(cx - 26, cy - 2, 74, 3.6, 5.1); ctx.stroke();

  ctx.fillStyle = "#334155";
  ctx.font = "500 28px system-ui, sans-serif";
  ctx.fillText(`Level ${puzzle.turns}  ·  ${puzzle.nSpin} Spin / ${puzzle.nTilt} Tilt`, cx, fy + 690);
  ctx.fillText(`60 States  ·  Seed ${params.seed}`, cx, fy + 732);

  // ---- BACK COVER ----
  const bx = 72, by = hh + 72;
  ctx.textAlign = "left";
  ctx.fillStyle = "#111622";
  ctx.font = "800 38px system-ui, sans-serif";
  ctx.fillText("Assemble, Lock & Solve", bx + 16, by + 84);
  const rules = [
    "1. Glue-Free Snap Orb: Press the flat Snap Clip",
    "   into the keyed slot in the South Dome until",
    "   it clicks, then press the North Dome straight",
    "   onto the other end (keyed 1.2 mm off-center!).",
    "",
    "2. Load into the 360° Bayonet Cage: drop Orb",
    "   onto deep Pin B, lower the Collar at the",
    "   +55° OPEN twin-tick, twist CW to 0° stop.",
    "",
    "3. Fully Locked: Roll the Orb until the carved",
    "   arrow sits dead-top pointing at the 0° notch.",
    "",
    "4. Solve blind using 72° spins & tilts. Test-twist",
    "   the Collar CCW — it stays jammed until solved,",
    "   then turns +55° CCW and lifts straight off!",
    "",
    `Specs: Ø${params.orbDia.toFixed(0)} mm · ${params.mode} · clr ${params.clearance.toFixed(2)} mm`,
    `Cage/Clip overhang: ${audit.cupCollarClipOverhangDeg.toFixed(1)}° (supports OFF)`,
  ];
  ctx.fillStyle = "#334155";
  ctx.font = "500 22px system-ui, sans-serif";
  rules.forEach((line, idx) => ctx.fillText(line, bx + 16, by + 148 + idx * 38));

  // ---- INSIDE (quarter-fold upside down) ----
  ctx.save();
  ctx.translate(W, hh);
  ctx.rotate(Math.PI);

  if (typeof drawMapFn === "function") {
    ctx.fillStyle = "#111622";
    ctx.font = "800 32px system-ui, sans-serif";
    ctx.fillText("Icosahedral Sphere Map", 80, 90);
    drawMapFn(ctx, 80, 130, hw - 160, hw - 160);
  }

  const mx = hw + 80;
  ctx.fillStyle = "#111622";
  ctx.font = "800 32px system-ui, sans-serif";
  ctx.fillText("Solution (Spoiler!)", mx, 90);
  ctx.font = "700 20px ui-monospace, Consolas, monospace";
  ctx.fillStyle = "#1F7A6E";
  ctx.fillText("ESCAPE / OPEN:", mx, 150);
  ctx.fillStyle = "#1E293B";
  ctx.font = "600 18px ui-monospace, Consolas, monospace";
  puzzle.moves.slice(0, 32).forEach((mv, i) => {
    const col = i < 16 ? 0 : 1;
    const row = i % 16;
    ctx.fillText(`${String(i + 1).padStart(2, "0")}. ${mv}`, mx + col * 310, 192 + row * 32);
  });
  ctx.fillStyle = "#B56A36";
  ctx.font = "700 20px ui-monospace, Consolas, monospace";
  ctx.fillText(`${puzzle.moves.length + 1}. Twist Collar +55° & lift off!`, mx, 740);
  ctx.restore();

  return canvas;
}

export function triggerDownload(data, filename, mime = "application/octet-stream") {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
}
