// The artists' own wallpapers, offered as downloads exactly as they are. Never drawn on the page or on a block.
const FILES = import.meta.glob<string>('../../microworlds assets/*.jpg', { query: '?url', import: 'default', eager: true });
const NAME: Record<string, string> = {
  'futuristic-city': '-5', 'downtown': '-8', 'moon-landing': '-9', 'old-farm': '-10', 'medieval': '-12', 'fossils': '-14',
  'easter-island': '-15', 'mars-mission': '-17', 'blocky': '-20', 'western-town': '-21', 'toxic-spill': '-23', 'extinction': '',
  'hell': '27', 'shipwreck': '-3', 'north-pole': '-13', 'antarctica': '-4', 'mediterranean': '-2', 'lonely-island': '24',
  'tropical-shore': '01', 'crystal-caves': '-19', 'ethereum-mine': '-18', 'nuclear-wasteland': '-22', 'mount-everest': '-7', 'canyons': '-11',
  'egyptian-desert': '-16', 'volcanic-wasteland': '-6',
};
export const original = (id: string) => FILES[`../../microworlds assets/wallpaperflare.com_wallpaper${NAME[id]}.jpg`];
