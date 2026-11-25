# Engine audit fixes

This change works through the findings of the engine audit (November 2026). Each
row says what changed and what the synthetic back-test showed.

## What changed

| # | Finding | Change |
|---|---|---|
| 1 | Late emergence was read as a cold site | Emergence sets the crop clock only. All logs use heavy-tailed (Student t) likelihoods, weighted in log space |
| 2 | Highland hybrids filed as very late | H614D and H6213 are medium in heat units. Very late is flagged as having no trial support and is 5% of the unknown mix |
| 3 | One leaf rate all season | Collars every 56 TT to the 10th, then every 34 TT. Count error grows with the count. Leaf rate varies by variety (±12%), apart from the site offset |
| 4 | Site bias as a % of degree-days | Site offset in °C (SD 1 °C), centred on a lapse-rate correction when the field's height is known (new optional field, filled from GPS). `field.siteBias` lets a server pass a bias learnt from nearby fields |
| 5 | Season cut at 260 days | 330 days. Samples that have not matured count as "later" and the app says "or later" |
| 6 | Daily 10/30 °C clipping | Hourly curve (APSIM maize: 8 / 34 / 44 °C). Class values converted by 1.2 from the old method, pending a refit |
| 7 | Cold-ended grain fill | Grain fill is its own phase. Frost (screen minimum at or below 0 °C) ends it. Above 2,300 m the grain-fill spread is wider and a warning shows |
| 8 | Flowering definition | Open: needs a check of the TAMASA records (anthesis or silking) in the refit |
| 9 | Stress did not change the date | The water balance per weather year delays silking (up to 84 TT at full stress) and speeds up grain fill (up to 50%) |
| 10 | Weights collapsed silently | Log-space weights; 8,000 samples when the effective sample size is under 200; a warning when it stays low; confidence drops a level with any warning |
| 11 | Reanalysis rainfall | Rain under 1 mm is ignored in the water balance. CHIRPS still needs the server |
| 12 | NASA POWER fallback | The data layer marks the basis; the site offset widens by 0.7 °C and a warning shows |
| 13 | Forecast treated as certain | After day 7 the forecast is blended towards each past year, to 30% weight by day 16. Heat alerts still use the raw forecast |
| 14 | Stale weather offline | The phone's date is used, not the fetch date. Logs past the last weather day are held back with a note |
| 15 | Dry-down used one year | Dry-down runs per sample on its own weather year, at a rate set by reference evapotranspiration, slower on rain days |
| 16 | One unknown-variety mix everywhere | Mix by altitude zone (below 1,000 m, 1,000-1,800 m, above) |
| 17 | No photoperiod | CERES-type delay of 0.3 days per hour of day length (with twilight) above 12.5 h |
| 18 | Smaller items | Grain-fill stage cut-offs at 18/32/44/62%; SoilGrids to 100 cm weighted by layer thickness; ET₀ fallback uses real extraterrestrial radiation; sowing advice draws variety and site spread and drops the late-class bonus; a logged black layer is the date shown; records are checked on entry (before sowing, in the future, out of order, impossible counts) |

## Back-test

`node scripts/backtest.mjs <old-engine.js> 300` builds 300 synthetic seasons across five
climates (hot lowland to cool highland), with height gaps between field and weather
grid, unexplained site bias, dry planting in 30% of cases, a 16-day forecast with
growing error and farmer logs with noise and the odd 10-day mistake. Each is scored at
four points: just after sowing, after emergence, after a leaf count and after silking.

| | Before (main) | After |
|---|---|---|
| Mean error of the middle date | 25.5 days | 15.7 days |
| Median error | 20 days | 10 days |
| Bias (positive = predicted late) | +15.8 days | +4.3 days |
| 80% range holds the true date | 35% | 76% |
| After silking: mean error, hit rate | 23.2 days, 15% | 9.8 days, 79% |
| Dry planting: mean error, hit rate | 34.8 days, 12% | 13.4 days, 80% |

Each fix switched off on its own (`ABLATE=...`), all 1,200 scored points:

| Switched off | Mean error | 80% hit rate |
|---|---|---|
| Nothing (all fixes on) | 15.7 d | 76% |
| Field height against the grid | 17.5 d | 71% |
| Drought effects on the date | 20.9 d | 58% |
| Leaf counts | 15.9 d | 77% |
| Two-rate leaf model | 15.7 d | 76% |
| Emergence weight removed (now covered by the heavy-tailed likelihood too) | 15.7 d | 75% |
| Frost, day length, forecast blending | no change (no frost and little day-length change in these climates) | |

Read these with care. The synthetic "true" crop has its own temperature curve, leaf
rate, drought response and dry-planting rule, but it was written by the same person as
the engine and shares its general structure. In particular it includes a drought
effect, so the drought result shows the engine can follow one, not how large the real
effect is. Leaf counts barely help here because the true leaf rate differs from the
engine's; that needs real leaf-count data. The real test is the TAMASA refit.

## Still to do

- Refit the class values, grain fill, leaf rate and stress factors on the TAMASA
  records with the new engine, and check finding 8 there.
- CHIRPS rainfall and a site bias learnt from nearby farmers both need the server.

## Near-certain range (98%)

The app now shows two ranges: "likely" (8 in 10 outcomes) and "almost certainly",
the 1st to 99th percentile stretched or shrunk about the middle date by
`RANGE98_SCALE` so that it holds the true date 98% of the time. There is also a new
record type, the half milk line (mid-dent), which is the strongest single narrowing
step after silking.

`COVERAGE=1 node scripts/backtest.mjs - 300` reports hit rate and width. The scale
factors were set on 600 synthetic seasons and checked on 300 fresh ones
(`SEED_OFFSET=90000`). Average width in days, all five climates (cool highlands make
every range much wider):

| What has been logged | Hit rate of the 98% range | Width now | With neighbour bias and camera logs |
|---|---|---|---|
| Nothing (just sown) | 96% | 114 d | 89 d |
| Emergence | 99% | 99 d | 78 d |
| Leaf count | 97% | 96 d | 78 d |
| Silking | 98% | 65 d | 53 d |
| Half milk line | 99% | 22 d | 20 d |
| All stages | 98% | 79 d | 64 d |
| Silking, lowland sites | 98% | 36 d | 32 d |
| Silking, highland sites | 98% | 99 d | 76 d (95% hit) |

"Neighbour bias" simulates a site offset learnt from nearby fields to ±0.35 °C;
"camera" simulates weekly leaf counts and near-exact flowering and milk-line dates.
Station-corrected weather with a better forecast and 20 years of history added little
on top of neighbour learning in this test. `RANGE98_SCALE` must be refitted on real
records: the tails of real errors (pests, wrong variety, misread stages) are what
decide a 98% range, and synthetic data cannot show them.

## Highland cold stop and learning from nearby seasons

**Cold stop.** In cool highlands grain fill often ends before black layer because it
is too cold for the kernels to keep filling. Once 40% of grain fill is done, a week
with a mean temperature under 11 °C ends it (`COLD_STOP_T`, `COLD_STOP_FRAC`,
`COLD_STOP_DAYS`). These are first guesses and are to be fitted at Holleta and Ambo in
the TAMASA refit. The extra highland grain-fill spread is now 10% of grain fill.

**Learning the site.** Once a season has tasselling, silking, milk line or black layer
logged, the app stores what it learnt about the field's warmth: the site offset after
the height correction (`learnedSiteBias`), with its uncertainty. That estimate is run
without neighbour records, so nothing is counted twice. New seasons on the same field
and fields within 40 km start from these records, pooled by precision with extra
spread for distance and for a field height that is not known (`poolSiteBias`,
`js/learn.js`). A single season cannot tell a cool site from a slow variety, so one
record narrows little; several do. Sharing with other farmers is off by default; when
it is on, only the rounded location and the correction wait in a queue for the
HarvestDay service.

**98% range re-tuned** (`RANGE98_SCALE`: none 1.5, emergence 1.15, leaf count 1.2,
silking 1.1, milk line 0.9). Checked on 300 fresh seasons (`SEED_OFFSET=90000`):

| What has been logged | No neighbours: hit, width | 4 neighbour seasons: hit, width | Neighbours and camera |
|---|---|---|---|
| Nothing (just sown) | 98%, 132 d | 97%, 114 d | 97%, 114 d |
| Emergence | 99%, 102 d | 98%, 88 d | 99%, 87 d |
| Leaf count | 99%, 99 d | 98%, 86 d | 99%, 86 d |
| Silking | 98%, 67 d | 98%, 61 d | 99%, 56 d |
| Half milk line | 99%, 22 d | 98%, 22 d | 99%, 20 d |
| Silking, lowland | 98%, 38 d | 98%, 36 d | 99%, 34 d |
| Silking, highland | 98%, 99 d | 98%, 88 d | 98%, 79 d |

At sowing the tail is heavy: going from 96-97% to 98% widened the range by about two
weeks. Learning from neighbours takes 10-15% off the width at every stage before the
milk line. These are synthetic results; real records will set the final factors.
