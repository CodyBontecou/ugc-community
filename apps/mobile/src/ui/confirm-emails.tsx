import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { queryClient, write } from "../api";
import { Button, Card, Field, Muted, Notice, SectionTitle, T } from ".";

const call = <R,>(body: object) => write<R>("/api/job-board/listing-emails", body);

function Address({ email }: { email: string }) {
  const [code, setCode] = useState("");
  const send = useMutation({ mutationFn: () => call({ action: "send", email }) });
  const confirm = useMutation({ mutationFn: () => call({ action: "confirm", email, code }), onSuccess: () => queryClient.invalidateQueries() });
  const error = confirm.error ?? send.error;
  return <View style={{ gap: 10 }}>
    <T weight="bold">{email}</T>
    <Field testID="confirm-code" label="Code from the email" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={10} textContentType="oneTimeCode" />
    {error ? <Notice>{error.message}</Notice> : send.isSuccess ? <Notice tone="success">Sent. Check your inbox.</Notice> : null}
    <View style={{ flexDirection: "row", gap: 8 }}><Button testID="confirm-email" style={{ flex: 1 }} title="Confirm" disabled={!code.trim()} busy={confirm.isPending} onPress={() => confirm.mutate()} /><Button style={{ flex: 1 }} title="Send again" busy={send.isPending} onPress={() => send.mutate()} /></View>
  </View>;
}

/** Addresses on the account's listings that nobody confirmed yet. A listing goes live only once they are. */
export function ConfirmEmails() {
  const query = useQuery({ queryKey: ["listing-emails"], queryFn: () => call<{ emails: (string | { email: string })[] }>({ action: "pending" }) });
  const emails = query.data?.emails.map(entry => typeof entry === "string" ? entry : entry.email) ?? [];
  if (!emails.length) return null;
  return <Card testID="confirm-emails" style={{ gap: 14 }}><View><SectionTitle>{emails.length === 1 ? "Confirm this address" : "Confirm these addresses"}</SectionTitle><Muted>We sent a code to make sure applications and our replies reach you. Your listing goes live after this.</Muted></View>
    {emails.map(email => <Address key={email} email={email} />)}</Card>;
}
