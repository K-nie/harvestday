# HarvestDay (Phase 1 prototype)

An installable, offline-first web app (PWA) that tells a maize farmer:

- **When the crop will be mature**, as a range with a confidence level, for a variety nobody has calibrated.
- **When to harvest**, using grain dry-down and the 16-day rain forecast (or past years' rain when harvest is further out).
- **When and what to plant**, by testing sowing dates every 2 weeks for the next 12 months against 10+ past seasons at the field's location.
- **Heat and drought alerts at flowering**: 35 °C and soil-water stress during the flowering window.

The range narrows as the farmer logs emergence, leaf counts, tasselling/silking and maturity.

## Run it

It is a static site with no build step and no API keys.

```bash
python3 -m http.server 8000     # then open http://localhost:8000
```

GPS and installing to the home screen need HTTPS, so deploy with GitHub Pages (Settings → Pages → Source: GitHub Actions; the `pages.yml` workflow publishes on every push) or any static host.

## Android and iOS

One codebase ships three ways. The web app is wrapped with [Capacitor](https://capacitorjs.com) 8 for the stores.

| | How to build | What you need to publish |
|---|---|---|
| Web (installable) | GitHub Pages, via `.github/workflows/pages.yml` | Nothing |
| Android | `npm run android` opens Android Studio; CI builds a debug APK on every push (`apps.yml`) | Google Play developer account (US$25 once) and a signing key |
| iOS | `npm run ios` opens Xcode on a Mac; CI builds an unsigned simulator app on a macOS runner | Apple Developer Program (US$99 a year) and signing on a Mac or a cloud Mac service |

```bash
npm install
npm run cap:sync      # copies the web app into www/ and into both native projects
```

App id: `org.harvestday.app` (change it in `capacitor.config.json` before the first store upload; it can't change afterwards). Location and camera permission texts are in `android/app/src/main/AndroidManifest.xml` and `ios/App/App/Info.plist`.

## Extension officer mode

For agricultural extension agents who look after many farmers. Turn it on from the About sheet (or "I am an extension officer" on the first screen). The bottom bar becomes **Farms**, **Visits**, **Map** and **Messages**.

- **Register farmers and fields** on their behalf, with consent, phone number, community, message language and phone type (basic phones get SMS only).
- **Farms**: one list, filtered by harvest soon, flowering heat or drought risk, visits overdue, or all, with search. Forecasts for every field are worked out in the background; fields within about 11 km share one weather download (`loadWeather(field, { shared: true })`).
- **Visits**: a visit is due every 3 weeks, when flowering starts and in the week before maturity. A visit records a GPS check against the field, the stage seen (which feeds the estimate like a farmer's own record), notes, advice and a photo.
- **Map**: OpenStreetMap tiles when online, a plain grid offline; nearest-first list after "Where am I?".
- **Messages**: reminder templates in English and draft Twi, filled in for each farmer and opened in the phone's SMS app. The app cannot send SMS by itself (Google Play allows that only for the default messaging app); automatic sending needs the planned server.
- **Export and backup**: CSV for farms and visits, and a full backup file that restores on another phone. Shared through the system share sheet in the apps (`@capacitor/filesystem`, `@capacitor/share`).

Everything is stored in IndexedDB on the phone (`js/idb.js`, `js/store.js`). Logic is in `js/officer.js` (tested in `test/officer.test.mjs`), screens in `js/officer-ui.js`. Design: phase 2 adds sign-in, sync and gateway SMS; phase 3 a district web dashboard and USSD.

## Farm teams and other crops

The app opens on three choices: **role** (Manager, Worker, Farmer, Extension agent), then **crop**, then **field or plot**. It remembers them; the role chip in the header goes back.

- **Crops.** Maize uses the calibrated engine. Rice, sorghum, millet, tomato and pineapple use one shared estimator in `js/crops.js`: heat units from the same weather, starting values from typical durations in warm lowland Ghana, and the stage records the farm logs. These starting values are **not calibrated**, and every screen that shows their dates says so. Local day-length sorghum and millet wait for the short days near the end of the rains; pineapple harvest counts from forcing.
- **Plot board (managers).** One row per plot with a chip for each job that is due, coming this week, or blocked: watering from a soil water balance and the rain forecast, the fertiliser routine, scouting every 7 days (4 for tomato), sprays when scouting finds a pest above threshold, weeding, pineapple forcing, and harvest from the estimate. A spray's pre-harvest interval blocks harvest; its re-entry interval shows as No entry.
- **Today (workers).** The same jobs as a list with a Done button that opens the record form.
- **Work records** (`f.jobs`): watering, fertiliser, spraying (product, pre-harvest days, re-entry hours, protective clothing), scouting (finding, pest), weeding, forcing, harvest (amount, last harvest). Records are never deleted, only marked as removed. A harvest inside a spray interval is saved but marked for a manager's approval.

Until company accounts arrive (phase 2: Supabase sign-in and sync), plots and records stay on the phone. Rules are tested in `test/board.test.mjs` and `test/crops.test.mjs`; `node test/farm-smoke.cjs <folder>` drives the screens with Playwright without a web server.

## Version numbers

The version updates itself as work is committed. `npm run build:web` (also run by `cap:sync` and CI) reads major and minor from `package.json` and adds the git commit count: `0.2` plus 14 commits gives **0.2.14**, build **14**. `scripts/version.mjs` stamps that into the web app (About sheet), Android (`versionName`/`versionCode`) and iOS (`MARKETING_VERSION`/`CURRENT_PROJECT_VERSION`). Raise major or minor in `package.json` for a milestone release. CI checks out full history so the count is right.

## Copyright

HarvestDay is developed by **Benjamin Narh-Madey**.

© 2026 Benjamin Narh-Madey. All rights reserved. This is proprietary software; see [LICENSE](LICENSE). The credit shown in the app's About sheet lives in `js/credits.js`.

## How the estimate works

| Piece | Phase 1 method | Where |
|---|---|---|
| Thermal time | Hourly temperatures from each day's max and min, scored on the APSIM maize curve (0 below 8 °C, rising to 34 °C, 0 at 44 °C) | `js/engine.js` `ttDay` |
| Prior | Heat need by maturity class (early 1560, medium 1740, late 1860, very late 1980 TT; a mixture by altitude zone when unknown). Highland hybrids are medium in heat units | `CLASSES`, `unknownMix` |
| Phases | Sowing to emergence (or the logged emergence date), emergence to silking, grain fill; drought delays silking and shortens grain fill, frost ends it, long days delay flowering | `estimate` |
| Site offset | Gridded weather minus field temperature in °C, centred on a lapse-rate correction when the field's height is known, and on what earlier seasons within 40 km showed | `siteOffsetPrior`, `poolSiteBias`, `js/learn.js` |
| Future weather | Observed → 16-day forecast (blended towards climate after day 7) → each of the last 10 years for the same dates | `buildScenarios` |
| Updating | 2,000 Monte Carlo samples (8,000 when records fit badly), weighted in log space with heavy-tailed likelihoods; two-rate leaf model; records checked first | `estimate`, `validateLogs` |
| Harvest window | Per-sample dry-down from ~32 % to 20 % moisture at a rate set by evaporative demand; best 3-day dry stretch | `harvestWindow` |
| Flowering stress | Forecast days ≥ 35 °C; heat and drought chances per sample; FAO-56 style soil bucket with SoilGrids water holding to 1 m | `floweringRisk`, `waterBalance` |
| Planting advice | Establishment rain, heat and dry soil at flowering, rain ending in grain fill, per past year with draws of variety and site | `plantingAdvice` |
| Ask | Rule-based plain-language answers from the estimate | `answer` |

The class values were fitted to the CIMMYT TAMASA Ethiopia 2016 phenology trials on the old daily degree-day method (see [docs/calibration.md](docs/calibration.md)) and converted to the hourly curve by a factor of 1.2. They need a refit on the new method. [docs/engine-audit.md](docs/engine-audit.md) lists the changes made after the engine audit and their back-test results. `node scripts/backtest.mjs [other-engine.js] [cases]` runs the synthetic back-test.

## Data sources (called from the phone, no server)

| Data | Source |
|---|---|
| 16-day forecast incl. rain probability and ET₀ | [Open-Meteo forecast](https://open-meteo.com/en/docs) |
| Observed weather since sowing and 11 years of history | [Open-Meteo historical](https://open-meteo.com/en/docs/historical-weather-api) (ERA5 / ERA5-Land) |
| Backup history | [NASA POWER](https://power.larc.nasa.gov/docs/services/api/) daily, agroclimatology |
| Soil texture → water holding | [ISRIC SoilGrids v2](https://rest.isric.org) |

CHIRPS rainfall has no browser API, so it comes with the Phase 2 server. Weather is cached on the phone for offline use. Weather saved for a place also serves the field after its sowing date is edited offline. If the services can't be reached and nothing is saved for that place, a farmer's field shows a "needs the internet once" message and no dates; the dates appear by themselves when the phone is back online. Simulated weather is used only for the example field and for the test build (which sets `globalThis.HARVESTDAY_DEMO = true`), always with a clear banner.

## Files

```
index.html, css/app.css      screens
brand/                       logo (mother farming with a maize cob), app icon, lockup
js/app.js                    UI: Home, Log, Plan, Ask, field setup
js/engine.js                 estimation engine (pure functions)
js/data.js                   API calls and offline cache
js/simulate.js               simulated weather (example field and test build only)
js/crops.js                  rice, sorghum, millet, tomato and pineapple: stages, starting values, routine jobs, estimator
js/board.js                  plot board rules: watering, fertiliser, spraying intervals, scouting, weeding, forcing, harvest
js/farm-ui.js                role, crop and field screen; manager plot board; worker Today list; recording work
js/places-gh.js              Ghana towns for picking a field's place offline, plus online village search
js/store.js                  fields and logs on the device
js/learn.js                  learns each field's warmth correction; opt-in sharing queue
js/photowalk.js              Photo walk screen, seed-bag scan, DryCard check, photo sharing and export
js/photos.js                 photo protocol, metadata, on-phone storage (IndexedDB), zip export
js/camera.js                 guided live camera with outlines and last-photo overlay
js/seedscan.js               text recognition and variety matching for seed bags
js/varieties-gh.js           Ghana's released maize varieties (to be checked with CSIR and MoFA)
sw.js, manifest.webmanifest  offline install
test/                        unit tests (npm test), UI smoke tests (Playwright: ui-smoke.cjs, photo-smoke.cjs, farm-smoke.cjs)
```

## Photo walk and seed-bag scanning

Phase 0 of the computer vision plan: no AI model yet, but every photo is taken the same way and labelled, so a tassel and silk model can be trained on them later.

- **Photo spot.** Each field gets a fixed spot (GPS plus a mark such as "the mango tree"). Each walk checks the distance to it, allowing for GPS error.
- **Guided shots.** Whole plant, top of plant (tassel), ear and silks (3 plants) and broken cob, suggested by the estimated growth stage. The camera shows an outline and, faintly, last week's photo of the same shot. If the live camera can't start, the phone's camera app is used.
- **Labels.** Each photo stores the date and time, GPS, distance from the spot, days after sowing, season (Ghana major, minor or northern main season), variety, seed lot, the engine's estimated stage (marked as an estimate) and the farmer's answer to one question after the shot. Answers like "half the plants show silks" offer to add the record.
- **Storage.** Photos are 1280 px JPEGs in IndexedDB on the phone, with EXIF removed. Nothing is uploaded. `UPLOAD_OPEN` in `js/photos.js` stays `false` until HarvestDay is registered with Ghana's Data Protection Commission and a server exists; the consent text is in the same file. Farmers can mark any photo private, delete it, or save a zip (photos plus `photos.csv`, field names and notes left out, positions rounded to about 1 km) to give to an extension officer.
- **DryCard.** A guided DryCard or salt test after harvest, recorded as a "Grain dry test" record. Moisture is never judged from a photo.
- **Seed bag.** Photograph the bag; the text is read on the phone and matched to Ghana's varieties, allowing for common misreadings (0 for O, 5 for S, the Twi spelling Obaatanpa). It also picks up the lot number and any maturity printed on the bag. If no name matches, the farmer types it and gets suggestions. "Seed from my own harvest" is its own choice.

Text recognition in the Android app needs the ML Kit plugin, which is not installed yet:

```bash
npm install --save-exact @pantrist/capacitor-plugin-ml-kit-text-recognition@8.1.1 @capacitor/filesystem@8.1.5 @capacitor/share@8.0.3
npx cap sync
```

(The last two let the app save the photo zip.) Until then the app falls back to typing the name. iOS has no reader yet: the ML Kit plugins need CocoaPods and this project uses Swift Package Manager, so the plan is a small Apple Vision plugin. In a browser the reader is Tesseract.js, downloaded the first time it is used.

## Not in Phase 1 yet

SMS/USSD delivery (the app offers a copyable SMS text), extension-officer multi-farm view, the photo stage model (the photo walk collects its training set now), local-language voice, satellite check, partner dashboard.
