// Crop guides: the season programme for each crop as Ghana's research and
// extension services describe it, turned into dated steps for one plot, with
// amounts for its size, the pests to scout for and when to act, and harvest,
// drying and storage targets.
//
// Sources are listed per crop (GUIDES[crop].sources) and shown in the app. The
// guides are advice to adjust with the farm's agronomist and the product label;
// product names are examples, not endorsements. No screen code here, so it can be
// tested on its own (test/guide.test.mjs).
import * as E from './engine.js';
import { CROPS, cropOf } from './crops.js';

// One step of the programme.
//   at: when, as { from: 'start' | 'forcing' | 'harvest', day } (days after; negative = before)
//   job: the kind of work it creates on the board (board.js JOB_TYPES), or null
//   per: amounts for one acre, scaled to the plot: [{ qty, unit, item }]
//   how: what to do, in steps; why: why it matters; key: true when skipping it costs yield
// Pests: look = how to scout; count = a scouting count the app turns into a decision:
//   { n, of, act } = "act when act (share) of n plants show of"
//   act = what to do; products: [{ name, group, phi, rei, note }] (phi days, rei hours)

const SRC = {
  iita25: { t: 'IITA and partners (2025). Guide for Sustainable Maize Production in Ghana', url: 'https://cgspace.cgiar.org/server/api/core/bitstreams/40fbec24-8696-4f7d-b2d1-f6ade042ac7a/content' },
  ofra: { t: 'OFRA, Fertilizer use optimization in Ghana (Chapter 6)', url: 'https://agronomy.unl.edu/sites/unl.edu.ianr.agronomy-horticulture/files/media/file/OFRA%20Chapter%206_Ghana_HR.pdf' },
  sariRice: { t: 'CSIR-SARI. Irrigated rice production manual', url: 'https://farmknowledge.info/sites/default/files/resource/128-SARI-GH-Irrigated-rice-manual.pdf' },
  csirVar: { t: 'CSIR. Crop varieties released and registered in Ghana', url: 'https://www.csir.org.gh/images/new/csir_media/forms/newsletter/crop%20varieties%20released%20and%20registered%20in%20ghana.pdf' },
  icrisat: { t: 'ICRISAT. Handbook on sorghum production', url: 'https://oar.icrisat.org/11531/1/Handbook%20on%20Sorghum%20production%20for%20NE%20printed%20version.pdf' },
  mofaTom: { t: 'MoFA tomato production guide (as published by Agrihome Ghana)', url: 'https://www.agrihomegh.com/tomato-production/' },
  cabiTuta: { t: 'CABI PlantwisePlus. Tomato leafminer (Tuta absoluta) factsheet', url: 'https://plantwiseplusknowledgebank.org/doi/10.1079/pwkb.20237800329' },
  colead: { t: 'COLEACP/COLEAD. Crop protocol for MD2 pineapple', url: 'https://resources.colead.link/en/system/files/file_fields/2020/11/23/pineapplemd2-disclaimer.pdf' },
};

const PPE = 'Gloves, face mask, boots, long sleeves. Wash hands and clothes after.';
const STORE = ['Store only grain that cracks sharply when bitten (about 12 to 13% moisture).', 'Hermetic bags (for example PICS or ZeroFly) or drums for storage over 3 months.', 'Bags on pallets, at least 1 m from walls, in a dry, clean store.'];

export const GUIDES = {
  maize: {
    sources: [SRC.iita25, SRC.ofra],
    setup: [
      ['Spacing', '75 cm between rows; 40 cm in the row with 2 seeds, or 20 cm with 1 seed'],
      ['Seed', '8 to 10 kg an acre, 2.5 to 5 cm deep'],
      ['Germination test', '100 seeds: 85 or more sprout, plant 2 a hole; 70 to 84, plant 3; below 70, change the seed'],
      ['Sowing windows', 'Forest, transition and coastal: end March to end April (major), mid July to early September (minor). Guinea and Sudan savannah: end May to end July'],
    ],
    varieties: [['CSIR-Abontem', 'extra-early, 75 to 80 days'], ['CSIR-Denbea', 'extra-early hybrid, 80 to 85 days'], ['Obatanpa', 'medium, 105 to 110 days'], ['Adikanfo (30Y87)', 'medium hybrid, 105 to 110 days'], ['Gyemedi (SC719)', 'late hybrid, 115 to 120 days']],
    steps: [
      { id: 'herb-pre', at: { from: 'start', day: 0 }, job: 'spray', title: 'Pre-emergence herbicide', how: ['Within 24 hours of sowing, on moist soil.', 'Choose by the weeds you expect (grasses or broadleaves); follow the label rate.'], gear: PPE },
      { id: 'basal', at: { from: 'start', day: 0 }, job: 'feed', key: true, title: 'Basal fertiliser', per: [{ qty: 2, unit: 'bags', item: 'NPK (23-10-5, 25-10-10 or 15-15-15), 50 kg bags' }], how: ['Place 5 cm from the seed and 5 cm deep, then cover.', 'If you could not apply at sowing, apply 10 to 14 days after.'], why: 'Phosphorus and early nitrogen set the number of rows on the cob.' },
      { id: 'gap', at: { from: 'start', day: 10 }, job: 'scout', title: 'Check stand and fill gaps', how: ['Count seedlings in 10 m of row: about 27 hills at 40 cm.', 'Re-sow gaps within 10 days of sowing; later gaps stay small and shade-out.'] },
      { id: 'weed1', at: { from: 'start', day: 17 }, job: 'weed', key: true, title: 'First weeding', how: ['Hoe or use a selective post-emergence herbicide between 14 and 21 days.', 'The first 30 days decide yield; weeds now cost the most.'] },
      { id: 'weed2', at: { from: 'start', day: 32 }, job: 'weed', key: true, title: 'Second weeding', how: ['Between 30 and 35 days, just before top-dressing.', 'Earth up lightly around the stems.'] },
      { id: 'topdress', at: { from: 'start', day: 35 }, job: 'feed', key: true, title: 'Top-dress', per: [{ qty: 1, unit: 'bags', item: 'Sulphate of ammonia, 50 kg (or ½ to 1 bag urea)' }], how: ['5 cm from the plants and 5 cm deep, on moist soil; cover it.', 'Do not top-dress onto dry soil before a dry spell: the nitrogen is lost.'], why: 'Nitrogen at 5 to 6 weeks sets cob size and grain fill.' },
      { id: 'striga', at: { from: 'start', day: 50 }, job: 'weed', title: 'Pull Striga before it flowers', how: ['Uproot and destroy Striga plants before they flower and seed.', 'Next season rotate with groundnut, soybean or cowpea, not sorghum or millet.'] },
      { id: 'harvest-check', at: { from: 'harvest', day: -14 }, job: 'scout', title: 'Check for the black layer', how: ['Break 5 cobs and look at the base of kernels from the middle: a black layer means the grain is mature (about 25 to 32% moisture).', 'Leave cobs to dry on the plant or harvest and dry 1 to 2 weeks before shelling.'] },
      { id: 'harvest', at: { from: 'harvest', day: 0 }, job: 'harvest', key: true, title: 'Harvest and dry', how: ['Harvest when husks are dry. Do not leave cobs in the rain.', 'Shell, then sun-dry at least 2 days on tarpaulins to 13% moisture; turn often and cover at night.'] },
    ],
    pests: [
      { name: 'Fall armyworm', when: [7, 60], look: 'Fresh window-pane holes and sawdust-like frass in the funnel. Check 10 plants in a row at 10 places.', count: { n: 100, of: 'plants with larvae or fresh damage', act: 0.2 }, act: ['Squash egg masses and young larvae when few.', 'Above the threshold: spray into the funnel early morning or evening; rotate product groups.'], products: [{ name: 'Emamectin benzoate', group: 'IRAC 6', phi: null, rei: null, note: 'example; intervals from the label' }, { name: 'Bacillus thuringiensis', group: 'IRAC 11A', phi: 0, rei: 4, note: 'biological, best on young larvae' }] },
      { name: 'Stem borer', when: [20, 80], look: 'Small holes in the leaves in a row, frass at the stem; broken tassels or stems later.', act: ['Destroy stalks and stubble after harvest.', 'Spray only on heavy early attack; follow the label.'] },
      { name: 'Striga', when: [35, 80], look: 'Small plants with pink-purple flowers at the base of maize; stunted, yellow maize.', act: ['Pull before flowering.', 'Rotate with legumes; use tolerant varieties.'] },
      { name: 'Maize streak virus', when: [7, 45], look: 'Broken yellow streaks along the leaves; spread by leafhoppers.', act: ['Use tolerant varieties (most CSIR releases are).', 'Avoid late sowing next to older maize.'] },
    ],
    harvest: { signs: ['Black layer at the base of the kernels', 'Husks dry and brown, cobs hang down'], moisture: 13, drying: ['Dry cobs 1 to 2 weeks before shelling.', 'Sun-dry shelled grain on tarpaulins at least 2 days to 13%.', 'Cover at night and when rain threatens.'], storage: STORE },
    water: [['Sowing to knee high', 'Moist soil for even emergence; tolerates short dry spells.'], ['Tasselling and silking', 'Most sensitive: 2 dry, hot days now can cost a third of the yield.'], ['Grain fill', 'Still needs water until the milk line is half-way.']],
  },

  rice: {
    sources: [SRC.sariRice, SRC.ofra, SRC.csirVar],
    setup: [
      ['Start date', 'The day the nursery was sown; transplant about 3 weeks later'],
      ['Nursery seed', '20 kg an acre, certified. Soak overnight, discard floaters, keep 48 hours on a wet sack in shade until sprouted'],
      ['Nursery beds', 'Up to 1 m wide and 10 m long; rows 5 cm apart; ½ kg NPK 15-15-15 per 5 m² bed at 7 and 14 days'],
      ['Transplanting', '21 days after emergence, 2 seedlings a hill, 20 × 20 cm, marked with a knotted rope'],
    ],
    varieties: [['AGRA rice', 'forest, Guinea and coastal savannah'], ['CRI-Amankwatia', 'lowland, 115 to 120 days'], ['Gbewaa', 'lowland and irrigated, 110 to 115 days'], ['Nabogo', 'lowland and irrigated, 120 to 130 days'], ['NERICA 1 and 2', 'upland, 90 to 100 days']],
    steps: [
      { id: 'nursery-feed', at: { from: 'start', day: 7 }, job: 'feed', title: 'Feed the nursery', per: [{ qty: 0.5, unit: 'kg', item: 'NPK 15-15-15 per 5 m² bed (again at day 14)' }], how: ['Between the nursery rows, then water.'] },
      { id: 'puddle', at: { from: 'start', day: 18 }, job: null, title: 'Repair bunds, puddle and level', how: ['Close leaks in the bunds; a level field needs less water and fewer weeds.'] },
      { id: 'basal', at: { from: 'start', day: 22 }, job: 'feed', key: true, title: 'Basal fertiliser at the second puddling', per: [{ qty: 3, unit: 'bags', item: 'NPK 23-10-5 or 15-15-15, 50 kg bags' }], how: ['Broadcast and mix into the moist mud at the second puddling.'] },
      { id: 'transplant', at: { from: 'start', day: 23 }, job: null, key: true, title: 'Transplant', how: ['2 seedlings a hill at 20 × 20 cm.', 'Keep spare seedlings for gap filling.'] },
      { id: 'herb', at: { from: 'start', day: 23 }, job: 'spray', title: 'Pre-emergence herbicide', how: ['On the day of transplanting or the day after; selective for rice.'], gear: PPE },
      { id: 'gapfill', at: { from: 'start', day: 31 }, job: null, title: 'Fill gaps', how: ['8 days after transplanting, from the spare seedlings.'] },
      { id: 'td1', at: { from: 'start', day: 43 }, job: 'feed', key: true, title: 'Top-dress at tillering', per: [{ qty: 0.5, unit: 'bags', item: 'Urea, 50 kg (or 1 bag sulphate of ammonia)' }], how: ['Clear weeds first.', 'Drain 2 to 3 days before, apply late afternoon on moist soil, let water back in 1 to 2 days after.', 'Never apply into standing water.'] },
      { id: 'weed', at: { from: 'start', day: 40 }, job: 'weed', title: 'Hand-weed', how: ['Weeds show from about 3 weeks after transplanting; weed before each top-dress.', 'Remove off-types and sick plants.'] },
      { id: 'td2', at: { from: 'start', day: 63 }, job: 'feed', key: true, title: 'Top-dress at panicle start', per: [{ qty: 0.5, unit: 'bags', item: 'Urea, 50 kg (or 1 bag sulphate of ammonia)' }], how: ['Same as the first: drain, apply on moist soil, re-flood.'], why: 'Nitrogen at panicle start sets the number of grains per panicle.' },
      { id: 'birds', at: { from: 'harvest', day: -28 }, job: 'scout', title: 'Guard against birds', how: ['From flowering to harvest; scare early morning and late afternoon.'] },
      { id: 'drain', at: { from: 'harvest', day: -14 }, job: null, key: true, title: 'Drain the field', how: ['2 weeks before harvest, so grain ripens evenly and the field carries people or a combine.'] },
      { id: 'harvest', at: { from: 'harvest', day: 0 }, job: 'harvest', key: true, title: 'Harvest', how: ['About 4 weeks after flowering, when panicles are brown and grains are firm to the bite.', 'Thresh on a tarpaulin; never drive over the panicles.'] },
    ],
    pests: [
      { name: 'Stem borer', when: [25, 100], look: 'Dead hearts (centre leaf dries) at tillering; white empty heads later.', act: ['Clear stubble after harvest; plant on time with neighbours.', 'Spray only at heavy dead-heart counts; follow the label.'] },
      { name: 'African rice gall midge', when: [25, 70], look: 'Onion-like silver tubes instead of tillers.', act: ['Avoid late transplanting; use tolerant varieties.'] },
      { name: 'Rice blast', when: [20, 120], look: 'Diamond-shaped grey spots with brown edges on leaves; broken necks at heading.', act: ['Resistant varieties; treat seed; avoid too much nitrogen.'] },
      { name: 'Birds and rodents', when: [70, 130], look: 'Grain stripped from panicles; cut tillers near bunds.', act: ['Scare birds at grain fill; keep bunds clean.'] },
    ],
    harvest: { signs: ['Panicles brown and bent', 'Grains firm to the bite; some grain stays on the palm when a panicle is squeezed'], moisture: 14, drying: ['Dry paddy to about 14% before milling; it rattles and is hard to bite.', 'For storage before milling, dry to about 12%.', 'Parboil before milling to cut breakage.'], storage: ['Bags on pallets or a raised platform, off the floor.', 'Keep away from bush fires: gather cut panicles to a safe place.'] },
    water: [['Transplanting to tillering', 'Shallow water, 2 to 5 cm; drain 2 to 3 days before each top-dress.'], ['Panicle start to flowering', 'Keep water on: the most sensitive period.'], ['Grain fill', 'Keep moist; drain 2 weeks before harvest.']],
  },

  sorghum: {
    sources: [SRC.icrisat, SRC.ofra, SRC.csirVar],
    setup: [
      ['Spacing', '75 cm between rows, 25 to 30 cm in the row; 3 to 5 seeds a hole, 5 cm deep; thin to 2 plants at 2 weeks'],
      ['Seed', '3.5 to 4 kg an acre, dressed with a fungicide'],
      ['Rotation', 'Grow sorghum on the same field once in 4 years at most; follow cotton, groundnut, cowpea or pigeon pea'],
    ],
    varieties: [['Kapaala', '100 to 110 days'], ['Kadaga', '100 to 110 days'], ['Framida', '100 to 110 days, Striga tolerant'], ['Dorado', '110 to 115 days'], ['Naga White', '95 days']],
    steps: [
      { id: 'basal', at: { from: 'start', day: 0 }, job: 'feed', key: true, title: 'Basal fertiliser', per: [{ qty: 1.6, unit: 'bags', item: 'NPK 15-15-15, 50 kg bags' }], how: ['At sowing, beside the seed hole. On poor sandy soils add 1 to 2 tonnes of manure at land preparation.', 'Micro-dose option: 2 bottle-caps of NPK in a 5 cm hole beside each hill, 5 to 10 days after emergence.'] },
      { id: 'thin', at: { from: 'start', day: 14 }, job: null, key: true, title: 'Thin and fill gaps', how: ['Leave 2 plants a hill. Transplant thinnings into gaps on a wet evening.'] },
      { id: 'weed1', at: { from: 'start', day: 21 }, job: 'weed', key: true, title: 'First weeding', how: ['The first 6 weeks decide yield.'] },
      { id: 'weed2', at: { from: 'start', day: 42 }, job: 'weed', title: 'Second weeding and Striga pulling', how: ['Pull Striga before it flowers and burn it.'] },
      { id: 'topdress', at: { from: 'start', day: 35 }, job: 'feed', key: true, title: 'Top-dress before flowering', per: [{ qty: 0.8, unit: 'bags', item: 'Urea, 50 kg' }], how: ['4 to 5 weeks after sowing, on moist soil, covered.'] },
      { id: 'birds', at: { from: 'harvest', day: -35 }, job: 'scout', title: 'Guard against birds', how: ['From grain fill to harvest. Bird damage is heaviest on early or isolated fields.'] },
      { id: 'harvest', at: { from: 'harvest', day: 0 }, job: 'harvest', key: true, title: 'Harvest', how: ['When the grain is hard and the tip where it joins the head is brown-black; lower leaves dry.', 'Harvest promptly: some varieties shatter.'] },
    ],
    pests: [
      { name: 'Sorghum midge', when: [55, 80], look: 'Tiny orange flies on heads at flowering; empty, chaffy grains.', act: ['Sow early and at the same time as neighbours.', 'Insecticides only for late plantings.'] },
      { name: 'Stem borer', when: [20, 80], look: 'Holes in the whorl leaves, dead hearts, broken stems.', act: ['Burn or plough in dry stalks after harvest; sow early.'] },
      { name: 'Head bugs', when: [60, 95], look: 'Small bugs on heads at the milky stage; shrivelled, mouldy grain.', act: ['Open-headed, tolerant varieties.'] },
      { name: 'Striga', when: [30, 80], look: 'Pink-purple flowered plants at the base; stunted sorghum.', act: ['Pull before flowering; rotate with legumes; Striga-tolerant varieties.'] },
      { name: 'Birds', when: [75, 115], look: 'Grain pecked from heads.', act: ['Scare at dawn and dusk; harvest promptly.'] },
      { name: 'Anthracnose and smut', when: [30, 100], look: 'Red-purple leaf spots; black powdery galls in the head.', act: ['Treat seed; burn smut heads; rotate.'] },
    ],
    harvest: { signs: ['Grain hard, dark spot where it joins the head', 'Lower leaves dry'], moisture: 12, drying: ['Dry heads in the field or on a clean floor before threshing.', 'Thresh by beating and winnow.'], storage: [...STORE, 'Weevils cannot feed below 9% moisture.'] },
    water: [['Sowing to 6 weeks', 'Tolerates dry spells once established.'], ['Booting and flowering', 'Most sensitive to drought.']],
  },

  millet: {
    sources: [SRC.ofra, SRC.icrisat],
    setup: [
      ['Spacing', '75 cm between rows, 30 to 50 cm in the row; thin to 2 to 3 plants a hill at 2 weeks'],
      ['Seed', 'About 2 kg an acre, dressed against downy mildew'],
      ['Rotation', 'Follow cowpea or groundnut; avoid following sorghum or millet'],
    ],
    varieties: [['Early improved millet (CSIR-SARI)', 'ask the district office for the local release'], ['Local late millet', 'day-length sensitive; flowers near the end of the rains']],
    steps: [
      { id: 'basal', at: { from: 'start', day: 7 }, job: 'feed', key: true, title: 'Micro-dose fertiliser', per: [{ qty: 0.5, unit: 'bags', item: 'NPK 15-15-15, 50 kg (about 2 bottle-caps a hill)' }], how: ['2 bottle-caps in a 5 cm hole beside each hill, 5 to 10 days after emergence.'] },
      { id: 'thin', at: { from: 'start', day: 14 }, job: null, key: true, title: 'Thin and fill gaps', how: ['Leave 2 to 3 plants a hill; pull and burn plants with downy mildew.'] },
      { id: 'weed1', at: { from: 'start', day: 20 }, job: 'weed', key: true, title: 'First weeding', how: ['Weeding in the first 4 weeks gives the biggest return.'] },
      { id: 'topdress', at: { from: 'start', day: 30 }, job: 'feed', title: 'Top-dress', per: [{ qty: 0.5, unit: 'bags', item: 'Urea, 50 kg (1 bottle-cap a hill)' }], how: ['On moist soil, 4 to 5 weeks after sowing.'] },
      { id: 'weed2', at: { from: 'start', day: 40 }, job: 'weed', title: 'Second weeding and Striga pulling', how: ['Pull Striga before it flowers.'] },
      { id: 'birds', at: { from: 'harvest', day: -30 }, job: 'scout', title: 'Guard against birds', how: ['From grain fill to harvest.'] },
      { id: 'harvest', at: { from: 'harvest', day: 0 }, job: 'harvest', key: true, title: 'Harvest heads', how: ['When grains are hard and show a dark spot at the base.', 'Dry heads well before threshing.'] },
    ],
    pests: [
      { name: 'Downy mildew', when: [7, 45], look: 'Yellow streaked leaves with white down underneath; heads turn leafy.', act: ['Treated seed; pull and burn affected plants early.'] },
      { name: 'Millet head miner', when: [45, 80], look: 'Spiral lines on the head; grains missing in a track.', act: ['Early sowing; destroy stalks after harvest.'] },
      { name: 'Striga', when: [30, 80], look: 'Pink-purple flowered plants at the base.', act: ['Pull before flowering; rotate with legumes.'] },
      { name: 'Birds', when: [55, 100], look: 'Grain pecked from heads.', act: ['Scare at dawn and dusk; harvest promptly.'] },
    ],
    harvest: { signs: ['Grain hard, dark spot at its base', 'Heads dry'], moisture: 12, drying: ['Dry heads on a raised platform; thresh when brittle.'], storage: STORE },
    water: [['Booting and flowering', 'Most sensitive to drought.']],
  },

  tomato: {
    sources: [SRC.mofaTom, SRC.cabiTuta],
    setup: [
      ['Start date', 'The day the seedlings went into the field'],
      ['Nursery', 'About 150 g seed an acre. Beds 1.2 m wide, solarised 5 to 8 weeks; drills 10 cm apart; prick out at the first true leaf'],
      ['Seedlings', 'Transplant 3 to 4 weeks after emergence at 5 leaves; feed 5 g/L NPK 15-15-15 two weeks before; harden off for 1 week in full sun'],
      ['Spacing', '60 × 30 cm in the dry season, 60 × 60 cm in the rains'],
      ['Rotation', '4 to 6 years without tomato, pepper, garden egg or potato on wilt-prone fields; rotate with cereals or legumes'],
    ],
    varieties: [['Pectomech VF', 'processing, open-pollinated'], ['Roma VFN', 'processing, nematode tolerant'], ['Tropimech', 'heat tolerant'], ['Rio Grande', 'processing'], ['Hybrids such as Lindo, Jaguar', 'higher yield, buy fresh seed each season']],
    steps: [
      { id: 'manure', at: { from: 'start', day: -14 }, job: 'feed', title: 'Manure at land preparation', per: [{ qty: 10, unit: 'tonnes', item: 'Well-rotted poultry manure' }], how: ['Work in well before transplanting; fresh manure burns roots.'] },
      { id: 'herb', at: { from: 'start', day: -3 }, job: 'spray', title: 'Pre-emergence herbicide', how: ['3 to 4 days before transplanting, on moist soil.'], gear: PPE },
      { id: 'gap', at: { from: 'start', day: 7 }, job: 'scout', title: 'Replace dead seedlings', how: ['From spare seedlings, in the evening; water in.'] },
      { id: 'npk', at: { from: 'start', day: 14 }, job: 'feed', key: true, title: 'NPK, first half', per: [{ qty: 1.6, unit: 'bags', item: 'NPK 15-15-15, 50 kg' }], how: ['Ring 8 to 10 cm from the stem, covered, then water.', 'The second half follows a week later.'] },
      { id: 'stake', at: { from: 'start', day: 14 }, job: null, key: true, title: 'Stake and tie', how: ['Stakes about 1.2 m before plants fall over; tie loosely in a figure of eight.', 'Staking keeps fruit off the soil and cuts rot and blight.'] },
      { id: 'npk2', at: { from: 'start', day: 21 }, job: 'feed', key: true, title: 'NPK, second half', per: [{ qty: 1.6, unit: 'bags', item: 'NPK 15-15-15, 50 kg' }], how: ['As before.'] },
      { id: 'mulch', at: { from: 'start', day: 21 }, job: 'weed', title: 'Weed and mulch', how: ['Shallow hoeing only; deep hoeing cuts roots.', 'Dry grass mulch keeps moisture even and stops soil splash.'] },
      { id: 'kno3', at: { from: 'start', day: 30 }, job: 'feed', key: true, title: 'Potassium at flowering', per: [{ qty: 0.8, unit: 'bags', item: 'Potassium nitrate, 50 kg' }], how: ['Weeks 4 to 5. Add a foliar boron spray if flowers drop.'], why: 'Potassium sets fruit size, colour and keeping quality.' },
      { id: 'soa', at: { from: 'start', day: 45 }, job: 'feed', title: 'Sulphate of ammonia, split', per: [{ qty: 0.8, unit: 'bags', item: 'Sulphate of ammonia, 50 kg, in two halves 1 week apart' }], how: ['Weeks 6 to 8, around the plants, watered in.'] },
      { id: 'harvest', at: { from: 'harvest', day: 0 }, job: 'harvest', key: true, title: 'First picking', how: ['Pick at mature green or first colour for distant markets; firm red for local sale.', 'Pick every 3 to 4 days, in the cool of the morning; keep fruit in shade.'] },
    ],
    pests: [
      { name: 'Tomato leaf miner (Tuta absoluta)', when: [-21, 120], look: 'Twice a week: pale blotch mines in leaves, holes in fruit, small grey moths. Pheromone traps for early warning.', count: { n: 20, of: 'plants with fresh mines', act: 0.1 }, act: ['Use clean seedlings; net the nursery.', 'Pick and bury (over 50 cm deep) or burn mined leaves and fruit.', 'Act at 1 to 3 moths a trap a day, or fresh mines on several plants.', 'Rotate product groups; never more than 3 sprays of one group a season.'], products: [{ name: 'Emamectin benzoate', group: 'IRAC 6', phi: 5, rei: 24, note: '15 ml in 15 L; up to 3 a season' }, { name: 'Chlorfenapyr', group: 'IRAC 13', phi: 3, rei: 24, note: '15 ml in 15 L; up to 3 a season' }, { name: 'Neem oil (azadirachtin)', group: 'botanical', phi: 0, rei: 4, note: '30 ml of 1% in 15 L' }] },
      { name: 'Whitefly and leaf curl virus', when: [0, 60], look: 'Tiny white flies under leaves; young leaves curl and yellow.', act: ['Pull and destroy curled plants early; yellow sticky traps; avoid planting next to old tomato.'] },
      { name: 'Fruit worm', when: [30, 120], look: 'Round holes in green fruit with a caterpillar inside.', act: ['Remove holed fruit; Bacillus thuringiensis on young larvae.'] },
      { name: 'Early and late blight', when: [10, 120], look: 'Brown spots with rings (early); dark greasy patches spreading fast in cool wet weather (late).', act: ['Stake and mulch; remove lower leaves; protectant fungicide before rain spells.'] },
      { name: 'Bacterial wilt', when: [10, 90], look: 'Plants wilt green in the heat and do not recover; slime from a cut stem in water.', act: ['Remove and burn wilted plants; long rotation; no tomato after pepper or garden egg.'] },
      { name: 'Blossom-end rot', when: [35, 100], look: 'Dark sunken patch at the bottom of fruit.', act: ['Even watering and mulch; it is a calcium supply problem, not a disease.'] },
    ],
    harvest: { signs: ['Mature green: jelly in the seeds, a star of colour at the bottom', 'Breaker: first pink'], moisture: null, drying: ['Sort out damaged and diseased fruit at the field.', 'Pack in clean crates lined with dry straw or foam; never overfill.', 'Keep in shade; move to market the same day.'], storage: ['Mature green fruit keeps about 2 weeks in a cool, shaded store.'] },
    water: [['Transplanting to flowering', 'Water often in small amounts until roots spread.'], ['Flowering and fruit set', 'Most critical: dry soil drops flowers.'], ['Fruiting', 'Keep moisture even; swings crack fruit and cause blossom-end rot.']],
  },

  pineapple: {
    sources: [SRC.colead],
    setup: [
      ['Planting material', 'Suckers or slips of 250 to 450 g; crowns 175 to 575 g. Plant each size group in its own block so the plot can be forced together'],
      ['Treatment', 'Dip planting material against heart rot and mealybugs; plant the day after'],
      ['Layout', 'Double rows 41 to 46 cm apart, 25 cm in the row, beds 1.12 m centre to centre: about 28,000 plants an acre (export MD2)'],
      ['Soil', 'pH 5.0 to 6.5, well drained, slopes of 2% or less; heart rot follows standing water'],
    ],
    varieties: [['MD2', 'export, sweet, sensitive to heart rot'], ['Smooth Cayenne', 'processing and juice'], ['Sugarloaf', 'local market, white flesh']],
    steps: [
      { id: 'granular', at: { from: 'start', day: 15 }, job: 'feed', key: true, title: 'Granular fertiliser', how: ['Rate from your fertiliser programme or soil test.', 'Into the base leaves of each plant, about 15 days after planting.'] },
      { id: 'foliar', at: { from: 'start', day: 30 }, job: 'feed', title: 'Foliar feeding, every 15 days', every: 15, how: ['Spray nitrogen and potassium every 15 days until forcing; potassium may continue until 15 days after forcing.'] },
      { id: 'weigh', at: { from: 'start', day: 180 }, job: 'scout', title: 'Start weighing plants', how: ['From 6 months, pull and weigh 10 plants every 2 weeks; weekly once they average 2.2 kg.', 'Force when they average 2.3 to 2.5 kg (ratoon 1.8 to 1.9 kg).'] },
      { id: 'force', at: { from: 'forcing', day: 0 }, job: 'force', key: true, title: 'Force flowering', per: [{ qty: 14, unit: 'kg', item: 'Calcium carbide a round (0.5 g a plant at 28,000 plants an acre)' }], how: ['Calcium carbide: 0.5 g into the heart of each plant, between 8 pm and 6 am, with water in the heart. Repeat 5 days later.', 'Ethephon: mix with urea and calcium carbonate by the label; spray at night or early morning.'], gear: 'Gloves and eye cover. Carbide burns the heart if too much or too dry.' },
      { id: 'force-check', at: { from: 'forcing', day: 15 }, job: 'scout', title: 'Check forcing worked', how: ['About 15 days after forcing, look for the closed red heart. Re-force blocks with poor response.'] },
      { id: 'mealy', at: { from: 'forcing', day: 125 }, job: 'scout', title: 'Mealybug check before ripening', how: ['Look under the base leaves and on fruit; control the ants that farm them.'] },
      { id: 'ripe-check', at: { from: 'forcing', day: 135 }, job: 'scout', key: true, title: 'Start ripeness checks', how: ['From 130 to 140 days after forcing, cut sample fruit every 5 days, then every 2 days.', 'Ready when flesh translucence is 0.7 to 1.0 and sugar (Brix) at least 14.'] },
      { id: 'harvest', at: { from: 'harvest', day: 0 }, job: 'harvest', key: true, title: 'Harvest', how: ['Cut with 2 to 3 cm of stalk; keep the crown on for fresh market.', 'Handle like eggs; keep in shade; grade by weight.'] },
    ],
    pests: [
      { name: 'Mealybug wilt', when: [0, 600], look: 'Red-yellow leaves that bend down from the tips; white mealybugs at the base; ants.', act: ['Control ants with baits; treat planting material; destroy abandoned fields nearby.'] },
      { name: 'Heart rot (Phytophthora)', when: [0, 300], look: 'Centre leaves pull out easily with a foul-smelling rotten base.', act: ['Drainage and raised beds; dip planting material; never carbide on dry hearts.'] },
      { name: 'Nematodes and symphylids', when: [30, 300], look: 'Stunted, red plants with few, damaged roots.', act: ['Sample roots at 1.5 and 3.5 months; rotate; clean planting material.'] },
      { name: 'Sunburn', when: [150, 600], look: 'Yellow-white scald on the sunny side of fruit.', act: ['Shade fruit with straw or paper caps in the hot season.'] },
    ],
    harvest: { signs: ['Translucence 0.7 to 1.0 and Brix 14 or more', 'Shell colour changing at the base (for local markets)'], moisture: null, drying: ['Grade by weight and shell colour; pack upright.'], storage: ['Pineapple does not ripen further after harvest; sell or cool quickly.'] },
    water: [['After planting', 'Moist soil for rooting; pineapple then tolerates dry spells.'], ['Flowering and fruit fill', 'Water in long dry spells for fruit size.']],
  },
};

// ---------- the programme for one plot ----------
// anchors: { start, forcing (ISO or null), harvest (ISO, start of the harvest window, or null) }
export function anchorsOf(f, harvestStart = f.plot?.harvest?.start || null) {
  const forcingLog = (f.logs || []).find((l) => l.type === 'forcing')?.date || null;
  let forcing = forcingLog;
  if (!forcing && cropOf(f) === 'pineapple') {
    const cls = CROPS.pineapple.classes[f.cls] || CROPS.pineapple.classes.md2;
    forcing = E.addDays(f.sowing, cls.days.forcing);
  }
  return { start: f.sowing, forcing, harvest: harvestStart, forcingPlanned: !forcingLog };
}
const scale = (per, acres) => (per || []).map((x) => ({ ...x, total: acres > 0 ? Math.round(x.qty * acres * 10) / 10 : null }));

// Every step with its date and whether the work is already recorded.
// Returns [{ ...step, date, done, doneDate, amounts, state: 'done' | 'missed' | 'late' | 'now' | 'soon' | 'later' }]
// 'missed': more than 3 weeks past and not recorded; kept in the programme, not nagged about.
export function programme(f, { today, harvestStart } = {}) {
  const G = GUIDES[cropOf(f)];
  if (!G) return [];
  const A = anchorsOf(f, harvestStart);
  const jobs = (f.jobs || []).filter((j) => !j.void);
  const used = new Set();
  const out = [];
  for (const s of G.steps) {
    const base = A[s.at.from];
    if (!base) continue;
    const date = E.addDays(base, s.at.day);
    // a record of the same kind of work within 10 days either side counts as done
    let done = null;
    if (s.job) done = jobs.find((j) => !used.has(j.id) && (j.step === s.id || (j.type === s.job && !j.step && Math.abs(E.diffDays(j.date, date)) <= 10)));
    if (!done) done = jobs.find((j) => j.step === s.id);
    if (done) used.add(done.id);
    const d = E.diffDays(date, today);
    const state = done ? 'done' : d < -21 ? 'missed' : d < -3 ? 'late' : d <= 3 ? 'now' : d <= 14 ? 'soon' : 'later';
    out.push({ ...s, date, done: !!done, doneDate: done?.date || null, amounts: scale(s.per, +f.acres || 0), state, planned: s.at.from === 'forcing' && A.forcingPlanned });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// The pests to look for now: those whose window (days after the start) holds today.
export function pestsNow(f, today) {
  const G = GUIDES[cropOf(f)];
  if (!G) return [];
  const age = E.diffDays(today, f.sowing);
  return G.pests.filter((p) => age >= p.when[0] && age <= p.when[1]);
}

// A scouting count turned into a decision. Returns { share, finding: 'none' | 'watch' | 'act', text }
export function judgeCount(pest, seen, n = pest.count?.n) {
  if (!pest?.count || !(n > 0) || !(seen >= 0)) return null;
  const share = Math.min(1, seen / n);
  const finding = share === 0 ? 'none' : share >= pest.count.act ? 'act' : 'watch';
  const pct = Math.round(share * 100), lim = Math.round(pest.count.act * 100);
  return { share, finding, text: finding === 'act' ? `${pct}% of plants, at or above the ${lim}% action level. Act now.` : finding === 'watch' ? `${pct}% of plants, below the ${lim}% action level. Check again in a few days.` : 'None found.' };
}

// Inputs the whole farm needs for the steps still to come, by item, for a buying list.
export function inputsNeeded(fields, { today, within = 60 } = {}) {
  const until = E.addDays(today, within);
  const need = new Map();
  for (const f of fields) {
    for (const s of programme(f, { today })) {
      if (s.done || s.date > until || s.date < E.addDays(today, -14)) continue;
      for (const a of s.amounts) {
        const k = `${a.item}|${a.unit}`;
        const x = need.get(k) || { item: a.item, unit: a.unit, total: 0, plots: [], first: s.date, unknownSize: false };
        if (a.total == null) x.unknownSize = true; else x.total += a.total;
        x.plots.push(f.name); if (s.date < x.first) x.first = s.date;
        need.set(k, x);
      }
    }
  }
  return [...need.values()].map((x) => ({ ...x, total: Math.round(x.total * 10) / 10 })).sort((a, b) => a.first.localeCompare(b.first));
}

// The step a job most likely belongs to, so a worker's card can show its "how".
export function stepFor(f, jobType, today) {
  return programme(f, { today }).find((s) => s.job === jobType && !s.done && s.state !== 'later') || null;
}

// The fertiliser and weeding routine the plot board follows, from the guide's
// steps counted from the start date (steps before the start are planning only).
export function routine(crop) {
  const G = GUIDES[crop];
  if (!G) return null;
  const fromStart = G.steps.filter((s) => s.at.from === 'start' && s.at.day >= 0 && !s.every);
  return {
    feed: fromStart.filter((s) => s.job === 'feed').map((s) => ({ day: s.at.day, label: s.title, step: s.id })),
    weedAt: fromStart.filter((s) => s.job === 'weed').map((s) => s.at.day),
  };
}
