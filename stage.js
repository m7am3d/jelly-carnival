// The plan of the stage that every part shares. Metres; you stand at EYE and look along -z; +x is right, +y up.
export const EYE = [0, 1.65, 0], LOOK = [0, 2.35, -12], FOV = 50; // degrees up and down at 16:9; narrower windows see the same width, more height
export const SUN = [0.42, 0.72, 0.55]; // points towards the sun: behind you, up and to the right
// Each place has its own spots; this is the carnival's, the others are in reef_plan.js and candy_plan.js. Where jellies appear. p = the point their bottom rests on when they are fully out, r = their size (a jelly is about 2r wide and 1.8r tall),
// from = where they come from, as an offset from p (they must be hidden there by the scenery), far = how many points they are worth.
export const SPOTS = [
  { id: 'barrelL', kind: 'barrel', p: [-3.0, 1.12, -6.2], r: 0.60, from: [0, -1.25, 0], pts: 10 },
  { id: 'barrelR', kind: 'barrel', p: [3.9, 1.12, -8.6], r: 0.58, from: [0, -1.25, 0], pts: 10 },
  { id: 'stallL', kind: 'stall', p: [-5.7, 1.32, -9.6], r: 0.72, from: [0, -1.6, 0], pts: 10 },
  { id: 'stallR', kind: 'stall', p: [6.6, 1.32, -11.2], r: 0.72, from: [0, -1.6, 0], pts: 10 },
  { id: 'tableA', kind: 'table', p: [-1.7, 1.18, -11], r: 0.66, from: [0, -1.5, 0], pts: 10 },
  { id: 'tableB', kind: 'table', p: [0.15, 1.18, -11], r: 0.72, from: [0, -1.6, 0], pts: 10 },
  { id: 'tableC', kind: 'table', p: [2.0, 1.18, -11], r: 0.66, from: [0, -1.5, 0], pts: 10 },
  { id: 'cloudR', kind: 'cloud', p: [7.2, 6.3, -17], r: 1.0, from: [0.2, -2.1, -0.3], pts: 20 },
  { id: 'cloudL', kind: 'cloud', p: [-6.4, 6.7, -18.5], r: 1.0, from: [-0.2, -2.1, -0.3], pts: 20 },
  { id: 'isleL', kind: 'isle', p: [-7.6, 4.6, -27], r: 1.15, from: [0, -2.4, 0], pts: 30 },
  { id: 'isleR', kind: 'isle', p: [6.6, 5.0, -30], r: 1.2, from: [0, -2.5, 0], pts: 30 }
];
export const TABLE = { x: [-3.1, 3.4], top: 1.18, z: -11, front: -10.35 }; // the long counter in the middle; its front hides the three table jellies
// Jellies on small balloons cross the sky from side to side; the middle must stay free of scenery there.
export const LANES = [{ y: 4.6, z: -14.5, r: 0.62, pts: 20 }, { y: 6.6, z: -20, r: 0.8, pts: 30 }];
export const COLOURS = { pink: '#ff5fa8', blue: '#2f8dff', purple: '#a04df0', orange: '#ff8a1f', green: '#5ccf2c', yellow: '#ffc81e' }; // jellies
export const PAINTS = ['#ffd21a', '#ff4d9d', '#29b6ff', '#58d532', '#ff8420', '#a55bff']; // paint; the blaster's tank shows the one in use

// The giant that ends every round: where its bottom rests when it is fully up, its size, and where it comes from. Nothing of the scenery may stand inside it or hide its face.
export const KING = { p: [1.0, 0.9, -15.2], r: 2.35, from: [0, -6.6, 0] };
import * as reef from './reef_plan.js';
import * as candy from './candy_plan.js';
// ride: what carries the jellies that cross the sky ('balloon', 'bubble' or 'lantern')
export const PLACES = {
  carnival: { name: 'Carnival', file: './carnival.js', make: 'makeCarnival', SPOTS, LANES, SUN, KING, ride: 'balloon' },
  reef: { name: 'Reef', file: './reef.js', make: 'makeReef', ride: 'bubble', ...reef },
  candy: { name: 'Candy night', file: './candy.js', make: 'makeCandy', ride: 'lantern', ...candy }
};
