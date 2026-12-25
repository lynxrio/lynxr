import {desktop} from '../theme';
/**
 * One word to change. 'white': the blob is lynxr himself, his eyes right on it, and he stays white: the pink of creative mode comes out from
 * behind him as blocks. 'raspberry': he is a white ball on a pink blob all along. The menu itself is pink either way.
 */
export const look:'white'|'raspberry'='white';
export const whole=(look as string)==='white';
export const blobTint=whole?desktop.onCamera:desktop.gum;
/** In the corner he has no ball of his own, he is the whole blob, and his eyes are as big on it as on the logo. `shift`: he looks out from
 * the corner, so they sit a little up and in, clear of the edge and the screen's round corner. */
export const melt=whole?{body:0,eyes:1.55,shift:-7}:undefined;
