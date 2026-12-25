import { Stack } from 'expo-router';
import { View } from 'react-native';
import { InBlocks, toneOf } from '../../src/blocks/blocks';
import { useSession } from '../../src/auth';
import { useClock } from '../../src/clock';
import { LibraryProvider } from '../../src/library';
import { BottomCreatorBar } from '../../src/redesign/BottomCreatorBar';

export default function CreatorLayout() {
  const session = useSession(), clock = useClock();
  if (!session) return null;
  return <LibraryProvider key={session.user.id} userId={session.user.id}>
    <View style={{flex:1}}>
      <Stack screenLayout={({children,route})=><InBlocks tone={toneOf(route.name)}>{children}</InBlocks>} screenOptions={({route})=>({ headerShown:false,statusBarStyle:toneOf(route.name)?'light':clock })}>
        {/* These only point at one of the pages on index. */}
        {['settings','library','projects','post','editor'].map(name=><Stack.Screen key={name} name={name} options={{animation:'none'}}/>)}
        {/* From inside creative mode they are already there under it. From home they come in like any page. */}
        {['script','record'].map(name=><Stack.Screen key={name} name={name} options={({route})=>({animation:(route.params as {still?:string}|undefined)?.still?'none':'default'})}/>)}
      </Stack>
      <BottomCreatorBar owner={session.user.id}/>
    </View>
  </LibraryProvider>;
}
