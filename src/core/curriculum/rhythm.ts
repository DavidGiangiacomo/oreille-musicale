import type { TrackDef } from './types';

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
  rows: [
    { presentation: 'click', label: 'Avec métronome', title: 'Rythme avec métronome' },
    { presentation: 'count', label: 'Décompte seul', title: 'Rythme au décompte seul' },
  ],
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
};
