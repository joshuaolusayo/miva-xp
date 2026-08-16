/**
 * Curated 3-letter codes for Nigerian states + FCT, used to generate
 * human-readable Centre IDs (e.g. CBT-LAG-00027 — spec section 5).
 * Falls back to the first 3 letters of the state name for anything not
 * in this list, so onboarding never blocks on an unmapped state.
 */
const STATE_CODES: Record<string, string> = {
  abia: 'ABI',
  adamawa: 'ADA',
  'akwa ibom': 'AKW',
  anambra: 'ANA',
  bauchi: 'BAU',
  bayelsa: 'BAY',
  benue: 'BEN',
  borno: 'BOR',
  'cross river': 'CRO',
  delta: 'DEL',
  ebonyi: 'EBO',
  edo: 'EDO',
  ekiti: 'EKI',
  enugu: 'ENU',
  'federal capital territory': 'ABJ',
  fct: 'ABJ',
  abuja: 'ABJ',
  gombe: 'GOM',
  imo: 'IMO',
  jigawa: 'JIG',
  kaduna: 'KAD',
  kano: 'KAN',
  katsina: 'KAT',
  kebbi: 'KEB',
  kogi: 'KOG',
  kwara: 'KWR',
  lagos: 'LAG',
  nasarawa: 'NAS',
  niger: 'NIG',
  ogun: 'OGU',
  ondo: 'OND',
  osun: 'OSU',
  oyo: 'OYO',
  plateau: 'PLA',
  rivers: 'RIV',
  sokoto: 'SOK',
  taraba: 'TAR',
  yobe: 'YOB',
  zamfara: 'ZAM',
};

export function stateToCentreCode(state: string): string {
  const key = state.trim().toLowerCase();
  const known = STATE_CODES[key];
  if (known) return known;
  return key.replace(/[^a-z]/g, '').slice(0, 3).toUpperCase().padEnd(3, 'X');
}
