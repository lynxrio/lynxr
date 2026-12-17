import { useEffect,useMemo,useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { allowanceState } from '../../../shared/product';
import { useSession } from '../../src/auth';
import { productApi } from '../../src/product-api';
import { productFlags } from '../../src/product-features';
import { client } from '../../src/native-client';
import { Back,Button,ErrorText,LoadingCard,Screen,styles,Text } from '../../src/ui';

export default function Plan() {
  const owner=useSession()!.user.id,router=useRouter();
  const api=useMemo(()=>productApi(client!,owner),[owner]);
  const [data,setData]=useState<Awaited<ReturnType<typeof api.entitlements>>|null>(null);
  const [loading,setLoading]=useState(true),[error,setError]=useState<string|null>(null),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;setLoading(true);setError(null);setData(null);
    if(!productFlags.BILLING_LIVE){setLoading(false);setError('Plan information is temporarily unavailable.');return;}
    void api.entitlements().then(d=>{if(active)setData(d);}).catch(()=>{if(active)setError('Couldn’t load your plan. Your saved scripts and local recordings remain available.');}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[api,attempt]);
  const allowance=data?.allowance, state=allowance?allowanceState(allowance):null;
  const label=data?(data.plan.plans[data.plan.plan_code??data.allowance.plan]?.label??data.allowance.plan):'';
  return <Screen>
    <Back onPress={()=>router.replace('/settings')}/>
    <Text accessibilityRole="header" style={styles.h1}>Plan and usage</Text>
    <ErrorText message={error}/>
    {loading&&<LoadingCard label="Loading your server-reported plan…"/>}
    {!loading&&!data&&!error&&<Text style={styles.dim}>No plan information is available.</Text>}
    {data&&allowance&&<View style={styles.card}>
      <Text style={styles.h2}>{label}</Text>
      {data.plan.features.includes('complimentary_pro')&&allowance.plan==='pro'&&<Text style={styles.body}>Complimentary access · no payment or automatic renewal</Text>}
      <Text style={styles.body}>Subscription status: {data.plan.status}</Text>
      <Text style={styles.body}>{allowance.used} / {allowance.granted} scripts{allowance.period_days?' in the rolling '+allowance.period_days+' days':' in your allowance'}</Text>
      {allowance.daily_max>0&&<Text style={styles.body}>{allowance.used_24h} / {allowance.daily_max} in the last 24 hours</Text>}
      <Text style={styles.dim}>{state?.blocked?'New scripts are currently limited by your server allowance.':'Allowance is available. Generation also requires the configured generation service.'}</Text>
      {allowance.next_room_at&&<Text style={styles.dim}>Next room: {new Date(allowance.next_room_at).toLocaleString()}</Text>}
      <Text style={styles.dim}>Existing scripts and this device’s recordings remain accessible when a limit is reached.</Text>
      <Text style={styles.kicker}>Granted features</Text>
      {data.plan.features.length?data.plan.features.map(feature=><Text key={feature} style={styles.body}>{feature.replaceAll('_',' ')}</Text>):<Text style={styles.dim}>No additional feature grants.</Text>}
    </View>}
    <Text style={styles.dim}>Plan information uses the same account contracts as the web application. This app has no in-app purchases or automatic renewal. Contact support with access questions.</Text>
    <Button secondary label="Refresh plan" disabled={loading} onPress={()=>setAttempt(n=>n+1)}/>
  </Screen>;
}
