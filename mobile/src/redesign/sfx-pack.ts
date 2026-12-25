export type BundledSfx = {
  id: string;
  file: string;
  title: string;
  source: number;
};

/** Owner-provided SFX pack bundled locally for instant offline preview and editing. */
export const sfxPack: readonly BundledSfx[] = [
  { id: '01-ceeday-huh', file: '01-ceeday-huh.mp3', title: 'Ceeday Huh', source: require('../../assets/sfx/01-ceeday-huh.mp3') },
  { id: '02-fahh', file: '02-fahh.mp3', title: 'Fahh', source: require('../../assets/sfx/02-fahh.mp3') },
  { id: '03-fail', file: '03-fail.mp3', title: 'Fail', source: require('../../assets/sfx/03-fail.mp3') },
  { id: '04-gear', file: '04-gear.mp3', title: 'Gear', source: require('../../assets/sfx/04-gear.mp3') },
  { id: '05-fahhh', file: '05-fahhh.mp3', title: 'Fahhh', source: require('../../assets/sfx/05-fahhh.mp3') },
  { id: '06-roblox', file: '06-roblox.mp3', title: 'Roblox', source: require('../../assets/sfx/06-roblox.mp3') },
  { id: '07-shocked', file: '07-shocked.mp3', title: 'Shocked', source: require('../../assets/sfx/07-shocked.mp3') },
  { id: '08-swish-whoosh', file: '08-swish-whoosh.mp3', title: 'Swish Whoosh', source: require('../../assets/sfx/08-swish-whoosh.mp3') },
  { id: '09-click', file: '09-click.mp3', title: 'Click', source: require('../../assets/sfx/09-click.mp3') },
  { id: '10-glitter', file: '10-glitter.mp3', title: 'Glitter', source: require('../../assets/sfx/10-glitter.mp3') },
  { id: '11-punch', file: '11-punch.mp3', title: 'Punch', source: require('../../assets/sfx/11-punch.mp3') },
  { id: '12-quack', file: '12-quack.mp3', title: 'Quack', source: require('../../assets/sfx/12-quack.mp3') },
  { id: '13-cha-ching-money', file: '13-cha-ching-money.mp3', title: 'Cha Ching Money', source: require('../../assets/sfx/13-cha-ching-money.mp3') },
  { id: '14-mouse-click', file: '14-mouse-click.mp3', title: 'Mouse Click', source: require('../../assets/sfx/14-mouse-click.mp3') },
  { id: '15-pop', file: '15-pop.mp3', title: 'Pop', source: require('../../assets/sfx/15-pop.mp3') },
  { id: '16-shocking', file: '16-shocking.mp3', title: 'Shocking', source: require('../../assets/sfx/16-shocking.mp3') },
  { id: '17-correct-answer', file: '17-correct-answer.mp3', title: 'Correct Answer', source: require('../../assets/sfx/17-correct-answer.mp3') },
  { id: '18-glitch', file: '18-glitch.mp3', title: 'Glitch', source: require('../../assets/sfx/18-glitch.mp3') },
  { id: '19-rizz', file: '19-rizz.mp3', title: 'Rizz', source: require('../../assets/sfx/19-rizz.mp3') },
  { id: '20-shocking', file: '20-shocking.mp3', title: 'Shocking', source: require('../../assets/sfx/20-shocking.mp3') },
  { id: '21-dun-dun', file: '21-dun-dun.mp3', title: 'Dun Dun', source: require('../../assets/sfx/21-dun-dun.mp3') },
  { id: '22-keyboard-typing', file: '22-keyboard-typing.mp3', title: 'Keyboard Typing', source: require('../../assets/sfx/22-keyboard-typing.mp3') },
  { id: '23-metallic-riser', file: '23-metallic-riser.mp3', title: 'Metallic Riser', source: require('../../assets/sfx/23-metallic-riser.mp3') },
  { id: '24-rizz', file: '24-rizz.mp3', title: 'Rizz', source: require('../../assets/sfx/24-rizz.mp3') },
  { id: '25-core', file: '25-core.mp3', title: 'Core', source: require('../../assets/sfx/25-core.mp3') },
  { id: '26-keyboard-typing', file: '26-keyboard-typing.mp3', title: 'Keyboard Typing', source: require('../../assets/sfx/26-keyboard-typing.mp3') },
  { id: '27-magic-reveal', file: '27-magic-reveal.mp3', title: 'Magic Reveal', source: require('../../assets/sfx/27-magic-reveal.mp3') },
  { id: '28-slap', file: '28-slap.mp3', title: 'Slap', source: require('../../assets/sfx/28-slap.mp3') },
  { id: '29-camera-shutter', file: '29-camera-shutter.mp3', title: 'Camera Shutter', source: require('../../assets/sfx/29-camera-shutter.mp3') },
  { id: '30-faah', file: '30-faah.mp3', title: 'Faah', source: require('../../assets/sfx/30-faah.mp3') },
  { id: '31-mouse-click', file: '31-mouse-click.mp3', title: 'Mouse Click', source: require('../../assets/sfx/31-mouse-click.mp3') },
  { id: '32-vine-boom', file: '32-vine-boom.mp3', title: 'Vine Boom', source: require('../../assets/sfx/32-vine-boom.mp3') },
  { id: '33-airy-whoosh', file: '33-airy-whoosh.mp3', title: 'Airy Whoosh', source: require('../../assets/sfx/33-airy-whoosh.mp3') },
  { id: '34-bruh', file: '34-bruh.mp3', title: 'Bruh', source: require('../../assets/sfx/34-bruh.mp3') },
  { id: '35-ding', file: '35-ding.mp3', title: 'Ding', source: require('../../assets/sfx/35-ding.mp3') },
  { id: '36-metal-gear', file: '36-metal-gear.mp3', title: 'Metal Gear', source: require('../../assets/sfx/36-metal-gear.mp3') },
  { id: '37-among-us-imposter', file: '37-among-us-imposter.mp3', title: 'Among Us Imposter', source: require('../../assets/sfx/37-among-us-imposter.mp3') },
  { id: '38-cash-register', file: '38-cash-register.mp3', title: 'Cash Register', source: require('../../assets/sfx/38-cash-register.mp3') },
  { id: '39-ding', file: '39-ding.mp3', title: 'Ding', source: require('../../assets/sfx/39-ding.mp3') },
  { id: '40-camera-shutter', file: '40-camera-shutter.mp3', title: 'Camera Shutter', source: require('../../assets/sfx/40-camera-shutter.mp3') },
  { id: '41-outro-voice-chant-unlabelled', file: '41-outro-voice-chant-unlabelled.mp3', title: 'Outro Voice Chant Unlabelled', source: require('../../assets/sfx/41-outro-voice-chant-unlabelled.mp3') },
  { id: '42-riser', file: '42-riser.mp3', title: 'Riser', source: require('../../assets/sfx/42-riser.mp3') },
  { id: '43-explosion', file: '43-explosion.mp3', title: 'Explosion', source: require('../../assets/sfx/43-explosion.mp3') },
] as const;
