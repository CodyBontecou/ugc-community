import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { sendCode, signIn } from "~/api";
import { Button, Field, Heading, Muted, Notice, T } from "~/ui";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Email, then the 6-digit code we send there. New addresses get an account. */
export default function SignIn() {
  const insets = useSafeAreaInsets(), close = () => { if (router.canGoBack()) router.back(); else router.replace("/dashboard"); };
  const [email, setEmail] = useState(""), [code, setCode] = useState(""), [sentTo, setSentTo] = useState("");
  const request = useMutation({ mutationFn: (to: string) => sendCode(to), onSuccess: (_, to) => { setSentTo(to); setCode(""); verify.reset(); } });
  const verify = useMutation({ mutationFn: (otp: string) => signIn(sentTo, otp), onSuccess: () => close() });
  const address = email.trim().toLowerCase(), error = (sentTo ? verify.error : null) ?? request.error;
  return <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 20, paddingTop: Platform.OS === "ios" ? 20 : insets.top + 12, gap: 16 }}>
    <View style={{ alignItems: "flex-end" }}><Button testID="sign-in-close" compact title="Close" onPress={close} /></View>
    {!sentTo ? <>
      <Heading>Sign in or sign up</Heading>
      <Muted>We email you a 6-digit code. No password.</Muted>
      <Field testID="sign-in-email" label="Email" value={email} onChangeText={setEmail} autoFocus autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" textContentType="emailAddress" placeholder="you@example.com"
        returnKeyType="send" onSubmitEditing={() => { if (EMAIL.test(address)) request.mutate(address); }} />
      {error && <Notice testID="sign-in-error">{error.message}</Notice>}
      <Button testID="sign-in-send" kind="primary" title="Email me a code" disabled={!EMAIL.test(address)} busy={request.isPending} onPress={() => request.mutate(address)} />
    </> : <>
      <Heading>Check your email</Heading>
      <Muted>We sent a code to <T size={13} weight="bold">{sentTo}</T>. It works for 5 minutes.</Muted>
      <Field testID="sign-in-code" label="6-digit code" value={code} autoFocus keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={6}
        onChangeText={text => { const digits = text.replace(/\D/g, ""); setCode(digits); if (digits.length === 6 && !verify.isPending) verify.mutate(digits); }} style={{ fontSize: 24, letterSpacing: 8 }} />
      {error && <Notice testID="sign-in-error">{error.message}</Notice>}
      <Button testID="sign-in-verify" kind="primary" title="Sign in" disabled={code.length !== 6} busy={verify.isPending} onPress={() => verify.mutate(code)} />
      <Button title="Send a new code" busy={request.isPending} onPress={() => request.mutate(sentTo)} />
      <Button title="Use another email" onPress={() => { setSentTo(""); request.reset(); verify.reset(); }} />
    </>}
  </ScrollView>;
}
