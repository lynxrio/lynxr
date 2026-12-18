import { googleSignIn,sendPasswordReset } from '../src/native-auth';
import { emailValid,passwordMinLength } from '../../shared/auth';
import { registerAccount,resendConfirmation,confirmationNotice } from '../src/registration';
import { mobileTransport } from '../src/client';
import { Text, Field as TextInput } from '../src/ui';
import { useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Linking, Switch, View, TextInput as NativeInput } from 'react-native';
import { client, storage,backendUrl,publishableKey } from '../src/native-client';
import { Button, color, ErrorText, Screen, styles, Wordmark } from '../src/ui';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice,setNotice]=useState<string|null>(null);
  const [action,setAction]=useState<'password'|'google'|'reset'|'resend'|null>(null);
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

  async function alternate(kind:'google'|'reset'|'resend') {
    if(lock.current)return;
    if(kind!=='google'&&!emailValid(email.trim())){setError('Enter a valid email address first.');return;}
    if(kind==='resend'&&Date.now()<resendAfter){setError('Wait a minute before requesting another confirmation email.');return;}
    lock.current=true;Keyboard.dismiss();setBusy(true);setAction(kind);setError(null);setNotice(null);
    try {
      if(kind==='google'){const signedIn=await googleSignIn();if(!signedIn)setNotice('Google sign-in cancelled.');}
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

  return <Screen>
    <Wordmark />
    <View style={{ paddingTop: 38, paddingBottom: 8, gap: 10 }}>
      <Text accessibilityRole="header" style={styles.h1}>{mode==='up'?'Create account':mode==='confirm'?'Check your email':'Sign in'}</Text>
      <Text style={styles.dim}>Your brands, scripts and creator workspace.</Text>
    </View>
    <View style={[styles.card, { padding: 0, borderWidth: 0, backgroundColor: 'transparent', gap: 12 }]}>
      <Text style={styles.kicker}>Email</Text>
      <TextInput accessibilityLabel="Email" style={styles.input} value={email} onChangeText={setEmail}
        placeholder="you@example.com" placeholderTextColor={color.dim} autoCapitalize="none"
        autoCorrect={false} keyboardType="email-address" autoComplete="email" editable={!busy&&mode!=='confirm'}
        returnKeyType="next" onSubmitEditing={() => passwordInput.current?.focus()} />
      {mode!=='confirm'&&<><Text style={styles.kicker}>Password</Text>
      <TextInput ref={passwordInput} accessibilityLabel="Password" style={styles.input} value={password} onChangeText={setPassword}
        secureTextEntry autoCapitalize="none" autoComplete={mode==='up'?'new-password':'current-password'} editable={!busy}
        returnKeyType="go" onSubmitEditing={submit} />
      {mode==='up'&&<>
        <Text style={styles.dim}>Use at least 8 characters.</Text>
        <View style={styles.bar}><Text style={[styles.dim,{flex:1}]}>I agree to the Terms and Privacy Policy.</Text><Switch accessibilityLabel="Agree to Terms and Privacy Policy" value={agreed} onValueChange={setAgreed} disabled={busy}/></View>
        <View style={styles.bar}><Button secondary compact label="Terms" onPress={()=>void openPolicy('terms')}/><Button secondary compact label="Privacy Policy" onPress={()=>void openPolicy('privacy')}/></View>
      </>}
      </>}
      <ErrorText message={error} />
      {notice&&<Text accessibilityLiveRegion="polite" style={styles.dim}>{notice}</Text>}
      {mode!=='confirm'&&<View style={{ paddingTop: 12 }}><Button busy={busy&&action==='password'} label={mode==='up'?(busy&&action==='password'?'Creating account…':'Create account'):(busy&&action==='password'?'Signing in…':'Sign in')} disabled={busy || !email.trim() || !password || mode==='up'&&(!agreed||password.length<passwordMinLength)} onPress={submit} /></View>}
    </View>
    {mode==='confirm'&&<Button secondary busy={busy&&action==='resend'} label="Resend confirmation email" disabled={busy} onPress={()=>void alternate('resend')}/>}
    {mode==='in'&&<>
      {process.env.EXPO_PUBLIC_APP_STORE_RELEASE !== '1' && <Button busy={busy&&action==='google'} secondary label={action==='google'?'Opening Google…':'Continue with Google'} disabled={busy} onPress={()=>void alternate('google')}/>}
      <Button busy={busy&&action==='reset'} secondary compact label={action==='reset'?'Sending reset link…':'Forgot your password?'} disabled={busy} onPress={()=>void alternate('reset')}/>
      <Button secondary compact label="Resend confirmation email" disabled={busy} onPress={()=>void alternate('resend')}/>
    </>}
    <Button secondary label={mode==='in'?'New to Lynxr? Create account':'Already have an account? Sign in'} disabled={busy} onPress={()=>changeMode(mode==='in'?'up':'in')}/>
    {mode==='confirm'&&<Button secondary compact label="Use a different email" disabled={busy} onPress={()=>changeMode('up')}/>}
  </Screen>;
}
