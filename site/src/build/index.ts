import type { Kit } from './kit';
type Builder = (k: Kit) => Promise<void>;
const barren = () => import('./barren'), sea = () => import('./sea'), heights = () => import('./heights'), towns = () => import('./towns'), cities = () => import('./cities');
/** Which file builds which world. */
export const BUILD: Record<string, () => Promise<Builder>> = {
  'mars-mission': () => barren().then((m) => m.mars), 'moon-landing': () => barren().then((m) => m.moon), 'easter-island': () => barren().then((m) => m.easter), hell: () => barren().then((m) => m.hell), fossils: () => barren().then((m) => m.fossils),
  'lonely-island': () => sea().then((m) => m.lonely), 'tropical-shore': () => import('./tropical').then((m) => m.tropical), mediterranean: () => sea().then((m) => m.mediterranean), shipwreck: () => sea().then((m) => m.shipwreck), 'north-pole': () => sea().then((m) => m.northPole), antarctica: () => sea().then((m) => m.antarctica),
  'mount-everest': () => heights().then((m) => m.everest), canyons: () => heights().then((m) => m.canyons), 'egyptian-desert': () => heights().then((m) => m.egypt), 'nuclear-wasteland': () => heights().then((m) => m.nuclear), 'crystal-caves': () => heights().then((m) => m.crystals), 'volcanic-wasteland': () => import('./volcanic').then((m) => m.volcanic), 'ethereum-mine': () => heights().then((m) => m.mine),
  'old-farm': () => towns().then((m) => m.farm), 'western-town': () => towns().then((m) => m.western), medieval: () => towns().then((m) => m.medieval), blocky: () => towns().then((m) => m.blocky),
  downtown: () => cities().then((m) => m.downtown), 'futuristic-city': () => cities().then((m) => m.future), extinction: () => cities().then((m) => m.extinction), 'toxic-spill': () => cities().then((m) => m.toxic),
};
