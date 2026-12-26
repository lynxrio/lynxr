import {appleSignIn} from '../src/apple-auth';
import {Welcome} from '../src/onboarding/Welcome';
import {EmailPage,PinkButton,PinkField} from '../src/onboarding/EmailPage';
import {cheer} from '../src/cheer';
import {useSession} from '../src/auth';
import {whySignedOut} from '../src/signed-out';
import { googleSignIn,sendPasswordReset } from '../src/native-auth';
import { emailValid,passwordMinLength } from '../../shared/auth';
import { registerAccount,resendConfirmation,confirmationNotice,verifySignupCode } from '../src/registration';
import { mobileTransport } from '../src/client';
import { analytics } from '../src/analytics';
import {Agree,FlowButton,More} from '../src/redesign/ui';
import {paper} from '../src/ui';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { useNavigation } from 'expo-router';
import { Keyboard, Linking, View, TextInput as NativeInput } from 'react-native';
import { client, storage,backendUrl,publishableKey } from '../src/native-client';

export default function SignIn() {
  const navigation=useNavigation(),clock=useCallback((style:'light'|'dark')=>navigation.setOptions({statusBarStyle:style}),[navigation]);
  const [emailForm,setEmailForm]=useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice,setNotice]=useState<string|null>(whySignedOut);
  const [action,setAction]=useState<'password'|'google'|'apple'|'reset'|'resend'|'verify'|null>(null);
  const [mode,setMode]=useState<'in'|'up'|'confirm'>('in');
  const [agreed,setAgreed]=useState(false);
  const [resendAfter,setResendAfter]=useState(0);
  const [at,setAt]=useState<'email'|'password'|null>(null),[shown,setShown]=useState(false),[wrong,setWrong]=useState(0);
  const won=!!useSession();
  const lock = useRef(false);
  const passwordInput = useRef<ComponentRef<typeof NativeInput>>(null);

  async function submit() {
    if (!client || lock.current || !email.trim() || !password) return;
    if(!emailValid(email.trim())){setError('Enter a valid email address.');setWrong(n=>n+1);return;}
    if(mode==='up'&&(password.length<passwordMinLength||!agreed)){setError(!agreed?'Agree to the Terms and Privacy Policy to create your account.':'Use at least 8 characters for your password.');return;}
    lock.current = true;
    Keyboard.dismiss();
    setBusy(true);setAction('password');setNotice(null);
    setError(null);
    storage.clearIssue();cheer.on=true;let failed=false;
    try {
      if(mode==='up'){
        const result=await registerAccount({origin:backendUrl,key:publishableKey,email,password,agreed,request:mobileTransport(backendUrl,fetch),adopt:async tokens=>{
          const {error}=await client!.auth.setSession(tokens);if(error||storage.hasIssue())throw Error('Session unavailable');
        }});
        setPassword('');setAgreed(false);
        if(result==='confirm'){cheer.on=false;askForCode();setNotice(confirmationNotice);setResendAfter(Date.now()+60000);}
        return;
      }
      const result = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error?.code === 'email_not_confirmed') {
        // They left before typing the code. The one they had may have run out, so a new one goes out with the screen that takes it.
        cheer.on=false;askForCode();
        if(Date.now()<resendAfter)setNotice('Enter the 6-digit code from your email.');
        else try{setNotice(await resendConfirmation({origin:backendUrl,key:publishableKey,email,request:mobileTransport(backendUrl,fetch)}));setResendAfter(Date.now()+60000);}
        catch(e){setError(e instanceof Error?e.message:'Couldn’t send a new code. Try again.');}
      } else if (result.error) {
        failed=true;
        setError(result.error.code === 'invalid_credentials'
          ? 'Check your email and password and try again.'
          : 'Couldn’t sign in right now. Check your connection and try again.');
      } else setPassword('');
    } catch(e) {
      failed=true;
      setError(storage.hasIssue() ? 'Couldn’t save a secure session. Unlock your device and try again.' : mode==='up'&&e instanceof Error?e.message:'Couldn’t sign in right now. Try again.');
    } finally {
      if(failed){cheer.on=false;setWrong(n=>n+1);}
      lock.current = false;
      setBusy(false);setAction(null);
    }
  }

  /** The code screen, however they got there. */
  function askForCode(){setMode('confirm');setCode('');setPassword('');setShown(false);}

  async function alternate(kind:'google'|'apple'|'reset'|'resend') {
    if(lock.current)return;
    if(kind!=='google'&&kind!=='apple'&&!emailValid(email.trim())){setError('Enter a valid email address first.');return;}
    if(kind==='resend'&&Date.now()<resendAfter){if(mode!=='confirm'){askForCode();setError(null);setNotice('Enter the 6-digit code from your email.');}else setError('Wait a minute before asking for another code.');return;}
    lock.current=true;Keyboard.dismiss();setBusy(true);setAction(kind);setError(null);setNotice(null);
    try {
      if(kind==='apple'){const signedIn=await appleSignIn();if(!signedIn)setNotice('Apple sign-in cancelled.');}
      else if(kind==='google'){const signedIn=await googleSignIn();if(!signedIn)setNotice('Google sign-in cancelled.');}
      else if(kind==='resend'){setNotice(await resendConfirmation({origin:backendUrl,key:publishableKey,email,request:mobileTransport(backendUrl,fetch)}));setResendAfter(Date.now()+60000);askForCode();}
      else {setNotice(await sendPasswordReset(email.trim()));setPassword('');}
    }catch(e){setError(e instanceof Error?e.message:'Couldn’t complete this request. Try again.');}
    finally{lock.current=false;setBusy(false);setAction(null);}
  }

  async function verifyCode() {
    if (!client || lock.current) return;
    const digits = code.replace(/\D/g, '');
    if (digits.length !== 6) { setError('Enter the 6-digit code from your email.'); setWrong(n => n + 1); return; }
    lock.current = true; Keyboard.dismiss();
    setBusy(true); setAction('verify'); setNotice(null); setError(null);
    storage.clearIssue(); cheer.on = true; let failed = false;
    try {
      await verifySignupCode({
        origin: backendUrl,
        key: publishableKey,
        email,
        code: digits,
        request: mobileTransport(backendUrl, fetch),
        adopt: async tokens => {
          const { error, data } = await client!.auth.setSession(tokens);
          if (error || storage.hasIssue()) throw Error('Session unavailable');
          if (data.session?.user.id) analytics.capture(data.session.user.id, { event: 'mobile_sign_up_completed', method: 'email_otp' });
        },
      });
      setCode('');
    } catch (e) {
      failed = true;
      setError(e instanceof Error ? e.message : 'Couldn’t check that code. Try again.');
    } finally {
      if (failed) { cheer.on = false; setWrong(n => n + 1); }
      lock.current = false; setBusy(false); setAction(null);
    }
  }

  function changeMode(next:'in'|'up'){
    if(lock.current)return;
    setMode(next);setPassword('');setCode('');setShown(false);setAgreed(false);setError(null);setNotice(null);
  }
  async function openPolicy(path:'terms'|'privacy'){
    try{await Linking.openURL('https://lynxr.io/'+path+'/');}
    catch{setError('Couldn’t open this page. Visit lynxr.io/'+path+'/ in Safari.');}
  }

  if(!emailForm)return <Welcome bar={clock} email={()=>setEmailForm(true)} google={()=>void alternate('google')} apple={()=>void alternate('apple')} busy={busy} error={error} notice={notice} policy={path=>void openPolicy(path)}/>;
  const digits=code.replace(/\D/g,'');
  const ready=!!email.trim()&&!!password&&(mode!=='up'||agreed&&password.length>=passwordMinLength)&&!busy;
  const codeReady=digits.length===6&&!busy;
  const sending=busy&&action==='password';
  const verifying=busy&&action==='verify';
  return <EmailPage words={mode==='up'?['make it','yours.']:mode==='confirm'?['enter the','code.']:['what’s your','email?']} onBack={()=>{if(!busy){setError(null);setNotice(null);setEmailForm(false);}}} busy={busy} won={won} wrong={wrong}
    ready={mode==='confirm'?codeReady:ready} watching={at==='email'?{kind:'email',typed:email.length}:at==='password'?{kind:shown?'peek':'secret'}:null}
    says={error?{text:error,bad:true}:notice?{text:notice,bad:false}:mode==='confirm'?{text:'Enter the 6-digit code we sent to your email.',bad:false}:null}
    action={mode!=='confirm'?<PinkButton busy={sending||won} ready={ready} label={mode==='up'?(sending?'Creating account…':'Create account'):(sending||won?'Signing in…':'Sign in')} onPress={()=>void submit()}/>
      :<PinkButton busy={verifying||won} ready={codeReady} label={verifying?'Verifying…':'Verify code'} onPress={()=>void verifyCode()}/>}
    switcher={<FlowButton quiet label={mode==='in'?'New here? Create account':'Already have an account? Sign in'} disabled={busy} onPress={()=>changeMode(mode==='in'?'up':'in')}/>}
    more={mode==='in'?<More label="Trouble signing in?" tint={paper.ink}><View style={{gap:8}}>
      <FlowButton secondary busy={busy&&action==='reset'} label={action==='reset'?'Sending the link…':'Reset my password'} disabled={busy} onPress={()=>void alternate('reset')}/>
      <FlowButton secondary busy={busy&&action==='resend'} label="Send a new code" disabled={busy} onPress={()=>void alternate('resend')}/>
    </View></More>:mode==='confirm'?<View style={{gap:4,alignItems:'center'}}>
      <FlowButton quiet busy={busy&&action==='resend'} label="Send a new code" disabled={busy} onPress={()=>void alternate('resend')}/>
      <FlowButton quiet label="Use a different email" disabled={busy} onPress={()=>changeMode('up')}/>
    </View>:undefined}>
    <PinkField label="Email" value={email} onChangeText={v=>{setEmail(v);setError(null);}} placeholder="you@example.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete={mode==='up'?'email':'username'} editable={!busy&&mode!=='confirm'} returnKeyType="next" submitBehavior="submit" onFocus={()=>setAt('email')} onBlur={()=>setAt(v=>v==='email'?null:v)} onSubmitEditing={()=>passwordInput.current?.focus()}/>
    {mode==='confirm'&&<PinkField label="6-digit code" value={code} onChangeText={v=>{setCode(v.replace(/\D/g,'').slice(0,6));setError(null);}} placeholder="123456" keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6} editable={!busy} returnKeyType="go" onSubmitEditing={()=>void verifyCode()}/>}
    {mode!=='confirm'&&<PinkField ref={passwordInput} label="Password" hint={mode==='up'?'at least 8 characters':undefined} met={password.length>=passwordMinLength} value={password} onChangeText={v=>{setPassword(v);setError(null);}} secureTextEntry={!shown} shown={shown} onShow={()=>setShown(!shown)} autoCapitalize="none" autoCorrect={false} autoComplete={mode==='up'?'new-password':'current-password'} editable={!busy} returnKeyType="go" onFocus={()=>setAt('password')} onBlur={()=>setAt(v=>v==='password'?null:v)} onSubmitEditing={()=>void submit()}/>}
    {mode==='up'&&<View>
      <Agree label="I am 18 or older and agree to Terms and Privacy Policy" value={agreed} onChange={setAgreed} disabled={busy} tint={paper.ink}>I am 18 or older and agree to the Terms and Privacy Policy.</Agree>
      <View style={{flexDirection:'row',gap:4,marginLeft:-16}}><FlowButton quiet compact label="Read terms" onPress={()=>void openPolicy('terms')}/><FlowButton quiet compact label="Read privacy policy" onPress={()=>void openPolicy('privacy')}/></View>
    </View>}
  </EmailPage>;
}
