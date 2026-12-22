import {appleSignIn,AppleSignInButton} from '../src/apple-auth';
import {Welcome} from '../src/onboarding/Welcome';
import {Scene,Heading,SceneField} from '../src/onboarding/Scene';
import { googleSignIn,sendPasswordReset } from '../src/native-auth';
import { emailValid,passwordMinLength } from '../../shared/auth';
import { registerAccount,resendConfirmation,confirmationNotice } from '../src/registration';
import { mobileTransport } from '../src/client';
import {FlowButton,FlowText,FlowError,flowStyles} from '../src/redesign/ui';
import { useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Linking, Switch, View, TextInput as NativeInput } from 'react-native';
import { client, storage,backendUrl,publishableKey } from '../src/native-client';

export default function SignIn() {
  const [emailForm,setEmailForm]=useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice,setNotice]=useState<string|null>(null);
  const [action,setAction]=useState<'password'|'google'|'apple'|'reset'|'resend'|null>(null);
  const [mode,setMode]=useState<'in'|'up'|'confirm'>('in');
  const [agreed,setAgreed]=useState(false);
  const [resendAfter,setResendAfter]=useState(0);
  const lock = useRef(false);
  const passwordInput = useRef<ComponentRef<typeof NativeInput>>(null);

  async function submit() {
    if (!client || lock.current || !email.trim() || !password) return;
    if(!emailValid(email.trim())){setError('Enter a valid email address.');return;}
    if(mode==='up'&&(password.length<passwordMinLength||!agreed)){setError(!agreed?'Agree to the Terms and Privacy Policy to create your account.':'Use at least 8 characters for your password.');return;}
    lock.current = true;
    Keyboard.dismiss();
    setBusy(true);setAction('password');setNotice(null);
    setError(null);
    storage.clearIssue();
    try {
      if(mode==='up'){
        const result=await registerAccount({origin:backendUrl,key:publishableKey,email,password,agreed,request:mobileTransport(backendUrl,fetch),adopt:async tokens=>{
          const {error}=await client!.auth.setSession(tokens);if(error||storage.hasIssue())throw Error('Session unavailable');
        }});
        setPassword('');setAgreed(false);
        if(result==='confirm'){setMode('confirm');setNotice(confirmationNotice);setResendAfter(Date.now()+60000);}
        return;
      }
      const result = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) {
        setError(result.error.code === 'invalid_credentials'
          ? 'Check your email and password and try again.'
          : result.error.code === 'email_not_confirmed'
            ? 'Open the confirmation link in your email, then return here to sign in.'
            : 'Couldn’t sign in right now. Check your connection and try again.');
      } else setPassword('');
    } catch(e) {
      setError(storage.hasIssue() ? 'Couldn’t save a secure session. Unlock your device and try again.' : mode==='up'&&e instanceof Error?e.message:'Couldn’t sign in right now. Try again.');
    } finally {
      lock.current = false;
      setBusy(false);setAction(null);
    }
  }

  async function alternate(kind:'google'|'apple'|'reset'|'resend') {
    if(lock.current)return;
    if(kind!=='google'&&kind!=='apple'&&!emailValid(email.trim())){setError('Enter a valid email address first.');return;}
    if(kind==='resend'&&Date.now()<resendAfter){setError('Wait a minute before requesting another confirmation email.');return;}
    lock.current=true;Keyboard.dismiss();setBusy(true);setAction(kind);setError(null);setNotice(null);
    try {
      if(kind==='apple'){const signedIn=await appleSignIn();if(!signedIn)setNotice('Apple sign-in cancelled.');}
      else if(kind==='google'){const signedIn=await googleSignIn();if(!signedIn)setNotice('Google sign-in cancelled.');}
      else if(kind==='resend'){setResendAfter(Date.now()+60000);setNotice(await resendConfirmation({origin:backendUrl,key:publishableKey,email,request:mobileTransport(backendUrl,fetch)}));}
      else {setNotice(await sendPasswordReset(email.trim()));setPassword('');}
    }catch(e){setError(e instanceof Error?e.message:'Couldn’t complete this request. Try again.');}
    finally{lock.current=false;setBusy(false);setAction(null);}
  }

  function changeMode(next:'in'|'up'){
    if(lock.current)return;
    setMode(next);setPassword('');setAgreed(false);setError(null);setNotice(null);
  }
  async function openPolicy(path:'terms'|'privacy'){
    try{await Linking.openURL('https://lynxr.io/'+path+'/');}
    catch{setError('Couldn’t open this page. Visit lynxr.io/'+path+'/ in Safari.');}
  }

  if(!emailForm)return <Welcome email={()=>setEmailForm(true)} google={()=>void alternate('google')} apple={()=>void alternate('apple')} busy={busy} error={error} notice={notice} policy={path=>void openPolicy(path)}/>;
  return <Scene back onBack={()=>{if(!busy)setEmailForm(false);}}><Heading>{mode==='up'?'Make something yours.':mode==='confirm'?'Check your email.':'what’s your email?'}</Heading>
    <View style={{gap:16}}>
      <SceneField label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" editable={!busy&&mode!=='confirm'} returnKeyType="next" onSubmitEditing={()=>passwordInput.current?.focus()}/>
      {mode!=='confirm'&&<>
        <SceneField ref={passwordInput} label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete={mode==='up'?'new-password':'current-password'} editable={!busy} returnKeyType="go" onSubmitEditing={submit}/>
        {mode==='up'&&<>
          <FlowText quiet>Use at least 8 characters.</FlowText>
          <View style={flowStyles.row}><View style={{flex:1}}><FlowText quiet>I am 18 or older and agree to the Terms and Privacy Policy.</FlowText></View><Switch accessibilityLabel="I am 18 or older and agree to Terms and Privacy Policy" value={agreed} onValueChange={setAgreed} disabled={busy}/></View>
          <View style={flowStyles.row}><FlowButton secondary label="Terms" onPress={()=>void openPolicy('terms')}/><FlowButton secondary label="Privacy Policy" onPress={()=>void openPolicy('privacy')}/></View>
        </>}
      </>}
      <FlowError message={error}/>
      {notice&&<FlowText quiet>{notice}</FlowText>}
      {mode!=='confirm'&&<FlowButton busy={busy&&action==='password'} label={mode==='up'?(busy&&action==='password'?'Creating account…':'Create account'):(busy&&action==='password'?'Signing in…':'Sign in')} disabled={busy||!email.trim()||!password||mode==='up'&&(!agreed||password.length<passwordMinLength)} onPress={submit}/>}
    </View>
    {mode==='confirm'&&<FlowButton secondary busy={busy&&action==='resend'} label="Resend confirmation email" disabled={busy} onPress={()=>void alternate('resend')}/>}
    {mode==='in'&&<>
      <AppleSignInButton busy={busy} onPress={()=>void alternate('apple')}/>
      {<FlowButton secondary busy={busy&&action==='google'} label={action==='google'?'Opening Google…':'Continue with Google'} disabled={busy} onPress={()=>void alternate('google')}/>}
      <FlowButton secondary busy={busy&&action==='reset'} label={action==='reset'?'Sending reset link…':'Forgot your password?'} disabled={busy} onPress={()=>void alternate('reset')}/>
      <FlowButton secondary label="Resend confirmation email" disabled={busy} onPress={()=>void alternate('resend')}/>
    </>}
    <FlowButton secondary label={mode==='in'?'New to Lynxr? Create account':'Already have an account? Sign in'} disabled={busy} onPress={()=>changeMode(mode==='in'?'up':'in')}/>
    {mode==='confirm'&&<FlowButton secondary label="Use a different email" disabled={busy} onPress={()=>changeMode('up')}/>}
  </Scene>;
}
