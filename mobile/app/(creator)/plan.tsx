import {openPage} from '../../src/redesign/pages';
import { useEffect,useMemo,useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { allowanceState } from '../../../shared/product';
import { useSession } from '../../src/auth';
import { productApi } from '../../src/product-api';
import { productFlags } from '../../src/product-features';
import { client } from '../../src/native-client';
import { Back,ErrorText,LoadingCard,Progress,Screen,styles,Text } from '../../src/ui';
import { More } from '../../src/redesign/ui';

export default function Plan() {
  const owner=useSession()!.user.id,router=useRouter();
  const api=useMemo(()=>productApi(client!,owner),[owner]);
  const [data,setData]=useState<Awaited<ReturnType<typeof api.entitlements>>|null>(null);
  const [loading,setLoading]=useState(true),[error,setError]=useState<string|null>(null),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;setLoading(true);setError(null);setData(null);
    if(!productFlags.BILLING_LIVE){setLoading(false);setError('Plan information is temporarily unavailable.');return;}
    void api.entitlements().then(d=>{if(active)setData(d);}).catch(()=>{if(active)setError('We couldn’t load your plan. Pull down to try again. Your scripts and videos are still here.');}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[api,attempt]);
  const allowance=data?.allowance, state=allowance?allowanceState(allowance):null;
  const label=data?(data.plan.plans[data.plan.plan_code??data.allowance.plan]?.label??data.allowance.plan):'';
  return <Screen onRefresh={()=>setAttempt(n=>n+1)} refreshing={loading&&attempt>0}
    header={<View style={{paddingHorizontal:22,minHeight:52,justifyContent:'center'}}><Back label="Back to profile" onPress={()=>openPage(router,'profile')}/></View>}>
    <Text accessibilityRole="header" style={styles.h1}>Your plan</Text>
    <ErrorText message={error}/>
    {loading&&<LoadingCard label="Getting your plan…"/>}
    {!loading&&!data&&!error&&<Text style={styles.dim}>No plan information is available.</Text>}
    {data&&allowance&&<>
      <View style={{gap:14}}>
        <View><Text style={{fontSize:64,lineHeight:72,fontWeight:'700',letterSpacing:-2,fontVariant:['tabular-nums']}}>{Math.max(0,allowance.granted-allowance.used)}</Text>
          <Text style={styles.body}>scripts left{allowance.period_days?`, counted over ${allowance.period_days} days`:''}</Text></View>
        <Progress value={allowance.used} total={allowance.granted} label={`${allowance.used} of ${allowance.granted} scripts used`}/>
        <Text style={styles.dim}>{allowance.used} of {allowance.granted} used{allowance.daily_max>0?` · ${allowance.used_24h} of ${allowance.daily_max} in the last 24 hours`:''}</Text>
        {state?.blocked&&<Text style={styles.body}>You can’t start a new script right now. Everything you’ve made is still here.</Text>}
        {allowance.next_room_at&&<Text style={styles.dim}>Next one opens {new Date(allowance.next_room_at).toLocaleString()}</Text>}
      </View>
      <View style={{gap:2}}><Text style={styles.h2}>{label}</Text>
        {data.plan.status!=='none'&&<Text style={styles.dim}>{data.plan.status.replaceAll('_',' ')}</Text>}
        {data.plan.features.includes('complimentary_pro')&&allowance.plan==='pro'&&<Text style={styles.dim}>On us. No payment, and it doesn’t renew by itself.</Text>}</View>
      <More label="What’s included">{data.plan.features.length?<View style={{gap:6}}>{data.plan.features.map(feature=><Text key={feature} style={styles.body}>{feature.replaceAll('_',' ')}</Text>)}</View>:<Text style={styles.dim}>Nothing extra on this plan.</Text>}</More>
    </>}
    <Text style={styles.dim}>It’s the same plan as on the website. This app has no in-app purchases or automatic renewal. Question about your plan? Tap get help in profile.</Text>
  </Screen>;
}
