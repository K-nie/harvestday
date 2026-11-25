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

## Version numbers

The version updates itself as work is committed. `npm run build:web` (also run by `cap:sync` and CI) reads major and minor from `package.json` and adds the git commit count: `0.2` plus 14 commits gives **0.2.14**, build **14**. `scripts/version.mjs` stamps that into the web app (About sheet), Android (`versionName`/`versionCode`) and iOS (`MARKETING_VERSION`/`CURRENT_PROJECT_VERSION`). Raise major or minor in `package.json` for a milestone release. CI checks out full history so the count is right.

## Copyright

Developed by Benjamin Narh-Madey. © 2026 Benjamin Narh-Madey. All rights reserved. The credit shown in the app lives in `js/credits.js`.

## How the estimate works

| Piece | Phase 1 method | Where |
|---|---|---|
| Thermal time | Growing degree days, base 10 °C, capped at 30 °C | `js/engine.js` `gdd` |
| Prior | Thermal time to black layer by maturity class (early 1300, medium 1450, late 1550, very late 1650 °C·d on ERA5 weather; mixture when unknown) | `CLASSES` |
| Future weather | Observed → 16-day forecast → each of the last 10 years for the same dates | `buildScenarios` |
| Updating | 2000 Monte Carlo samples (variety thermal need, local thermal bias, silking ratio, emergence) re-weighted by each log | `estimate` |
| Harvest window | Dry-down from ~32 % to 20 % grain moisture; best 3-day dry stretch | `harvestWindow` |
| Flowering stress | Forecast days ≥ 35 °C; FAO-56 style soil bucket with SoilGrids water holding | `floweringRisk`, `waterBalance` |
| Planting advice | Establishment rain, heat and dry soil at flowering, rain ending in grain fill, per past year | `plantingAdvice` |
| Ask | Rule-based plain-language answers from the estimate | `answer` |

The class priors, location bias, silking ratio and emergence values are fitted to the CIMMYT TAMASA Ethiopia 2016 phenology trials and checked against Nigerian savanna trials; see [docs/calibration.md](docs/calibration.md). In the back-test the 80 % range contained the true black-layer date 85 % of the time, with about 7 days mean error once flowering is logged. The variety-to-class list is still approximate.

## Data sources (called from the phone, no server)

| Data | Source |
|---|---|
| 16-day forecast incl. rain probability and ET₀ | [Open-Meteo forecast](https://open-meteo.com/en/docs) |
| Observed weather since sowing and 11 years of history | [Open-Meteo historical](https://open-meteo.com/en/docs/historical-weather-api) (ERA5 / ERA5-Land) |
| Backup history | [NASA POWER](https://power.larc.nasa.gov/docs/services/api/) daily, agroclimatology |
| Soil texture → water holding | [ISRIC SoilGrids v2](https://rest.isric.org) |

CHIRPS rainfall has no browser API, so it comes with the Phase 2 server. Weather is cached on the phone for offline use. If the services can't be reached and nothing is cached, the app shows **simulated** weather with a clear banner, so it still demonstrates the flow.

## Files

```
index.html, css/app.css      screens
brand/                       logo (mother farming with a maize cob), app icon, lockup
js/app.js                    UI: Home, Log, Plan, Ask, field setup
js/engine.js                 estimation engine (pure functions)
js/data.js                   API calls and offline cache
js/simulate.js               simulated weather fallback
js/store.js                  fields and logs on the device
sw.js, manifest.webmanifest  offline install
test/                        engine tests (node --test test/engine.test.mjs), UI smoke test (Playwright)
```

## Not in Phase 1 yet

SMS/USSD delivery (the app offers a copyable SMS text), extension-officer multi-farm view, the photo stage model (photos are saved now to build a training set), local-language voice, satellite check, partner dashboard.
