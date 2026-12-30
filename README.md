# Orbital Core Studio

**A zero-build, 100%-client-side web generator for 3D-printable 60-state icosahedral spherical rotation mazes — with a glue-free snap-fit two-half orb, running straight off GitHub Pages.**

### [Launch Orbital Core Studio →](https://rickusinggithub.github.io/orbital-core/)

No installs, no servers, no external CDNs, no sign-in. Everything runs locally in your browser via vendored **Manifold-3D WebAssembly** + **Three.js WebGL**.

---

## How It Works

Instead of sliding on a flat board, **Orbital Core** works like a mechanical trackball whose hidden maze lives on a sphere:

- **Over-Equator C-Hood Cradle (`v1.1.0`, `< 45°`, support-free):** Wraps over the back equator so the orb **cannot** fall out when lifted, tilted away, or rolled mid-turn. Exits cleanly at a **28° forward angle** toward the front rim notch only when both inward-pointing pins (separated by `63.435°`, with deep **Big Pin** at `ψ = 36°` and **Small Pin** at the rim) line up with the Exit Chute.
- **Glue-Free Split Orb (North + South Domes + Flat Snap Clip):** The sphere splits cleanly along the `z = 0` equator (which misses all 12 icosahedral vertices!) and locks together with a flat-printed double-ended split-tine **Snap Clip** inside an off-center `1.2 mm` poka-yoke keyed socket — zero glue, zero `180°` misassembly.
- **Non-Commutative 3D Solving:** Walks the **60 directed states** of the icosahedral rotation group (`A₅`) using `72°` **Spins** (around Pin B) and **Tilts** (around Pin S). Wide & Narrow grooves prevent sliding out backwards from the Exit Chute.
- **Lock Arrow:** Slide the snapped orb in at the 28° Exit Chute and tumble it until the carved arrow points straight at the front rim notch — **Fully Locked**.

## Features

- **Two Modes & 4 Presets:** `Classic` (`deg ≤ 3`, ~19–23 moves) and `Labyrinth` (`deg ≤ 4`, ~28–39+ moves) — `Pocket Orb` (`Ø44 mm`, `~24 g`), `Astrolabe` (`Ø48 mm`, `~31 g`), `Deep Core` (`Ø50 mm`, `~34 g`), `Grand Orrery` (`Ø54 mm`).
- **Targeted `Evolve Min LVL`:** Set a minimum move target and **Evolve New** retries seeds (~`6–9 ms/seed`!) until it hits it.
- **Solid 3D Pins in X-Ray / Solve Play:** Fades only the cup shell (`14%` ghost) while keeping **Big Pin (brass)** and **Small Pin (teal)** 100% solid opaque with glowing spherical path arcs rotating right with the orb.
- **Glue-Free `Split Orb` View:** Explodes North Dome, South Dome, and Snap Clip to inspect the keyed snap mechanism.
- **Zero Orphan Tracks & Real Automated Audits:** Every arc is reachable, all 4 parts are checked for watertightness, floating islands (`0`), `0.0000 mm³` continuous 3D rotation & exit collision, **mid-turn core lock**, and **multi-direction C-Hood retention** (`+Z`, away from Pin S, `+E_Z`, backwards exit).
- **Zero-Dependency Exports:** 4-part 2-color **3MF Plate**, individual **STLs** (`Cup`, `North`, `South`, `Clip`, `Plate`), printable quarter-fold **Solution Card**, shareable URL hash, and `.ocore` JSON save/load.

## Recommended Print Settings

- **Supports:** **OFF** (Cup `≤ 44.6°`, Clip `0.0°`; shallow `2.8 mm` orb groove lips bridge cleanly)
- **Layer height:** `0.16 mm` · **Walls:** `3–4` · **Infill:** `15%` **Gyroid** (Snap Clip: **`100%` infill**)
- **Clearance:** Start at `0.30 mm` pin clearance and `0.18 mm` snap clip fit.

## Running Tests Locally

```bash
node tests/test_engine.mjs
```

## License

MIT License — see [LICENSE](LICENSE). Vendored libraries: [Manifold-3D](vendor/LICENSE-manifold.txt) (Apache-2.0) and [Three.js](vendor/LICENSE-three.txt) (MIT).
