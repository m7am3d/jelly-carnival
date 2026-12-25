// Where the jellies of the reef live. Same meaning as SPOTS, LANES, SUN and KING in stage.js. The reef agent may tune the numbers, not the ids or how many there are.
export const SUN = [0.32, 0.8, 0.6]; // light falls from the surface above, a little from behind you, so that faces are bright
export const SPOTS = [
  { id: 'clamL', kind: 'clam', p: [-2.8, 1.05, -6.4], r: 0.60, from: [0, -1.3, 0], pts: 10 },
  { id: 'chestR', kind: 'chest', p: [3.9, 1.0, -8.4], r: 0.58, from: [0, -1.4, 0], pts: 10 },
  { id: 'jarL', kind: 'jar', p: [-6.3, 1.7, -9.8], r: 0.70, from: [0, -1.7, 0], pts: 10 },
  { id: 'coralR', kind: 'coral', p: [6.5, 1.9, -11.0], r: 0.72, from: [0, -1.7, 0], pts: 10 },
  { id: 'deckA', kind: 'deck', p: [-1.9, 1.5, -11.6], r: 0.66, from: [0, -1.6, 0], pts: 10 },
  { id: 'deckB', kind: 'deck', p: [0.1, 1.5, -11.6], r: 0.72, from: [0, -1.7, 0], pts: 10 },
  { id: 'deckC', kind: 'deck', p: [2.1, 1.5, -11.6], r: 0.66, from: [0, -1.6, 0], pts: 10 },
  { id: 'archR', kind: 'arch', p: [7.6, 6.0, -17.5], r: 1.0, from: [0, -2.3, 0], pts: 20 },
  { id: 'nestL', kind: 'nest', p: [-7.4, 5.8, -18.5], r: 1.0, from: [0, -2.2, 0], pts: 20 },
  { id: 'spireL', kind: 'spire', p: [-6.0, 4.9, -27], r: 1.15, from: [0, -2.6, 0], pts: 30 },
  { id: 'spireR', kind: 'spire', p: [7.4, 4.9, -29], r: 1.2, from: [0, -2.7, 0], pts: 30 }
];
export const LANES = [{ y: 4.4, z: -14.5, r: 0.62, pts: 20 }, { y: 6.6, z: -20, r: 0.8, pts: 30 }];
export const KING = { p: [0.6, 1.0, -15.6], r: 2.35, from: [0, -7.0, 0] }; // his bottom is behind the ship's rail, so he may stand higher: more of his face shows
