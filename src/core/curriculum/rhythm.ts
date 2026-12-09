import type { TrackDef } from './types';

const RHYTHM_ROWS: TrackDef['rows'] = [
  { presentation: 'click', label: 'Avec métronome', title: 'Rythme avec métronome' },
  { presentation: 'count', label: 'Décompte seul', title: 'Rythme au décompte seul' },
  { presentation: 'melody', label: 'Mélodie', title: 'Rythme en mélodie' },
];

/**
 * Parcours Rythme binaire (docs/DESIGN.md §12.2 et §12.7) : chaque colonne ajoute
 * une cellule d'un temps, comparée d'abord à sa voisine. Ouvert dès le départ (il
 * ne suppose aucune connaissance des hauteurs), mais pas actif par défaut.
 */
export const RHYTHM_TRACK: TrackDef = {
  id: 'rhythm',
  family: 'rhy',
  prefix: 'rhy',
  name: 'Rythme binaire',
  rows: RHYTHM_ROWS,
  columns: [
    { add: ['q', 'ee'] },
    { add: ['r'], contrast: { r: ['q'] } },
    { add: ['ssss'], contrast: { ssss: ['ee'] } },
    { add: ['ess'], contrast: { ess: ['ssss'] } },
    { add: ['sse'], contrast: { sse: ['ess'] } },
    { add: ['re'], contrast: { re: ['ee'] } },
    { add: ['er'], contrast: { er: ['q'] } },
    { add: ['des'], contrast: { des: ['ess'] } },
    { add: ['ses'], contrast: { ses: ['des'] } },
    { add: ['e3'], contrast: { e3: ['ee', 'ssss'] } },
    { add: ['t'], contrast: { t: ['r'] } },
    { add: ['te'], contrast: { te: ['re'] } },
  ],
  // Note des mesures (§12.4) : une seule, tirée dans ce registre.
  range: ['C4', 'C5'],
  // Chapitre Expert (§12.7) : toutes les cellules, d'autres mesures, deux mesures par question.
  expert: [
    {
      presentation: 'count',
      title: 'Mesures à 2/4',
      shape: { signature: '2/4', bars: 2 },
    },
    {
      presentation: 'count',
      title: 'Mesures à 3/4',
      shape: { signature: '3/4', bars: 1 },
    },
    {
      presentation: 'count',
      title: 'Deux mesures de 4/4',
      shape: { signature: '4/4', bars: 2 },
    },
    {
      presentation: 'melody',
      title: 'Deux mesures de 4/4',
      shape: { signature: '4/4', bars: 2 },
    },
  ],
};

/**
 * Parcours Rythme ternaire (§12.2 et §12.7) : le 6/8, dont le temps est une noire
 * pointée divisée en trois croches. Il s'ouvre quand le binaire a fait entendre les
 * doubles croches (colonne 3, avec métronome).
 */
export const RHYTHM_TERNARY_TRACK: TrackDef = {
  id: 'rhythm6',
  family: 'rh6',
  prefix: 'rh6',
  name: 'Rythme ternaire',
  rows: RHYTHM_ROWS,
  columns: [
    { add: ['dq', 'eee'] },
    { add: ['qe'], contrast: { qe: ['eee'] } },
    { add: ['eq'], contrast: { eq: ['qe'] } },
    { add: ['dr'], contrast: { dr: ['dq'] } },
    { add: ['dese'], contrast: { dese: ['eee'] } },
    { add: ['dt'], contrast: { dt: ['dr'] } },
  ],
  range: ['C4', 'C5'],
  unlockedBy: ['rhy.click.03'],
  expert: [
    {
      presentation: 'count',
      title: 'Deux mesures de 6/8',
      shape: { signature: '6/8', bars: 2 },
    },
    {
      presentation: 'melody',
      title: 'Deux mesures de 6/8',
      shape: { signature: '6/8', bars: 2 },
    },
  ],
};
