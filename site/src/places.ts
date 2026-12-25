import type { Dots, V3, V4 } from './world';

// Where each of the forged worlds stands: which pictures its sky, far land and ground use, and their light.
// Colours are 0..1. Bearings are in radians from the painter's direction, positive to the right; heights are radians above the horizon.
export type Place = {
  sky: string; land: string; ground: string; paper?: boolean; // paper: bright scene, dark lettering
  haze: V4; sunHaze: V4; // colour on the horizon + how fast it thins upwards; the same towards the light + how narrow
  top: V4; // colour overhead + height where it is reached
  lit: V4; dark: V4; under: V4; // clouds: lit from above + amount, own shade + drift, lit from below + how fast that fades upwards
  lamp: V4; at: V4; // sun or moon: colour + radius; bearing, height, glow, kind (0 sun, 1 moon, 2 earth)
  stars?: number; dust?: number; flash?: number; nebula?: V4;
  soil: V4; // tint of the ground + sea roughness
  seep?: V4; // light or water in the ground: colour + kind (1 glowing, 2 wet). For seas: the shallow colour
  spill: V4; // light thrown on the ground by the block + depth of its shadow
  lay?: V4; // where the haze starts (0..1), sea?, picture scale, regular grid?
  glow?: V4; water?: V3; // on the block: colour that pulses + strength; brightness of ripples
  dots?: Dots[];
  beacon?: { from: string; drop: number; reach: number; wide: number; every: number; tint: V3 }; // a lighthouse: which thing, how far below its tip the lamp is, length and end radius of the beams, seconds a turn
  lamps?: V4[]; // tunnel mouths in the cut faces, in picture units: middle, half width, half height
};
export const pack = (p: Place) => [p.haze, p.top, p.lit, p.dark, p.under, p.lamp, p.at, [p.stars ?? 0, p.dust ?? 0, p.flash ?? 0, 0], p.nebula ?? [0, 0, 0, 0], p.soil, p.seep ?? [0, 0, 0, 0], p.spill, p.lay ?? [0.42, 0, 1, 0], p.sunHaze].flat();

const all: V3[] = [[0.5, 1.05, -0.53]], low: V3[] = [[0.5, -0.3, -0.53]];
/** Things adrift all around the block: motes, seeds, ash. */
const motes = (rgb: V3, count = 160, a = 0.7, size = 0.006, vel: V3 = [0.03, -0.025, -0.01]): Dots => ({ count, from: [[0.5, 0.45, -0.53]], spread: [1.6, 1.6], vel, jitter: [0.03, 0.03, 0.03], period: 11, live: 11, drift: 0.05, size: [size, size], around: true, colour: [[...rgb, a], [...rgb, a]] });
/** Banks of mist or dust rolling over the ground. */
const bank = (rgb: V3, a = 0.12, count = 34, vx = -0.05): Dots => ({ count, from: low, spread: [1.7, 1.7], vel: [vx, 0.004, 0.02], jitter: [0.02, 0.004, 0.02], period: 12, live: 12, drift: 0.02, size: [0.35, 0.8], puff: true, around: true, colour: [[...rgb, a], [...rgb, a * 0.6]] });
/** Smoke or steam rising from something on the block (by name) or from fixed points. */
const plume = (from: Dots['from'], rgb: V3, a: number, size: [number, number], rise = 0.08, wide = 0.01, count = 26): Dots => ({ count, from, spread: [wide, wide], vel: [0.03, rise, -0.012], jitter: [0.012, rise * 0.2, 0.012], period: 7, live: 7, drift: 0.014, size, puff: true, colour: [[...rgb, a], [...rgb, a * 0.4]] });
const embers = (rgb: V3, count = 120): Dots => ({ count, from: low, spread: [1.4, 1.4], vel: [0.04, 0.16, -0.02], jitter: [0.04, 0.07, 0.04], period: 7, live: 6, drift: 0.05, size: [0.008, 0.003], streak: 2, around: true, colour: [[...rgb, 1], [rgb[0] * 0.7, rgb[1] * 0.4, rgb[2] * 0.4, 0.6]] });
const snow = (count: number, wind: V3): Dots => ({ count, from: all, spread: [1.8, 1.8], vel: wind, jitter: [0.04, 0.05, 0.03], period: 7.2, live: 7.2, drift: 0.04, size: [0.009, 0.009], streak: 1.5, around: true, colour: [[0.95, 0.98, 1, 0.85], [0.95, 0.98, 1, 0.85]] });

export const PLACES: Record<string, Place> = {
  'tropical-shore': {
    sky: 'cumulus', land: 'isles', ground: 'sea',
    haze: [0.60, 0.80, 0.90, 9], sunHaze: [0.92, 0.90, 0.80, 1.4], top: [0.10, 0.36, 0.68, 0.5], lit: [0.86, 0.84, 0.80, 0.92], dark: [0.42, 0.52, 0.62, 0.0009], under: [0.14, 0.15, 0.14, 3], lamp: [1, 0.96, 0.82, 0.035], at: [0.95, 0.52, 0.55, 0],
    soil: [0.004, 0.13, 0.22, 0.6], seep: [0.03, 0.42, 0.46, 0], spill: [0.02, 0.24, 0.26, 0.45], lay: [0.40, 1, 1, 0], water: [1, 1, 0.95], dots: [motes([1, 0.98, 0.85], 70, 0.5, 0.005)],
  },
  'lonely-island': {
    sky: 'deck', land: 'atoll', ground: 'sea', // the sun going down
    haze: [0.86, 0.50, 0.36, 8], sunHaze: [1.0, 0.70, 0.36, 1.6], top: [0.17, 0.24, 0.42, 0.5], lit: [0.42, 0.36, 0.44, 0.85], dark: [0.20, 0.15, 0.24, 0.0008], under: [0.98, 0.42, 0.20, 4], lamp: [1, 0.80, 0.46, 0.055], at: [0.36, 0.075, 0.9, 0],
    soil: [0.012, 0.075, 0.10, 0.55], seep: [0.03, 0.27, 0.25, 0], spill: [0.02, 0.20, 0.17, 0.5], lay: [0.40, 1, 1, 0], water: [1, 0.9, 0.75], dots: [motes([1, 0.8, 0.5], 60, 0.45, 0.005)],
  },
  mediterranean: {
    sky: 'wisps', land: 'riviera', ground: 'sea',
    haze: [0.68, 0.82, 0.90, 9], sunHaze: [0.96, 0.92, 0.82, 1.2], top: [0.08, 0.30, 0.64, 0.55], lit: [0.55, 0.52, 0.48, 0.9], dark: [0.45, 0.50, 0.56, 0.0006], under: [0, 0, 0, 3], lamp: [1, 0.95, 0.80, 0.036], at: [0.62, 0.30, 0.75, 0],
    soil: [0.004, 0.10, 0.24, 0.55], seep: [0.02, 0.34, 0.46, 0], spill: [0.02, 0.20, 0.28, 0.45], lay: [0.40, 1, 1, 0], water: [1, 1, 0.95], beacon: { from: 'light', drop: 0.028, reach: 1.15, wide: 0.085, every: 14, tint: [1, 0.93, 0.70] },
  },
  antarctica: {
    sky: 'wisps', land: 'shelf', ground: 'snow', paper: true,
    haze: [0.74, 0.86, 0.94, 7], sunHaze: [0.99, 0.95, 0.88, 1.4], top: [0.16, 0.40, 0.66, 0.5], lit: [0.55, 0.55, 0.56, 0.95], dark: [0.42, 0.48, 0.54, 0.0006], under: [0, 0, 0, 3], lamp: [1, 0.97, 0.88, 0.034], at: [0.55, 0.17, 1, 0],
    soil: [0.80, 0.88, 0.94, 0], spill: [0.02, 0.14, 0.22, 0.6], dust: 0.4, water: [0.8, 0.95, 1], dots: [snow(700, [-0.22, -0.09, 0.05]), bank([0.92, 0.96, 1], 0.14)],
  },
  'mount-everest': {
    sky: 'wisps', land: 'himalaya', ground: 'snow', paper: true,
    haze: [0.60, 0.76, 0.90, 7], sunHaze: [0.88, 0.90, 0.92, 1.3], top: [0.045, 0.17, 0.42, 0.5], lit: [0.6, 0.6, 0.62, 0.9], dark: [0.40, 0.47, 0.56, 0.0012], under: [0, 0, 0, 3], lamp: [1, 0.98, 0.93, 0.03], at: [0.62, 0.36, 0.8, 0],
    soil: [0.78, 0.85, 0.93, 0], spill: [0.0, 0.03, 0.07, 0.6], dust: 0.55, dots: [snow(1100, [-0.3, -0.1, 0.06]), bank([0.93, 0.96, 1], 0.16), plume([[0.72, 0.29, -0.62]], [0.96, 0.98, 1], 0.3, [0.05, 0.26], 0.02, 0.02, 30)],
  },
  'old-farm': {
    sky: 'deck', land: 'fields', ground: 'grass', // golden hour
    haze: [0.93, 0.66, 0.42, 8], sunHaze: [1.0, 0.82, 0.50, 1.6], top: [0.30, 0.42, 0.56, 0.5], lit: [0.58, 0.50, 0.46, 0.8], dark: [0.34, 0.27, 0.30, 0.0009], under: [0.85, 0.48, 0.24, 3.4], lamp: [1, 0.86, 0.56, 0.05], at: [0.46, 0.10, 0.85, 0],
    soil: [1.15, 0.80, 0.45, 0], spill: [0, 0, 0, 0.6], dots: [motes([1, 0.86, 0.52], 170, 0.75, 0.006, [0.05, -0.01, -0.02])],
  },
  canyons: {
    sky: 'cumulus', land: 'mesas', ground: 'redrock',
    haze: [0.86, 0.68, 0.56, 9], sunHaze: [0.98, 0.84, 0.66, 1.3], top: [0.13, 0.36, 0.62, 0.45], lit: [0.82, 0.76, 0.70, 0.75], dark: [0.42, 0.42, 0.48, 0.0008], under: [0.32, 0.18, 0.12, 3], lamp: [1, 0.93, 0.78, 0.036], at: [0.8, 0.36, 0.7, 0],
    soil: [0.86, 0.94, 0.94, 0], spill: [0.01, 0.03, 0.05, 0.6], dust: 0.12, water: [0.8, 0.95, 1], dots: [motes([0.95, 0.70, 0.50], 90, 0.5), bank([0.80, 0.55, 0.40], 0.07, 22)],
  },
  'egyptian-desert': {
    sky: 'wisps', land: 'pyramids', ground: 'sand',
    haze: [0.94, 0.74, 0.50, 7], sunHaze: [1.0, 0.87, 0.60, 1.4], top: [0.22, 0.42, 0.60, 0.5], lit: [0.55, 0.45, 0.36, 0.8], dark: [0.55, 0.45, 0.38, 0.0006], under: [0.2, 0.1, 0.03, 3], lamp: [1, 0.92, 0.70, 0.05], at: [0.40, 0.19, 1, 0],
    soil: [0.90, 0.84, 0.76, 0], spill: [0, 0, 0, 0.6], dust: 0.3, dots: [motes([1, 0.84, 0.56], 150, 0.65), bank([0.90, 0.70, 0.46], 0.09, 26)],
  },
  'western-town': {
    sky: 'deck', land: 'buttes', ground: 'cracked',
    haze: [0.92, 0.62, 0.38, 8], sunHaze: [1.0, 0.80, 0.46, 1.5], top: [0.24, 0.38, 0.52, 0.5], lit: [0.54, 0.45, 0.42, 0.7], dark: [0.36, 0.26, 0.27, 0.0008], under: [0.80, 0.40, 0.18, 3.6], lamp: [1, 0.84, 0.50, 0.06], at: [0.50, 0.12, 0.9, 0],
    soil: [0.92, 0.82, 0.70, 0], spill: [0, 0, 0, 0.6], dust: 0.3, dots: [motes([1, 0.78, 0.46], 170, 0.7), bank([0.84, 0.60, 0.38], 0.10, 30)],
  },
  fossils: {
    sky: 'cumulus', land: 'badlands', ground: 'cracked',
    haze: [0.93, 0.79, 0.62, 8], sunHaze: [1.0, 0.92, 0.74, 1.3], top: [0.24, 0.46, 0.64, 0.45], lit: [0.72, 0.66, 0.58, 0.55], dark: [0.54, 0.50, 0.50, 0.0008], under: [0.22, 0.15, 0.09, 3], lamp: [1, 0.94, 0.78, 0.04], at: [0.75, 0.30, 0.8, 0],
    soil: [1.02, 0.96, 0.82, 0], spill: [0, 0, 0, 0.6], dust: 0.25, dots: [motes([1, 0.86, 0.62], 130, 0.6), bank([0.90, 0.72, 0.50], 0.08, 24)],
  },
  'easter-island': {
    sky: 'cumulus', land: 'downs', ground: 'moss',
    haze: [0.72, 0.78, 0.76, 7], sunHaze: [0.95, 0.90, 0.74, 1.5], top: [0.24, 0.38, 0.50, 0.45], lit: [0.66, 0.66, 0.62, 0.95], dark: [0.28, 0.32, 0.36, 0.0011], under: [0.34, 0.30, 0.22, 3], lamp: [1, 0.93, 0.76, 0.036], at: [0.58, 0.20, 0.75, 0],
    soil: [1.0, 1.0, 0.95, 0], spill: [0, 0, 0, 0.6], dots: [motes([0.9, 0.92, 0.7], 80, 0.4), bank([0.75, 0.80, 0.76], 0.10, 26)],
  },
  medieval: {
    sky: 'deck', land: 'forest', ground: 'moss', // an overcast autumn morning
    haze: [0.64, 0.66, 0.64, 7], sunHaze: [0.90, 0.80, 0.62, 1.6], top: [0.24, 0.31, 0.38, 0.45], lit: [0.44, 0.45, 0.46, 1], dark: [0.17, 0.19, 0.22, 0.0012], under: [0.62, 0.50, 0.34, 3.4], lamp: [1, 0.88, 0.66, 0.036], at: [0.42, 0.12, 0.65, 0],
    soil: [0.82, 0.76, 0.66, 0], spill: [0.0, 0.02, 0.03, 0.6], water: [0.8, 0.9, 1], dots: [plume([[0.322, -0.04, -0.345], [0.345, -0.042, -0.325]], [0.90, 0.95, 0.98], 0.30, [0.018, 0.06], 0.012, 0.012, 34), plume(['chimney'], [0.62, 0.61, 0.60], 0.34, [0.03, 0.17]), bank([0.70, 0.72, 0.70], 0.14), motes([0.86, 0.52, 0.2], 60, 0.9, 0.009, [0.05, -0.05, -0.02])],
  },
  blocky: {
    sky: 'blocks', land: 'voxels', ground: 'voxel',
    haze: [0.66, 0.82, 0.98, 9], sunHaze: [0.78, 0.88, 0.98, 1.3], top: [0.28, 0.52, 0.94, 0.5], lit: [0.55, 0.52, 0.48, 1], dark: [0.42, 0.46, 0.52, 0.0005], under: [0, 0, 0, 3], lamp: [1, 0.98, 0.82, 0.05], at: [0.58, 0.30, 0.45, 3],
    soil: [0.86, 0.88, 0.84, 0], spill: [0.16, 0.02, 0.01, 0.5], lay: [0.42, 0, 1, 1], glow: [1, 0.05, 0.08, 0.5], water: [0.8, 0.9, 1],
  },
  downtown: {
    sky: 'cumulus', land: 'skyline', ground: 'street',
    haze: [0.72, 0.80, 0.85, 8], sunHaze: [0.97, 0.91, 0.82, 1.4], top: [0.17, 0.39, 0.62, 0.45], lit: [0.80, 0.78, 0.76, 0.85], dark: [0.40, 0.46, 0.54, 0.0010], under: [0.2, 0.17, 0.14, 3], lamp: [1, 0.95, 0.84, 0.034], at: [0.72, 0.33, 0.7, 0],
    soil: [0.80, 0.82, 0.84, 0], spill: [0, 0, 0, 0.6], lay: [0.42, 0, 1, 1],
  },
  'futuristic-city': {
    sky: 'deck', land: 'neon', ground: 'neon',
    haze: [0.24, 0.17, 0.46, 7], sunHaze: [0.62, 0.20, 0.62, 1.4], top: [0.025, 0.035, 0.12, 0.5], lit: [0.10, 0.12, 0.26, 0.9], dark: [0.035, 0.035, 0.09, 0.0010], under: [0.52, 0.16, 0.62, 4], lamp: [0.75, 0.80, 1, 0.05], at: [-0.50, 0.30, 0.25, 1], stars: 0.6, nebula: [0.05, 0.22, 0.32, 0.5],
    soil: [1.1, 1.1, 1.2, 0], seep: [0.42, 0.20, 0.66, 2], spill: [0.02, 0.42, 0.50, 0.5], lay: [0.42, 0, 1, 1], glow: [0.05, 0.75, 1, 0.35], water: [0.7, 1, 1], lamps: [[404.5, 332, 19.5, 23.5], [518.7, 381, 20.5, 25.5]],
    dots: [{ count: 420, from: all, spread: [1.7, 1.7], vel: [-0.1, -1.2, 0.04], jitter: [0.02, 0.12, 0.02], period: 1.25, live: 1.25, size: [0.022, 0.022], streak: 9, around: true, colour: [[0.55, 0.75, 1, 0.34], [0.75, 0.5, 1, 0.34]] }, bank([0.36, 0.26, 0.58], 0.10, 26)],
  },
  'mars-mission': {
    sky: 'wisps', land: 'mars', ground: 'mars', // dusk on Mars: butterscotch air, blue around a small sun
    haze: [0.76, 0.50, 0.33, 6], sunHaze: [0.70, 0.66, 0.62, 5], top: [0.36, 0.22, 0.17, 0.55], lit: [0.30, 0.26, 0.24, 0.55], dark: [0.55, 0.42, 0.34, 0.0005], under: [0, 0, 0, 3], lamp: [0.86, 0.93, 1, 0.022], at: [0.42, 0.13, 0.75, 0],
    soil: [0.80, 0.88, 0.92, 0], spill: [0, 0, 0, 0.6], dust: 0.45, dots: [motes([0.95, 0.62, 0.42], 200, 0.6), bank([0.74, 0.46, 0.30], 0.13, 34, -0.09)],
  },
  'moon-landing': {
    sky: 'wisps', land: 'moon', ground: 'moon',
    haze: [0.012, 0.013, 0.016, 60], sunHaze: [0.012, 0.013, 0.016, 1], top: [0.004, 0.005, 0.010, 0.3], lit: [0, 0, 0, 0], dark: [0, 0, 0, 0], under: [0, 0, 0, 3], lamp: [0.8, 0.9, 1, 0.085], at: [0.24, 0.135, 0.10, 2], stars: 1.5, nebula: [0.10, 0.10, 0.14, 0.5],
    soil: [1.25, 1.25, 1.28, 0], spill: [0, 0, 0, 0.75], lay: [0.72, 0, 1, 0],
  },
  'ethereum-mine': {
    sky: 'deck', land: 'dusk', ground: 'slabs',
    haze: [0.24, 0.20, 0.44, 7], sunHaze: [0.40, 0.29, 0.66, 1.6], top: [0.028, 0.030, 0.090, 0.5], lit: [0.17, 0.16, 0.30, 0.9], dark: [0.045, 0.040, 0.085, 0.0009], under: [0.36, 0.22, 0.72, 3.4], lamp: [0.86, 0.86, 1, 0.05], at: [0.40, 0.24, 0.45, 1], stars: 1, nebula: [0.24, 0.14, 0.52, 0.8],
    soil: [1.15, 1.1, 1.25, 0], seep: [0.36, 0.22, 1, 1], spill: [0.20, 0.12, 0.70, 0.55], glow: [0.30, 0.16, 1, 0.9], water: [0.8, 0.8, 1],
    dots: [motes([0.58, 0.44, 1], 190, 1, 0.007, [0.01, 0.03, -0.01]), bank([0.26, 0.22, 0.46], 0.14)],
  },
  'crystal-caves': {
    sky: 'cave', land: 'cavern', ground: 'cave',
    haze: [0.045, 0.15, 0.085, 5], sunHaze: [0.13, 0.36, 0.13, 1.6], top: [0.008, 0.02, 0.018, 0.5], lit: [0.035, 0.065, 0.058, 1], dark: [0.010, 0.022, 0.019, 0], under: [0.09, 0.30, 0.11, 3], lamp: [0.25, 0.9, 0.2, 0], at: [0.3, 0.02, 0.10, 0],
    soil: [0.80, 1.05, 0.92, 0], seep: [0.10, 0.42, 0.20, 2], spill: [0.12, 0.70, 0.12, 0.45], glow: [0.30, 1, 0.12, 0.8], water: [0.7, 1, 0.8],
    dots: [motes([0.55, 1, 0.35], 240, 1, 0.0075, [0.01, 0.03, -0.01]), bank([0.10, 0.28, 0.15], 0.16)],
  },
  'nuclear-wasteland': {
    sky: 'deck', land: 'reactor', ground: 'cracked',
    haze: [0.70, 0.66, 0.40, 6], sunHaze: [0.90, 0.80, 0.46, 1.5], top: [0.27, 0.27, 0.19, 0.45], lit: [0.44, 0.42, 0.28, 1], dark: [0.17, 0.165, 0.11, 0.0012], under: [0.62, 0.54, 0.26, 3.4], lamp: [1, 0.92, 0.60, 0.045], at: [0.45, 0.15, 0.6, 0],
    soil: [0.74, 0.80, 0.62, 0], spill: [0.55, 0.22, 0.03, 0.5], dust: 0.22, glow: [1, 0.42, 0.06, 0.9], water: [0.8, 0.9, 0.7],
    dots: [plume(['tower', 'broken'], [0.60, 0.58, 0.48], 0.42, [0.09, 0.34], 0.10, 0.03, 60), motes([0.86, 0.84, 0.56], 220, 0.7, 0.007, [0.03, -0.07, -0.01]), bank([0.62, 0.60, 0.38], 0.12)],
  },
  'toxic-spill': {
    sky: 'deck', land: 'works', ground: 'slime',
    haze: [0.19, 0.29, 0.13, 6], sunHaze: [0.42, 0.60, 0.16, 1.5], top: [0.035, 0.055, 0.045, 0.5], lit: [0.14, 0.19, 0.13, 1], dark: [0.030, 0.045, 0.034, 0.0012], under: [0.36, 0.56, 0.10, 3.6], lamp: [0.8, 1, 0.5, 0], at: [0.35, 0.05, 0.12, 0], flash: 0.6,
    soil: [1.1, 1.15, 1.0, 0], seep: [0.42, 1, 0.04, 1], spill: [0.28, 0.70, 0.02, 0.5], glow: [0.55, 1, 0.02, 0.7], water: [0.8, 1, 0.3],
    dots: [plume([[0.75, 0.02, -0.80], [0.6, 0.02, -0.5], [0.3, 0.02, -0.6]], [0.46, 0.72, 0.16], 0.18, [0.06, 0.26], 0.05, 0.08, 50), motes([0.66, 1, 0.24], 150, 0.9, 0.007, [0.01, 0.045, -0.01]), bank([0.30, 0.46, 0.16], 0.15)],
  },
  extinction: {
    sky: 'deck', land: 'rubble', ground: 'rubble',
    haze: [0.60, 0.46, 0.33, 6], sunHaze: [0.92, 0.62, 0.36, 1.6], top: [0.19, 0.17, 0.17, 0.45], lit: [0.33, 0.29, 0.27, 1], dark: [0.11, 0.095, 0.09, 0.0013], under: [0.66, 0.38, 0.18, 3.6], lamp: [1, 0.62, 0.32, 0.05], at: [0.40, 0.10, 0.7, 0],
    soil: [0.72, 0.68, 0.64, 0], spill: [0, 0, 0, 0.6], dust: 0.2, water: [0.8, 0.85, 0.9],
    dots: [plume([[0.42, 0.24, -0.80], [0.82, 0.26, -0.40]], [0.20, 0.17, 0.155], 0.40, [0.05, 0.30], 0.10, 0.03, 60), motes([0.70, 0.64, 0.58], 260, 0.75, 0.008, [0.04, -0.09, -0.02]), bank([0.56, 0.44, 0.33], 0.13)],
  },
  hell: {
    sky: 'cave', land: 'inferno', ground: 'lava',
    haze: [0.42, 0.075, 0.02, 5], sunHaze: [0.80, 0.22, 0.04, 1.5], top: [0.035, 0.008, 0.008, 0.5], lit: [0.075, 0.030, 0.030, 1], dark: [0.022, 0.008, 0.008, 0], under: [0.78, 0.16, 0.03, 3], lamp: [1, 0.3, 0.05, 0], at: [0.35, 0.03, 0.22, 0], flash: 0.8,
    soil: [1.5, 1.15, 1.1, 0], seep: [1, 0.30, 0.04, 1], spill: [0.80, 0.18, 0.02, 0.5], glow: [1, 0.28, 0.04, 1],
    dots: [embers([1, 0.52, 0.14], 260), motes([0.42, 0.34, 0.32], 200, 0.8, 0.009, [0.03, -0.08, -0.01]), plume([[0.4, 0.02, -0.42], [0.62, 0.02, -0.55]], [0.20, 0.10, 0.09], 0.28, [0.06, 0.32], 0.08, 0.08, 46), bank([0.34, 0.08, 0.04], 0.14)],
  },
};
