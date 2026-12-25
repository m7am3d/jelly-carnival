// Where the jellies of the candy town live. Same meaning as SPOTS, LANES, SUN and KING in stage.js. The candy agent may tune the numbers, not the ids or how many there are.
export const SUN = [-0.45, 0.72, 0.5]; // the big moon and the town lights: behind you, up and to the left
export const SPOTS = [
  { id: 'cupL', kind: 'cupcake', p: [-3.1, 1.05, -6.3], r: 0.60, from: [0, -1.5, 0], pts: 10 },
  { id: 'jarR', kind: 'jar', p: [3.9, 1.15, -8.5], r: 0.58, from: [0, -1.6, 0], pts: 10 },
  { id: 'houseL', kind: 'window', p: [-5.8, 1.55, -9.8], r: 0.72, from: [0, -1.9, 0], pts: 10 },
  { id: 'houseR', kind: 'window', p: [6.6, 1.55, -11.2], r: 0.72, from: [0, -1.9, 0], pts: 10 },
  { id: 'cakeA', kind: 'cake', p: [-1.8, 1.25, -11.2], r: 0.66, from: [0, -1.75, 0], pts: 10 },
  { id: 'cakeB', kind: 'cake', p: [0.15, 1.25, -11.2], r: 0.72, from: [0, -1.85, 0], pts: 10 },
  { id: 'cakeC', kind: 'cake', p: [2.1, 1.25, -11.2], r: 0.66, from: [0, -1.75, 0], pts: 10 },
  { id: 'coneR', kind: 'cone', p: [7.2, 6.2, -17.2], r: 1.0, from: [0, -2.6, 0], pts: 20 },
  { id: 'coneL', kind: 'cone', p: [-7.9, 6.7, -18.5], r: 1.0, from: [0, -2.6, 0], pts: 20 },
  { id: 'towerL', kind: 'tower', p: [-4.9, 4.7, -27], r: 1.15, from: [0, -2.9, 0], pts: 30 },
  { id: 'towerR', kind: 'tower', p: [7.5, 5.1, -30], r: 1.2, from: [0, -3.0, 0], pts: 30 }
];
export const LANES = [{ y: 4.6, z: -14.5, r: 0.62, pts: 20 }, { y: 6.6, z: -20, r: 0.8, pts: 30 }];
export const KING = { p: [0.8, 0.9, -15.4], r: 2.35, from: [0, -6.6, 0] };
