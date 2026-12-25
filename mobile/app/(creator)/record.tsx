import {useLocalSearchParams,useRouter} from 'expo-router';
import {Film} from '../../src/redesign/Film';
import {PageLink} from '../../src/redesign/Pager';
/** The camera is one of the pages. From the middle of writing a script it opens over that instead, so going back leads to what they had. */
export default function Record(){
 const router=useRouter(),{from}=useLocalSearchParams<{from?:string}>();
 return from&&router.canGoBack()?<Film leave={()=>router.back()}/>:<PageLink page="teleprompter"/>;
}
