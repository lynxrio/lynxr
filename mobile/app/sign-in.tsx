import { Text, Field as TextInput } from '../src/ui';
import { useRef, useState, type ComponentRef } from 'react';
import { Keyboard, View, TextInput as NativeInput } from 'react-native';
import { client, storage } from '../src/native-client';
import { Button, color, ErrorText, Screen, styles, Wordmark } from '../src/ui';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const passwordInput = useRef<ComponentRef<typeof NativeInput>>(null);

  async function submit() {
    if (!client || lock.current || !email.trim() || !password) return;
    lock.current = true;
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    storage.clearIssue();
    try {
      const result = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) {
        setError(result.error.code === 'invalid_credentials'
          ? 'Check your email and password and try again.'
          : result.error.code === 'email_not_confirmed'
            ? 'Confirm your email on lynxr.io before signing in.'
            : 'Couldn’t sign in right now. Check your connection and try again.');
      } else setPassword('');
    } catch {
      setError(storage.hasIssue() ? 'Couldn’t save a secure session. Unlock your device and try again.' : 'Couldn’t sign in right now. Try again.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <Screen>
    <Wordmark />
    <View style={{ paddingTop: 38, paddingBottom: 8, gap: 10 }}>
      <Text accessibilityRole="header" style={styles.h1}>Sign in</Text>
      <Text style={styles.dim}>Your brands, scripts and creator workspace.</Text>
    </View>
    <View style={[styles.card, { padding: 0, borderWidth: 0, backgroundColor: 'transparent', gap: 12 }]}>
      <Text style={styles.kicker}>Email</Text>
      <TextInput accessibilityLabel="Email" style={styles.input} value={email} onChangeText={setEmail}
        placeholder="you@example.com" placeholderTextColor={color.dim} autoCapitalize="none"
        autoCorrect={false} keyboardType="email-address" autoComplete="email" editable={!busy}
        returnKeyType="next" onSubmitEditing={() => passwordInput.current?.focus()} />
      <Text style={styles.kicker}>Password</Text>
      <TextInput ref={passwordInput} accessibilityLabel="Password" style={styles.input} value={password} onChangeText={setPassword}
        secureTextEntry autoCapitalize="none" autoComplete="current-password" editable={!busy}
        returnKeyType="go" onSubmitEditing={submit} />
      <ErrorText message={error} />
      <View style={{ paddingTop: 12 }}><Button label={busy ? 'Signing in…' : 'Sign in'} disabled={busy || !email.trim() || !password} onPress={submit} /></View>
    </View>
    <Text style={[styles.dim, { textAlign: 'center', fontSize: 12 }]}>Sign in with your Lynxr account.</Text>
  </Screen>;
}
