import { Stack,useSegments } from 'expo-router';
import { useSession } from '../../src/auth';
import { LibraryProvider } from '../../src/library';

export default function CreatorLayout() {
  const session = useSession();
  const parts:readonly string[]=useSegments();
  const light=['onboarding','connections','inbox'].some(route=>parts.includes(route))||parts.length===1||parts[1]==='index';
  if (!session) return null;
  return <LibraryProvider key={session.user.id} userId={session.user.id}>
    <Stack screenOptions={{ headerShown:false,statusBarStyle:light?'dark':'light' }}/>
  </LibraryProvider>;
}
