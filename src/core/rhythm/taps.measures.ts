/**
 * Mesures réelles du prototype (§12.8), 2026-12-10, app 1.1.0, Firefox : écart de chaque
 * clic à taper à sa frappe (ms), tel que copié depuis l'écran Latence.
 */
export const MEASURED_RUNS: readonly {
  device: string;
  output: 'speaker' | 'wired' | 'bluetooth';
  bpm: number;
  offsetsMs: readonly number[];
}[] = [
  {
    device: 'PC',
    output: 'speaker',
    bpm: 100,
    offsetsMs: [
      34.3, -18.7, 38.3, 0.3, -5.7, 3.3, 13.3, 38.3, 0.3, -22.7, -28.7, -18.7, 6.3, 0.3, -5.7,
      -27.7,
    ],
  },
  {
    device: 'PC',
    output: 'speaker',
    bpm: 60,
    offsetsMs: [
      14.3, 13.3, -79.7, -63.7, -64.7, 13.3, 30.3, -47.7, -31.7, -0.7, -31.7, -110.7, -63.7, -63.7,
      -188.7, -156.7,
    ],
  },
  {
    device: 'PC',
    output: 'speaker',
    bpm: 80,
    offsetsMs: [
      13.3, -1.7, -2.7, 13.3, 13.3, -17.7, -17.7, -1.7, -1.7, 12.3, -17.7, -33.7, -64.7, 29.3, -1.7,
      -17.7,
    ],
  },
  {
    device: 'Fairphone 5',
    output: 'bluetooth',
    bpm: 60,
    offsetsMs: [
      417.3, 438.3, 364.3, 289.3, 371.3, 386.3, 290.3, 277.3, 314.3, 268.3, 192.3, 174.3, 284.3,
      215.3, 209.3, 212.3,
    ],
  },
  {
    device: 'Fairphone 5',
    output: 'bluetooth',
    bpm: 100,
    offsetsMs: [
      363.3, 360.3, 356.3, 347.3, 344.3, 341.3, 354.3, 340.3, 359.3, 317.3, 346.3, 332.3, 379.3,
      387.3, 339.3, 374.3,
    ],
  },
  {
    device: 'Fairphone 5',
    output: 'bluetooth',
    bpm: 80,
    offsetsMs: [399, 386, 372, 336, 344, 341, 345, 320, 311, 303, 312, 299, 312, 321, 323, 321],
  },
  {
    device: 'Fairphone 5',
    output: 'speaker',
    bpm: 100,
    offsetsMs: [-47, -55, -57, -60, -52, -55, -67, -99, -68, -15, -51, -75, -45, -42, -84, -92],
  },
  {
    device: 'Fairphone 5',
    output: 'speaker',
    bpm: 80,
    offsetsMs: [
      40.3, -13.7, -37.7, -32.7, -34.7, -36.7, -87.7, -134.7, -75.7, -100.7, -74.7, -131.7, -88.7,
      -40.7, -48.7, -105.7,
    ],
  },
  {
    device: 'Fairphone 5',
    output: 'speaker',
    bpm: 80,
    offsetsMs: [
      17.3, -18.7, -9.7, -10.7, 9.3, -8.7, -49.7, -39.7, -87.7, -88.7, -72.7, -79.7, -110.7, -62.7,
      -81.7, -110.7,
    ],
  },
];
