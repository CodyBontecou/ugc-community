import { useMutation } from "@tanstack/react-query";
import { Redirect } from "expo-router";
import { useState } from "react";
import type { AppMe } from "@site/app-api/contract";
import { parseRateInput, RATE_FIELDS, type Rates, type RateVisibility } from "@site/job-board/rates-shared";
import { queryClient, useMe, useSignedIn, write } from "~/api";
import { Button, Card, Field, Muted, Notice, QueryView, SectionTitle } from "~/ui";
import { FormPage } from "~/ui/form-page";
import { Cards } from "~/ui/form";

const WHO = [["public", "Everyone", "On your profile and in the creator directory."], ["applications", "Only brands you apply to", "Sent with each application."], ["hidden", "Nobody", "Saved for you, shown nowhere."]] as const;

function Editor({ account }: { account: AppMe }) {
  const profile = account.profile?.profile;
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(RATE_FIELDS.map(field => [field.key, profile?.rates?.[field.key]?.toString() ?? ""])));
  const [visibility, setVisibility] = useState<RateVisibility>(profile?.ratesVisibility ?? "applications");
  const parsed = Object.fromEntries(RATE_FIELDS.map(field => [field.key, parseRateInput(text[field.key])])), invalid = Object.values(parsed).includes("invalid");
  const save = useMutation({ mutationFn: () => write("/api/job-board/rates", { rates: parsed as Rates, visibility }, "PUT"), onSuccess: () => Promise.all(["me", "creators", "creator"].map(key => queryClient.invalidateQueries({ queryKey: [key] }))) });
  return <>
    <Card style={{ gap: 16 }}><Muted>Whole US dollars. Leave any blank.</Muted>{RATE_FIELDS.map(field => <Field key={field.key} testID={`rate-${field.key}`} label={field.label} hint={field.addOn ? "Added on top of your video rate." : undefined} keyboardType="number-pad" placeholder="$" maxLength={10}
      value={text[field.key]} error={parsed[field.key] === "invalid" ? "Use whole dollars, like 150" : undefined} onChangeText={value => { setText(current => ({ ...current, [field.key]: value })); save.reset(); }} />)}</Card>
    <Card style={{ gap: 12 }}><SectionTitle>Who sees your rates</SectionTitle><Cards testID="rates-visibility" options={WHO} value={visibility} onChange={value => { setVisibility(value); save.reset(); }} /></Card>
    {save.error && <Notice>{save.error.message}</Notice>}
    {save.isSuccess && <Notice tone="success" testID="rates-saved">Rates saved.</Notice>}
    <Button testID="rates-save" kind="primary" title="Save rates" busy={save.isPending} disabled={invalid} onPress={() => save.mutate()} />
  </>;
}
export default function RatesPage() {
  const signedIn = useSignedIn(), me = useMe();
  if (!signedIn) return <Redirect href="/dashboard" />;
  return <FormPage testID="rates-page"><QueryView query={me}>{account => <Editor account={account} />}</QueryView></FormPage>;
}
