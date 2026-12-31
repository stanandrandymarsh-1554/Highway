# Highway

An endless desert highway with a full vehicle simulation, for iPhone (Home Screen app) and desktop browsers.

    npm install
    npm run dev      # play locally
    npm test         # headless road test of every car: 0-60, braking, skidpad, stability, AI driving, then crash and price tests
    npm run build    # type-check and build to dist/

## Layout

- `src/physics` – the car. No graphics code, runs at 1000 Hz, tested on its own. All numbers live in `spec.ts`.
- `src/cars` – every car body, wheel and person, built in code. `designs.ts` holds the shapes; `tools/lineup.html` shows them side by side under `npm run dev`.
- `src/physics/shell.ts`, `crash.ts` – crashes. Every car is a cage of about 175 masses joined by beams that spring, then bend for good. Cars meet as solid lumps, one per cell of the cage, so they can crush but never pass through each other; damage moves the wheels, holes the radiator and kills the engine. `tests/crash.test.ts` is the crash lab, `/tools/wreck.html` shows the results.
- `src/cars/panels.ts`, `dents.ts` – cut the bodywork into panels along its shut lines. Each follows the cage as stiff sheet metal, folds, hangs open, and tears off if the hit is hard enough. `src/render/loose.ts` is what happens to it after that.
- `src/cars/walker.ts` – people. Motion-captured clips, blended and played at the pace the person is really moving. `ragdoll.ts` takes over when someone is hit by a car, then they get back up.
- `src/world/interior.ts` – the insides of the market and the diner, and the places people stand or sit in them.
- `src/world` – road (pure functions of distance), terrain, plants, sky, gas stations and diners (`stops.ts`), traffic, parking and theft (`traffic.ts`).
- `src/world/shops.ts` – Dusty's Auto, the car buyer, between gas stations on either side of the road. `workshop.ts` is the building and everything in it.
- `src/game/catalog.ts` – what each car is, how common it is, and every price: stolen sale, registration, repairs, upgrades (`PARTS`). Change `worth` and the rest follows.
- `src/game/race.ts`, `src/physics/pilot.ts` – chance street races. Rivals run on the same physics as the player; the pilot is the driver.
- `src/game/police.ts`, `src/game/charges.ts` – the highway patrol: who gets reported for what, how pursuit cars and officers behave, and the fines. Patrol cars join traffic every few minutes at most, or wait at the places `trapAt` in `road.ts` picks; radar never catches you from behind.
- `src/world/reflex.ts` – how other drivers take a fright: what counts as a danger, how long they take to react, which way out they choose, and how they steer through it. The car runs on full physics from the swerve until it is safely back in a lane (`evade` in `traffic.ts`).
- `src/render`, `src/audio`, `src/ui` – car model, cameras, smoke and skid marks, engine sound, controls, garage.
- `tools/prepare-car.mjs` – rebuilds `src/assets/car.glb` from the Khronos sample model.

## Hosting on Cloudflare

Workers & Pages → Create → import this repository, and name the Worker `highway` (it must match `wrangler.jsonc`).
Build command `npm run build`, deploy command `npx wrangler deploy`. Every push to the production branch then deploys,
and an installed app offers the new version the next time it is opened.

## Credits

Mirage Concept model: "Car Concept" © 2024 Darmstadt Graphics Group GmbH, by Eric Chadwick, from a public-domain model by Unity Fan.
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: logos removed, meshes merged and simplified, recompressed.

## People, ground and rocks

- **People** (`src/assets/people.bin`, `src/assets/people/`): characters and motion capture from the [Microsoft Rocketbox avatar library](https://github.com/microsoft/Microsoft-Rocketbox), MIT licence, © 2020 Microsoft; full notice in `public/licenses.txt`. Cut down and repacked by `tools/make-people.mjs`. See them all at `/tools/cast.html` on the dev server.
- **Gravel, rock, boulder and shrubs**: from Poly Haven scans, CC0 (`coast_land_rocks_02`, `boulder_01`, `didelta_spinosa`), cut down by `tools/make-ground.py` and `tools/make-boulder.mjs`. The asphalt map is generated.
- **Break-ins** (`src/game/locks.ts`): each car's security is set in `SECURITY`. The mini-games are invented.
