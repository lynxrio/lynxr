import {desktop} from '../theme';
import {blobIn} from './Arrive';
/**
 * One word to change. 'white': the blob is lynxr himself, his eyes right on it, and the pink is inside him: he blushes when he is pressed
 * and it pours out as creative mode. 'raspberry': he is a white ball on a pink blob all along. The menu itself is pink either way.
 */
export const look:'white'|'raspberry'='white';
export const whole=(look as string)==='white';
export const blobTint=whole?desktop.bg:desktop.gum;
/** While the blob grows in, the ball he starts as melts into it, and his eyes grow to suit the bigger body. */
export const melt=whole?{body:blobIn.interpolate({inputRange:[0,0.75,1],outputRange:[1,1,0],extrapolate:'clamp'}),eyes:blobIn.interpolate({inputRange:[0,1],outputRange:[1,1.25],extrapolate:'clamp'})}:undefined;
