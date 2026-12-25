export type BundledSfx = {
  id: string;
  file: string;
  title: string;
  source: number;
};

/** Owner-provided SFX pack bundled locally for instant offline preview and editing. */
export const sfxPack: readonly BundledSfx[] = [
  { id: '01-ceeday-huh', file: '01-ceeday-huh.mp3', title: 'Ceeday Huh', source: require('../../assets/sfx/01-ceeday-huh.mp3') },
  { id: '01-fahh', file: '01-fahh.mp3', title: 'Fahh', source: require('../../assets/sfx/01-fahh.mp3') },
  { id: '01-fail', file: '01-fail.mp3', title: 'Fail', source: require('../../assets/sfx/01-fail.mp3') },
  { id: '01-gear', file: '01-gear.mp3', title: 'Gear', source: require('../../assets/sfx/01-gear.mp3') },
  { id: '02-fahhh', file: '02-fahhh.mp3', title: 'Fahhh', source: require('../../assets/sfx/02-fahhh.mp3') },
  { id: '02-roblox', file: '02-roblox.mp3', title: 'Roblox', source: require('../../assets/sfx/02-roblox.mp3') },
  { id: '02-shocked', file: '02-shocked.mp3', title: 'Shocked', source: require('../../assets/sfx/02-shocked.mp3') },
  { id: '02-swish-whoosh', file: '02-swish-whoosh.mp3', title: 'Swish Whoosh', source: require('../../assets/sfx/02-swish-whoosh.mp3') },
  { id: '03-click', file: '03-click.mp3', title: 'Click', source: require('../../assets/sfx/03-click.mp3') },
  { id: '03-glitter', file: '03-glitter.mp3', title: 'Glitter', source: require('../../assets/sfx/03-glitter.mp3') },
  { id: '03-punch', file: '03-punch.mp3', title: 'Punch', source: require('../../assets/sfx/03-punch.mp3') },
  { id: '03-quack', file: '03-quack.mp3', title: 'Quack', source: require('../../assets/sfx/03-quack.mp3') },
  { id: '04-cha-ching-money', file: '04-cha-ching-money.mp3', title: 'Cha Ching Money', source: require('../../assets/sfx/04-cha-ching-money.mp3') },
  { id: '04-mouse-click', file: '04-mouse-click.mp3', title: 'Mouse Click', source: require('../../assets/sfx/04-mouse-click.mp3') },
  { id: '04-pop', file: '04-pop.mp3', title: 'Pop', source: require('../../assets/sfx/04-pop.mp3') },
  { id: '04-shocking', file: '04-shocking.mp3', title: 'Shocking', source: require('../../assets/sfx/04-shocking.mp3') },
  { id: '05-correct-answer', file: '05-correct-answer.mp3', title: 'Correct Answer', source: require('../../assets/sfx/05-correct-answer.mp3') },
  { id: '05-glitch', file: '05-glitch.mp3', title: 'Glitch', source: require('../../assets/sfx/05-glitch.mp3') },
  { id: '05-rizz', file: '05-rizz.mp3', title: 'Rizz', source: require('../../assets/sfx/05-rizz.mp3') },
  { id: '05-shocking', file: '05-shocking.mp3', title: 'Shocking', source: require('../../assets/sfx/05-shocking.mp3') },
  { id: '06-dun-dun', file: '06-dun-dun.mp3', title: 'Dun Dun', source: require('../../assets/sfx/06-dun-dun.mp3') },
  { id: '06-keyboard-typing', file: '06-keyboard-typing.mp3', title: 'Keyboard Typing', source: require('../../assets/sfx/06-keyboard-typing.mp3') },
  { id: '06-metallic-riser', file: '06-metallic-riser.mp3', title: 'Metallic Riser', source: require('../../assets/sfx/06-metallic-riser.mp3') },
  { id: '06-rizz', file: '06-rizz.mp3', title: 'Rizz', source: require('../../assets/sfx/06-rizz.mp3') },
  { id: '07-core', file: '07-core.mp3', title: 'Core', source: require('../../assets/sfx/07-core.mp3') },
  { id: '07-keyboard-typing', file: '07-keyboard-typing.mp3', title: 'Keyboard Typing', source: require('../../assets/sfx/07-keyboard-typing.mp3') },
  { id: '07-magic-reveal', file: '07-magic-reveal.mp3', title: 'Magic Reveal', source: require('../../assets/sfx/07-magic-reveal.mp3') },
  { id: '07-slap', file: '07-slap.mp3', title: 'Slap', source: require('../../assets/sfx/07-slap.mp3') },
  { id: '08-camera-shutter', file: '08-camera-shutter.mp3', title: 'Camera Shutter', source: require('../../assets/sfx/08-camera-shutter.mp3') },
  { id: '08-faah', file: '08-faah.mp3', title: 'Faah', source: require('../../assets/sfx/08-faah.mp3') },
  { id: '08-mouse-click', file: '08-mouse-click.mp3', title: 'Mouse Click', source: require('../../assets/sfx/08-mouse-click.mp3') },
  { id: '08-vine-boom', file: '08-vine-boom.mp3', title: 'Vine Boom', source: require('../../assets/sfx/08-vine-boom.mp3') },
  { id: '09-airy-whoosh', file: '09-airy-whoosh.mp3', title: 'Airy Whoosh', source: require('../../assets/sfx/09-airy-whoosh.mp3') },
  { id: '09-bruh', file: '09-bruh.mp3', title: 'Bruh', source: require('../../assets/sfx/09-bruh.mp3') },
  { id: '09-ding', file: '09-ding.mp3', title: 'Ding', source: require('../../assets/sfx/09-ding.mp3') },
  { id: '09-metal-gear', file: '09-metal-gear.mp3', title: 'Metal Gear', source: require('../../assets/sfx/09-metal-gear.mp3') },
  { id: '10-among-us-imposter', file: '10-among-us-imposter.mp3', title: 'Among Us Imposter', source: require('../../assets/sfx/10-among-us-imposter.mp3') },
  { id: '10-cash-register', file: '10-cash-register.mp3', title: 'Cash Register', source: require('../../assets/sfx/10-cash-register.mp3') },
  { id: '10-ding', file: '10-ding.mp3', title: 'Ding', source: require('../../assets/sfx/10-ding.mp3') },
  { id: '11-camera-shutter', file: '11-camera-shutter.mp3', title: 'Camera Shutter', source: require('../../assets/sfx/11-camera-shutter.mp3') },
  { id: '11-outro-voice-chant-unlabelled', file: '11-outro-voice-chant-unlabelled.mp3', title: 'Outro Voice Chant Unlabelled', source: require('../../assets/sfx/11-outro-voice-chant-unlabelled.mp3') },
  { id: '11-riser', file: '11-riser.mp3', title: 'Riser', source: require('../../assets/sfx/11-riser.mp3') },
  { id: '12-explosion', file: '12-explosion.mp3', title: 'Explosion', source: require('../../assets/sfx/12-explosion.mp3') },
] as const;
