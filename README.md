# Northstar Financial Group · Live Office 3D

A real-time, navigable 3D office floor plan with a crowd simulation, live activity feed, and furniture editor.

## Development

```sh
npm install
npm install -g @gltf-transform/cli
npm run models:optimize
npm run build:wasm # optional; the TypeScript simulation remains available as a fallback
npm run dev
```

The app runs on port 5173. `?quality=high|medium|low` overrides adaptive rendering quality, and `?nointro=1` skips the camera fly-in.

## Models

Place source `.glb` files in `raw-models/`. `npm run models:optimize` writes optimized models to `public/models/`.

## Codespaces

The devcontainer installs Node, Rust, the `wasm32-unknown-unknown` target, `wasm-pack`, and the glTF Transform CLI. Vite listens on all interfaces without cross-origin isolation headers so forwarded URLs can load Google Fonts.
