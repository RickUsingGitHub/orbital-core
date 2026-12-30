# Orbital Core Studio

**A zero-build, 100%-client-side web generator for 3D-printable 60-state icosahedral spherical rotation mazes — inside a glue-free 360° Bayonet Trackball Cage, running straight off GitHub Pages.**

### [Launch Orbital Core Studio →](https://rickusinggithub.github.io/orbital-core/)

No installs, no servers, no external CDNs, no sign-in. Everything runs locally in your browser via vendored **Manifold-3D WebAssembly** + **Three.js WebGL**.

---

## How It Works

Instead of sliding on a flat board, **Orbital Core** works like a mechanical trackball whose hidden maze lives on a sphere:

- **360° Bayonet Trackball Cage (`v2.0.0`, `≤ 43.5°`, support-free):** A 2-part camera-lens housing (**Base Cup** + upside-down-printed **Bayonet Collar**) wraps all `360°` over the equator (`lat = +34°`) so the orb **cannot** fall out in any direction (`> 1,000 mm³` retention). Asymmetric 3-lug poka-yoke twist-lock (`0°` LOCK / `+55°` OPEN hard stops) makes loading and unloading effortless.
- **Glue-Free Split Orb (North + South Domes + Flat Snap Clip):** The sphere splits cleanly along the `z = 0` equator (which misses all 12 icosahedral vertices!) and locks together with a flat-printed double-ended split-tine **Snap Clip** inside an off-center `1.2 mm` poka-yoke keyed socket — zero glue, zero `180°` misassembly.
- **Non-Commutative 3D Solving:** Walks the **60 directed states** of the icosahedral rotation group (`A₅`) using `72°` **Spins** (around stout deep **Pin B**) and **Tilts** (around zero-cantilever **Pin S**). At the Exit state, an L-shaped slot lets the Collar twist **`+55° CCW`** and lift straight off (`0` coupled spin-and-twist cheats!).
- **Lock Arrow:** Load the orb onto Pin B, lock the Collar CW to `0°`, and tumble until the carved arrow points straight at the `0°` rim notch — **Fully Locked**.

## Features

- **Two Modes & 4 Presets:** `Classic` (`deg ≤ 3`, ~19–23 moves) and `Labyrinth` (`deg ≤ 4`, ~28–39+ moves) — `Pocket Orb` (`Ø44 mm`, `~24 g`), `Astrolabe` (`Ø48 mm`, `~31 g`), `Deep Core` (`Ø50 mm`, `~34 g`), `Grand Orrery` (`Ø54 mm`).
- **Targeted `Evolve Min LVL`:** Set a minimum move target and **Evolve New** retries seeds (~`6–9 ms/seed`!) until it hits it.
- **Bayonet Cage Exploded View & Solid 3D Pins in X-Ray:** Inspect the 3-lug poka-yoke bayonet and stout zero-cantilever pins directly; X-Ray fades only the Cup & Collar shells while keeping **Pin B (brass)** and **Pin S (teal)** 100% solid opaque.
- **Zero Orphan Tracks & Real Automated Audits:** Every arc is reachable, all 5 parts are checked for watertightness, floating islands (`0`), `0.0000 mm³` twist/lift/rotation/unlock collision, `360°` cage retention, hard stops, and coupled spin-and-twist anti-cheat.
- **Zero-Dependency Exports:** 5-part 2-color **3MF Plate**, individual **STLs** (`Cup`, `Collar`, `North`, `South`, `Clip`, `Plate`), printable quarter-fold **Solution Card**, shareable URL hash, and `.ocore` JSON save/load.

## Recommended Print Settings

- **Supports:** **OFF** (Cup `≤ 43.5°`, upside-down Collar `≤ 43.5°`, Clip `0.0°`; shallow `2.8 mm` orb groove lips bridge cleanly)
- **Layer height:** `0.16 mm` · **Walls:** `3–4` · **Infill:** `15%` **Gyroid** (Snap Clip: **`100%` infill**)
- **Clearance:** Start at `0.30 mm` pin clearance and `0.18 mm` snap clip fit.

## Running Tests Locally

```bash
node tests/test_engine.mjs
```

## License

MIT License — see [LICENSE](LICENSE). Vendored libraries: [Manifold-3D](vendor/LICENSE-manifold.txt) (Apache-2.0) and [Three.js](vendor/LICENSE-three.txt) (MIT).
