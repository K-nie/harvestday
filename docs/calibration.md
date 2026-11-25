# Model calibration

> Since the engine audit the engine counts heat hour by hour on the APSIM curve. The values here are on the old daily method; the engine multiplies them by 1.2 until they are refitted. See [engine-audit.md](engine-audit.md).

The engine's starting values were fitted to public maize trials, using the same
weather the app uses: Open-Meteo historical daily temperatures (ERA5), with growing
degree days at base 10 °C, capped at 30 °C.

## Data

| Source | What it gives | Used for |
|---|---|---|
| CIMMYT TAMASA Ethiopia, variety phenology calibration trials, 2016 ([hdl:11529/11011](https://hdl.handle.net/11529/11011)) | 20 varieties (hybrids and OPVs), 5 sites from 1,231 to 2,369 m, 3 sowing dates per site, 3 reps. Sowing, emergence, flowering and black-layer dates per plot | Fit and back-test (300 variety-site-sowing means) |
| Tofa et al. 2021, Front. Sustain. Food Syst. 5:624886 | 2009EVDT (early) and IWDC2SynF2 (intermediate) at Kano, Danbatta and Zaria, 2017-18 rainy season: days to anthesis and maturity | Cross-check (sowing dates approximate) |
| Adnan et al. 2020, Field Crops Res. 253:107826 | 16 varieties at 4 Nigerian sites with exact 2015 sowing dates: days to anthesis | Cross-check of flowering |

The raw TAMASA data is not redistributed here, as CIMMYT's terms require. Download
it from the repository above.

## What the trials show

Thermal time from sowing to black layer, ERA5 basis, four sites below 2,200 m:

| Class (variety examples) | Records | °C·d to black layer | Flowering fraction |
|---|---|---|---|
| Early (Melkasa-2, -4, -6Q) | 36 | 1,349 ± 128 | 0.49 |
| Medium (BH540-547, MH138Q, MH140, Gibe-2, Shone, Limu) | 120 | 1,463 ± 118 | 0.50 |
| Late (BH660, BH661, Morka) | 36 | 1,526 ± 123 | 0.51 |
| Highland hybrids (AMH760Q, 851, 853, 854) | 48 | 1,441 ± 135 | 0.49 |

- The spread mostly comes from the site, not the variety. Variance on the log scale:
  site and sowing 8 %, variety 4 %, remainder 3 %. The site effect stays the same
  across sowing dates (Uke +11 % on all three, Bako −10 % on all three). That is
  the grid-weather vs field bias the engine's `k` term models, and flowering logs
  correct it.
- Highland hybrids take 180 to 195 days at Ambo, but they need about the same heat
  as medium hybrids. Classes are heat-unit classes, not calendar-day classes.
- Nigeria cross-check: 2009EVDT needs about 1,240 to 1,470 °C·d and IWDC2SynF2
  about 1,460 to 1,710 °C·d. Both are within one location-bias SD of the new early
  and medium values. Anthesis there came at about 0.57 of maturity, compared with
  0.50 for "flowering" in Ethiopia.
- Holleta (2,369 m, nights about 11 °C) does not fit. Flowering heat matches the
  other sites, but black layer came after only about 350 °C·d of grain fill, not
  about 740. That looks like grain fill being cut short by cold at the end of the
  season. Predictions above about 2,300 m should be treated as unreliable.

## Values

| Parameter | Before | Now |
|---|---|---|
| Early / medium / late / very late, °C·d | 1200 / 1400 / 1600 / 1800 | 1300 / 1450 / 1550 / 1650 |
| Class SD, °C·d | 80 / 90 / 100 / 110 | 85 / 95 / 100 / 110 |
| Location bias `k` SD | 0.06 | 0.09 |
| Silking fraction | 0.53 ± 0.02 | 0.51 ± 0.04 |
| Sowing to emergence, °C·d | 75 | 80 |

"Very late" has no direct trial support. It is set one step above late.

## Back-test

Engine logic with the season's actual weather, 240 records (Holleta excluded):

| | Before | Now |
|---|---|---|
| 80 % range covers the true date, no logs | 59 % | 85 % |
| Mean error of the middle date, no logs | 16.1 d | 11.8 d |
| 80 % range covers the true date, flowering logged | 50 % | 85 % |
| Mean error, flowering logged | 9.2 d (5.7 d early) | 7.0 d |

With site-held-out refitting, the scores are 83 % coverage and 8 days mean error
after flowering. Real use adds forecast uncertainty, so field ranges will be wider.
Plot-to-plot noise is a floor: 67 of the 300 variety-sowing means had reps more than
7 days apart at black layer.

## Gaps

- One season in one country, plus approximate Nigerian checks. No data yet from
  Kenya, Zambia, Zimbabwe or Tanzania. The TAMASA Tanzania and Nigeria files on the
  CIMMYT repository hold only metadata.
- The variety-to-class list (`VARIETIES`) still comes from seed-company
  descriptions, not trials.
- High-altitude grain fill (above about 2,300 m) needs its own rule.
