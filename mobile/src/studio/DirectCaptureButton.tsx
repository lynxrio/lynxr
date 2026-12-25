import {useRouter} from 'expo-router';
import {FlowButton} from '../redesign/ui';
export function DirectCaptureButton(){
 const router=useRouter();
 return <FlowButton secondary label="Skip the script, just film" onPress={()=>router.push({pathname:'/record',params:{from:'create'}})}/>;
}
