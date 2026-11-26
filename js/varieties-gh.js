// Maize varieties released in Ghana, for the variety picker and seed-bag scanning.
//
// NEEDS CHECKING WITH CSIR-CRI, CSIR-SARI AND MoFA BEFORE LAUNCH. Names, maturity
// groups and days to maturity below are from general knowledge of the national
// releases, not from the official variety catalogue. `verified: false` marks every
// entry until someone has checked it against the catalogue; the picker says so.
//
//   group  CSIR maturity group as printed on bags: extra-early (about 80 to 85 days),
//          early (about 90 to 95), intermediate (about 105 to 110), late (115 or more)
//   days   typical days from sowing to maturity in the forest and transition zones
//   cls    the engine's heat-need class used as the starting estimate. The engine's
//          classes were fitted on East African trials and have no extra-early class,
//          so extra-early maps to early. A refit on Ghana trial records is needed.
//   aliases  other spellings seen on bags and in the market, used by the scanner
//
// Only the variety name is used; nothing here is sent anywhere.

export const GROUPS = {
  'extra-early': { label: 'Extra-early', cls: 'early' },
  early: { label: 'Early', cls: 'early' },
  intermediate: { label: 'Medium', cls: 'medium' },
  late: { label: 'Late', cls: 'late' },
};

export const GH_VARIETIES = [
  { name: 'Obatanpa', aliases: ['Obaatanpa', 'Obatanpa GH', 'Obatampa'], group: 'intermediate', days: 110, type: 'OPV, white, QPM', breeder: 'CSIR-CRI' },
  { name: 'Mamaba', aliases: [], group: 'intermediate', days: 110, type: 'hybrid, white, QPM', breeder: 'CSIR-CRI' },
  { name: 'Dadaba', aliases: [], group: 'intermediate', days: 110, type: 'hybrid, white, QPM', breeder: 'CSIR-CRI' },
  { name: 'Cidaba', aliases: [], group: 'intermediate', days: 110, type: 'hybrid, white, QPM', breeder: 'CSIR-CRI' },
  { name: 'Etubi', aliases: [], group: 'intermediate', days: 110, type: 'hybrid, white, QPM', breeder: 'CSIR-CRI' },
  { name: 'Golden Jubilee', aliases: ['Golden Jubillee'], group: 'intermediate', days: 110, type: 'OPV, yellow, QPM', breeder: 'CSIR-CRI' },
  { name: 'Abeleehi', aliases: ['Abelehi'], group: 'intermediate', days: 105, type: 'OPV, white', breeder: 'CSIR-CRI' },
  { name: 'Safita-2', aliases: ['Safita 2', 'Safita'], group: 'intermediate', days: 105, type: 'OPV, white', breeder: 'CSIR-CRI' },
  { name: 'Okomasa', aliases: [], group: 'late', days: 120, type: 'OPV, white', breeder: 'CSIR-CRI' },
  { name: 'Aburohemaa', aliases: ['Abrohemaa', 'Aburohema'], group: 'early', days: 95, type: 'OPV, white, QPM', breeder: 'CSIR-CRI' },
  { name: 'Omankwa', aliases: ['Omankwaa'], group: 'early', days: 90, type: 'OPV, white, QPM', breeder: 'CSIR-CRI' },
  { name: 'Dorke SR', aliases: ['Dorke'], group: 'early', days: 95, type: 'OPV, white', breeder: 'CSIR-CRI' },
  { name: 'Abontem', aliases: [], group: 'extra-early', days: 80, type: 'OPV, yellow', breeder: 'CSIR-CRI' },
  { name: 'Akposoe', aliases: ['Akposo'], group: 'extra-early', days: 80, type: 'OPV, white, QPM', breeder: 'CSIR-CRI' },
  { name: 'Sanzal-Sima', aliases: ['Sanzal Sima', 'Sanzalsima'], group: 'early', days: 90, type: 'OPV, white', breeder: 'CSIR-SARI' },
  { name: 'Wang Dataa', aliases: ['Wang-Dataa', 'Wangdataa'], group: 'early', days: 90, type: 'OPV, white', breeder: 'CSIR-SARI' },
  { name: 'Bihilifa', aliases: ['Bihilfa'], group: 'early', days: 95, type: 'OPV, white', breeder: 'CSIR-SARI' },
  { name: 'Ewul-Boyu', aliases: ['Ewul Boyu', 'Ewulboyu'], group: 'intermediate', days: 105, type: 'OPV, white', breeder: 'CSIR-SARI' },
].map((v) => ({ ...v, cls: GROUPS[v.group].cls, country: 'GH', verified: false }));

// Seed kept from the farmer's own harvest has no bag to scan. It is a real answer,
// not "unknown": the engine starts from all classes, but the field records it.
export const SAVED_SEED = 'Saved seed';

export const byName = (name) => GH_VARIETIES.find((v) => v.name === name) || null;
