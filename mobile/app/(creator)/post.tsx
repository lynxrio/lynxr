import {useState} from 'react';
import {View} from 'react-native';
import {useRouter} from 'expo-router';
import {backFrom} from '../../src/redesign/creative';
import {ProjectList} from '../../src/redesign/ProjectList';
import {Back,Button,Screen,Text,styles} from '../../src/ui';
/** From the "post" layer: every finished video, and picking one opens it with posting one tap away. */
export default function Post(){
 const router=useRouter(),[attempt,setAttempt]=useState(0);
 return <Screen title="Post" header={<View style={{paddingHorizontal:22,minHeight:52,justifyContent:'center'}}><Back label="Back" onPress={()=>backFrom(router)}/></View>}>
  <Text accessibilityRole="header" style={styles.h1}>What are you posting?</Text>
  <ProjectList only="post" attempt={attempt} again={()=>setAttempt(n=>n+1)} empty={<View style={{gap:22}}><Text style={styles.dim}>No finished videos yet. Finish one in the editor and it shows up here.</Text><Button label="Open the editor" onPress={()=>router.replace('/editor')}/></View>}/>
 </Screen>;
}
