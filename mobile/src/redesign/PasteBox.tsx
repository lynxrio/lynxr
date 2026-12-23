import {View} from 'react-native';
import {useRouter} from 'expo-router';
import {pastedVideo} from '../pasted';
import {PasteButton} from './PasteButton';
/** Copy a video's link, tap once, and it is picked up. */
export function PasteBox(){
 const router=useRouter();
 return <View testID="create-script"><PasteButton hint="Copied a tiktok or reel you like?" take={text=>{const url=pastedVideo(text);if(!url)return false;router.push({pathname:'/create',params:{url}});return true;}}/></View>;
}
