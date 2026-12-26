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
  { id: '05-roblox', file: '05-roblox.mp3', title: 'Roblox', source: require('../../assets/sfx/05-roblox.mp3') },
  { id: '06-shocked', file: '06-shocked.mp3', title: 'Shocked', source: require('../../assets/sfx/06-shocked.mp3') },
  { id: '07-swish-whoosh', file: '07-swish-whoosh.mp3', title: 'Swish Whoosh', source: require('../../assets/sfx/07-swish-whoosh.mp3') },
  { id: '08-click', file: '08-click.mp3', title: 'Click', source: require('../../assets/sfx/08-click.mp3') },
  { id: '09-glitter', file: '09-glitter.mp3', title: 'Glitter', source: require('../../assets/sfx/09-glitter.mp3') },
  { id: '10-punch', file: '10-punch.mp3', title: 'Punch', source: require('../../assets/sfx/10-punch.mp3') },
  { id: '11-quack', file: '11-quack.mp3', title: 'Quack', source: require('../../assets/sfx/11-quack.mp3') },
  { id: '12-cha-ching-money', file: '12-cha-ching-money.mp3', title: 'Cha Ching Money', source: require('../../assets/sfx/12-cha-ching-money.mp3') },
  { id: '13-mouse-click', file: '13-mouse-click.mp3', title: 'Mouse Click', source: require('../../assets/sfx/13-mouse-click.mp3') },
  { id: '14-pop', file: '14-pop.mp3', title: 'Pop', source: require('../../assets/sfx/14-pop.mp3') },
  { id: '15-shocking', file: '15-shocking.mp3', title: 'Shocking', source: require('../../assets/sfx/15-shocking.mp3') },
  { id: '16-correct-answer', file: '16-correct-answer.mp3', title: 'Correct Answer', source: require('../../assets/sfx/16-correct-answer.mp3') },
  { id: '17-glitch', file: '17-glitch.mp3', title: 'Glitch', source: require('../../assets/sfx/17-glitch.mp3') },
  { id: '18-rizz', file: '18-rizz.mp3', title: 'Rizz', source: require('../../assets/sfx/18-rizz.mp3') },
  { id: '19-shocking', file: '19-shocking.mp3', title: 'Shocking', source: require('../../assets/sfx/19-shocking.mp3') },
  { id: '20-dun-dun', file: '20-dun-dun.mp3', title: 'Dun Dun', source: require('../../assets/sfx/20-dun-dun.mp3') },
  { id: '21-keyboard-typing', file: '21-keyboard-typing.mp3', title: 'Keyboard Typing', source: require('../../assets/sfx/21-keyboard-typing.mp3') },
  { id: '22-metallic-riser', file: '22-metallic-riser.mp3', title: 'Metallic Riser', source: require('../../assets/sfx/22-metallic-riser.mp3') },
  { id: '23-rizz', file: '23-rizz.mp3', title: 'Rizz', source: require('../../assets/sfx/23-rizz.mp3') },
  { id: '24-core', file: '24-core.mp3', title: 'Core', source: require('../../assets/sfx/24-core.mp3') },
  { id: '25-keyboard-typing', file: '25-keyboard-typing.mp3', title: 'Keyboard Typing', source: require('../../assets/sfx/25-keyboard-typing.mp3') },
  { id: '26-magic-reveal', file: '26-magic-reveal.mp3', title: 'Magic Reveal', source: require('../../assets/sfx/26-magic-reveal.mp3') },
  { id: '27-slap', file: '27-slap.mp3', title: 'Slap', source: require('../../assets/sfx/27-slap.mp3') },
  { id: '28-camera-shutter', file: '28-camera-shutter.mp3', title: 'Camera Shutter', source: require('../../assets/sfx/28-camera-shutter.mp3') },
  { id: '29-faah', file: '29-faah.mp3', title: 'Faah', source: require('../../assets/sfx/29-faah.mp3') },
  { id: '30-mouse-click', file: '30-mouse-click.mp3', title: 'Mouse Click', source: require('../../assets/sfx/30-mouse-click.mp3') },
  { id: '31-vine-boom', file: '31-vine-boom.mp3', title: 'Vine Boom', source: require('../../assets/sfx/31-vine-boom.mp3') },
  { id: '32-airy-whoosh', file: '32-airy-whoosh.mp3', title: 'Airy Whoosh', source: require('../../assets/sfx/32-airy-whoosh.mp3') },
  { id: '33-bruh', file: '33-bruh.mp3', title: 'Bruh', source: require('../../assets/sfx/33-bruh.mp3') },
  { id: '34-ding', file: '34-ding.mp3', title: 'Ding', source: require('../../assets/sfx/34-ding.mp3') },
  { id: '35-metal-gear', file: '35-metal-gear.mp3', title: 'Metal Gear', source: require('../../assets/sfx/35-metal-gear.mp3') },
  { id: '36-among-us-imposter', file: '36-among-us-imposter.mp3', title: 'Among Us Imposter', source: require('../../assets/sfx/36-among-us-imposter.mp3') },
  { id: '37-cash-register', file: '37-cash-register.mp3', title: 'Cash Register', source: require('../../assets/sfx/37-cash-register.mp3') },
  { id: '38-ding', file: '38-ding.mp3', title: 'Ding', source: require('../../assets/sfx/38-ding.mp3') },
  { id: '39-camera-shutter', file: '39-camera-shutter.mp3', title: 'Camera Shutter', source: require('../../assets/sfx/39-camera-shutter.mp3') },
  { id: '40-outro-voice-chant-unlabelled', file: '40-outro-voice-chant-unlabelled.mp3', title: 'Outro Voice Chant Unlabelled', source: require('../../assets/sfx/40-outro-voice-chant-unlabelled.mp3') },
  { id: '41-riser', file: '41-riser.mp3', title: 'Riser', source: require('../../assets/sfx/41-riser.mp3') },
  { id: '42-explosion', file: '42-explosion.mp3', title: 'Explosion', source: require('../../assets/sfx/42-explosion.mp3') },
] as const;
