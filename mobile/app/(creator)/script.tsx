import {useLocalSearchParams} from 'expo-router';
import {OwnScript} from '../../src/redesign/OwnScript';
/** From the "script" block, or from a brand's scripts. */
export default function MyScript(){return <OwnScript links brand={useLocalSearchParams<{brand?:string}>().brand}/>;}
