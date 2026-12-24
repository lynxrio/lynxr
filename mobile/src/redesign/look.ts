import {desktop} from '../theme';
/**
 * One word to change. 'white': the blob is lynxr himself, his eyes right on it, and he stays white: the pink of creative mode comes out from
 * behind him as blocks. 'raspberry': he is a white ball on a pink blob all along. The menu itself is pink either way.
 */
export const look:'white'|'raspberry'='white';
export const whole=(look as string)==='white';
export const blobTint=whole?desktop.bg:desktop.gum;
/** In the corner he has no ball of his own, he is the whole blob, and his eyes are bigger to suit it. */
export const melt=whole?{body:0,eyes:1.25}:undefined;
