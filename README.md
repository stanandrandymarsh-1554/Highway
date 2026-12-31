# Highway

An endless desert highway with a full vehicle simulation, for iPhone (Home Screen app) and desktop browsers.

    npm install
    npm run dev      # play locally
    npm test         # headless road test: 0-60, braking, skidpad, stability...
    npm run build    # type-check and build to dist/

## Layout

- `src/physics` – the car. No graphics code, runs at 1000 Hz, tested on its own. All numbers live in `spec.ts`.
- `src/world` – road (pure functions of distance), terrain, plants, sky.
- `src/render`, `src/audio`, `src/ui` – car model, cameras, smoke and skid marks, engine sound, controls, garage.
- `tools/prepare-car.mjs` – rebuilds `src/assets/car.glb` from the Khronos sample model.

## Hosting on Cloudflare

Workers & Pages → Create → import this repository, and name the Worker `highway` (it must match `wrangler.jsonc`).
Build command `npm run build`, deploy command `npx wrangler deploy`. Every push to the production branch then deploys,
and an installed app offers the new version the next time it is opened.

## Credits

Car model: "Car Concept" © 2024 Darmstadt Graphics Group GmbH, by Eric Chadwick, from a public-domain model by Unity Fan.
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: logos removed, meshes merged and simplified, recompressed.
