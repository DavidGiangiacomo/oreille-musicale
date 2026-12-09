import type { FamilyId, Generation, TrackFamily } from '../exercise/question';
import type { Presentation } from '../exercise/rendition';
import type { TimeSignature } from '../rhythm/meter';

/** Parcours disponibles (§7.2). */
export type TrackId =
  'intervals' | 'triads' | 'sevenths' | 'inversions' | 'scales' | 'modes' | 'rhythm' | 'rhythm6';

/** Phases d'une étape (§7.3). */
export type StepPhase = 'discover' | 'contrast' | 'train' | 'test';

/** Partie d'un parcours : sa grille, puis le chapitre Expert qui s'ouvre après elle (§7.2). */
export type StepChapter = 'grid' | 'expert';

/** Forme des questions d'une étape de rythme : la mesure, et combien de mesures à la suite. */
export interface BarShape {
  signature: TimeSignature;
  bars: number;
}

export interface StepDef {
  /** « int.asc.02 » : parcours, présentation, colonne. */
  id: string;
  track: TrackId;
  family: TrackFamily;
  chapter: StepChapter;
  /**
   * Ligne de la grille (la présentation), à partir de 0. Les étapes du chapitre Expert
   * viennent après la dernière ligne.
   */
  row: number;
  /** Colonne de la grille, à partir de 1 ; rang de l'étape dans le chapitre Expert. */
  column: number;
  presentation: Presentation;
  /**
   * Éléments joués, qui sont aussi les compétences de l'étape. Pour les intervalles
   * et les accords, ce sont les réponses ; pour les renversements, un accord dans un
   * renversement (« maj.1 »), la réponse étant le renversement.
   */
  items: string[];
  /** Réponses proposées, dans l'ordre des boutons. */
  answers: string[];
  /** Éléments introduits par l'étape. */
  newItems: string[];
  /** Voisins de chaque nouvel élément, pour la phase de comparaison. */
  contrast: Partial<Record<string, string[]>>;
  generation: Generation;
  validation: { minAccuracy: number; minNewItemAccuracy: number };
  /** Étapes à valider d'abord : celle de gauche, celle du dessus, et d'autres parcours. */
  requires: string[];
  /** Intitulé d'une étape du chapitre Expert : « Mesures à 3/4 ». */
  title?: string;
  /** Rythme : forme des questions, quand ce n'est pas une mesure de la grille. */
  shape?: BarShape;
  /** Timbres variés : chaque question est jouée par un timbre tiré au hasard. */
  variedTimbres?: boolean;
}

/** Étape dont chaque question porte sur un seul élément : tous les parcours sauf le rythme. */
export type QuestionStep = StepDef & { family: FamilyId };

export interface TrackRow {
  presentation: Presentation;
  /** En tête de colonne de la grille : « Ascendant », « Plaqué ». */
  label: string;
  /** Titre d'une étape de la ligne : « Intervalles ascendants », « Triades plaquées ». */
  title: string;
}

export interface TrackColumn {
  /** Éléments ajoutés par la colonne ; ils s'accumulent de gauche à droite. */
  add?: string[];
  /** Ou bien : les éléments de l'étape, quand ils ne s'accumulent pas (Renversements). */
  items?: string[];
  /** Nouveaux éléments, quand `items` est donné. */
  newItems?: string[];
  /** Voisins des éléments ajoutés, déjà connus, pour la comparaison. */
  contrast?: Partial<Record<string, string[]>>;
  /** Lignes où la colonne existe ; toutes par défaut. */
  rows?: Presentation[];
  /** Étapes d'autres parcours à valider aussi. */
  requires?: string[];
}

/** Étape du chapitre Expert : toute la dernière colonne, dans des conditions plus difficiles. */
export interface ExpertStepDef {
  /** Présentation, qui donne les compétences travaillées. */
  presentation: Presentation;
  /** « Mesures à 3/4 », « Deux mesures de 4/4 ». */
  title: string;
  /** Rythme : forme des questions. */
  shape?: BarShape;
}

export interface TrackDef {
  id: TrackId;
  family: TrackFamily;
  /** Préfixe des identifiants d'étape : « int ». */
  prefix: string;
  name: string;
  /** Lignes de la grille, de la présentation la plus facile à la plus difficile. */
  rows: TrackRow[];
  columns: TrackColumn[];
  /** Registre de la note de référence (basse des accords), en notation scientifique. */
  range: readonly [string, string];
  /** Étapes d'autres parcours à valider avant la première étape (§7.2). */
  unlockedBy?: string[];
  /** Chapitre Expert (§7.2) : ouvert quand toute la grille est validée, en timbres variés. */
  expert?: ExpertStepDef[];
}
