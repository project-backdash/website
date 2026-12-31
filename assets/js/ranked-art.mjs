// <!-- check-allow: ranked -->
// Each character's portrait and select-screen render, and each rank's plate. A missing portrait leaves the character's
// chip, a short code on the character's own colour; a missing plate leaves the rank's name in its tier's colour.
import { CHARACTERS } from '/assets/js/ranked-data.mjs?v=8db1fad070';

// Where each picture is served, or null when the build has none.
export const pictures = {
  portrait: (id) => `/assets/portraits/${id}.png`,
  render: (name) => `/assets/renders/${name}.webp`,
  plate: (rankId) => `/assets/rank-plates/${rankId}.png`,
};

// Each character's code and colour, in roster order: twelve hues at three depths, so neighbours never share a hue and
// characters that share one differ in depth. White on every colour is over 5:1.
const CODES = [
  'ANN ARK ASU BAE BRU BRY CHR MAR DVJ EDD FEN GAN',
  'HEI HWO JK5 JIN JUL KAZ KIN KUM LEE LEI LIL XIA',
  'LAW MOK NIN PAN PAU RAV ROG DRA STE WAN YOS',
]
  .join(' ')
  .split(' ');
const COLOURS = [
  '#64262E #622B0D #583400 #453F00 #274710 #004B31 #004B4C #004660 #183D6B #39346A #4F2C5D #5D2748',
  '#7C3C42 #7B4125 #6F4A06 #5A5507 #3C5D27 #076246 #006162 #005C78 #2E5483 #4E4A82 #654274 #753C5E',
  '#924F55 #905438 #845E22 #6E6923 #4F713B #277659 #007676 #16708D #416899 #615E98 #795689',
]
  .join(' ')
  .split(' ');
export const CHIP_INK = '#F4F7F6';
export function chipOf(character) {
  const at = CHARACTERS.indexOf(character);
  return at < 0 ? null : { code: CODES[at], colour: COLOURS[at] };
}

// The ranks in six tiers, one colour each, the same on every page and on the player card: Beginner and the Kyu ranks,
// the Dan ranks, Shihan to Virtuoso, Champion to Berserker, Sage to Raijin, and Deity and up.
export const TIERS = [
  { id: 'kyu', from: 0, ink: '#D08A5A' },
  { id: 'dan', from: 10, ink: '#C9D6E3' },
  { id: 'mid', from: 17, ink: '#F4B63F' },
  { id: 'high', from: 22, ink: '#45C2B5' },
  { id: 'top', from: 26, ink: '#B48CF5' },
  { id: 'lord', from: 30, ink: '#FF5C72' },
];
export function tierOf(rankId) {
  const match = /^rank_(\d\d)$/.exec(rankId ?? '');
  const index = match ? Number(match[1]) : -1;
  if (index < 0 || index > 34) return null;
  return TIERS.findLast((tier) => index >= tier.from);
}
