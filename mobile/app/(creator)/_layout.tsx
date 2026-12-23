import { Stack } from 'expo-router';
import { View } from 'react-native';
import { useSession } from '../../src/auth';
import { LibraryProvider } from '../../src/library';
import { BottomCreatorBar } from '../../src/redesign/BottomCreatorBar';

export default function CreatorLayout() {
  const session = useSession();
  if (!session) return null;
  return <LibraryProvider key={session.user.id} userId={session.user.id}>
    <View style={{flex:1}}>
      <Stack screenOptions={{ headerShown:false,statusBarStyle:'dark' }}>
        {/* These only point at one of the three pages on index. */}
        {['settings','library','projects'].map(name=><Stack.Screen key={name} name={name} options={{animation:'none'}}/>)}
      </Stack>
      <BottomCreatorBar owner={session.user.id}/>
    </View>
  </LibraryProvider>;
}
