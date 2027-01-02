import { useMutation, useQuery } from "@tanstack/react-query";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, Switch, View } from "react-native";
import type { AppApplyState } from "@site/app-api/contract";
import { ApiError, queryClient, useMe, useSignedIn, write } from "~/api";
import { Button, Card, Field, Heading, Label, Message, Muted, Notice, QueryView, T } from "~/ui";
import { jobQuery } from ".";

const MAX = 3000, MIN = 20;
/** What stands in the way of applying, worded like the site's apply panel. Null when the form shows. */
function blocked(state: AppApplyState | null, company: string): { title: string; body: string } | null {
  switch (state?.kind) {
    case "form": case "retry": return null;
    case "no-profile": return { title: "Create your profile first", body: `Your profile is what ${company} sees. It takes a couple of minutes, and then you can apply to any job.` };
    case "sent": return { title: "You already applied", body: `${company} has your application and replies by email.` };
    case "unverified": return { title: "Verify your email before applying", body: "Brands reply by email. Sign out and back in with a code to verify this address." };
    case "limit": return { title: "That’s today’s limit", body: "You can send 10 applications a day, which keeps them thoughtful. Try again tomorrow." };
    case "sending": return { title: "Your application is being sent", body: "Check again in a moment. We won’t send it twice." };
    case "uncertain": return { title: "We’re not sure it was sent", body: "Contact support before trying again, so the brand doesn’t get it twice." };
    case "external": return { title: "This brand takes applications on its site", body: "Go back to the job to open it." };
    default: return { title: "This job is no longer open", body: "It isn’t taking applications anymore." };
  }
}

export default function Apply() {
  const { id } = useLocalSearchParams<{ id: string }>(), signedIn = useSignedIn(), job = useQuery(jobQuery(id, signedIn)), me = useMe();
  const [message, setMessage] = useState(""), [review, setReview] = useState(false), [consent, setConsent] = useState(false);
  const send = useMutation({
    mutationFn: (text: string) => write(`/api/job-board/applications/${encodeURIComponent(id)}`, { message: text, consent: true }),
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: ["job", id] }), queryClient.invalidateQueries({ queryKey: ["dashboard"] })]),
  });
  if (!signedIn) return <Redirect href="/sign-in" />;
  return <ScrollView contentInsetAdjustmentBehavior="automatic" testID="apply-page" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
    <QueryView query={job}>{data => <QueryView query={me}>{account => {
      if (send.isSuccess) return <Message testID="apply-sent" title="Application sent" body={`${data.job.company} got your profile and message. They reply to ${account.user.email}.`} action="Done" onAction={() => router.back()} />;
      // Lost connection or a server failure while sending: it may have gone out, so don't invite a second send.
      const failure = send.error as ApiError | null, unsure = failure && !failure.body.retryable && (failure.status === 0 || failure.status >= 500);
      if (unsure) return <Message testID="apply-uncertain" title="We’re not sure it was sent" body="Check your dashboard in a moment before trying again, so the brand doesn’t get it twice." action="Back to the job" onAction={() => router.back()} />;
      const stop = blocked(data.apply?.state ?? null, data.job.company), needsProfile = data.apply?.state?.kind === "no-profile";
      if (stop) return <Message testID="apply-blocked" {...stop} action={needsProfile ? "Create your profile" : "Back"} onAction={() => needsProfile ? router.replace("/profile") : router.back()} />;
      const saved = data.apply?.savedMessage ?? null, text = (saved ?? message).trim(), profile = account.profile?.profile;
      return <>
        <Heading>{review ? "Review your application" : "Apply with your profile"}</Heading>
        <Muted>To {data.job.company} for <T size={13} weight="bold">{data.job.title}</T>.{review ? " This is exactly what they’ll receive." : ""}</Muted>
        {review || saved !== null ? <Card style={{ gap: 4 }}><Label>Your message</Label><T>{text}</T>{saved !== null && <Muted size={12}>Saved earlier, so it can’t be changed.</Muted>}</Card>
          : <Field testID="apply-message" label="Why are you a good fit? Include anything the brief asks for." multiline maxLength={MAX} value={message} onChangeText={setMessage} hint={`${message.length} / ${MAX}${text.length < MIN ? `, at least ${MIN}` : ""}`} />}
        {profile && <Card style={{ gap: 10 }}><Label>Your profile, attached</Label>{([["Name", profile.name], ["Headline", profile.headline], ["Niches", profile.niches], ["Links", [profile.instagram, profile.tiktok, profile.youtube, profile.portfolio].filter(Boolean).join("\n")], ["Reply-to", account.user.email]] as const)
          .filter(([, value]) => value).map(([term, value]) => <View key={term}><Muted size={12}>{term}</Muted><T>{value}</T></View>)}</Card>}
        {failure && <Notice testID="apply-error">{failure.message}</Notice>}
        {review ? <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}><Switch testID="apply-consent" accessibilityLabel={`Share my profile and email with ${data.job.company}`} value={consent} onValueChange={setConsent} /><T size={13} style={{ flex: 1 }}>Share my profile and email with {data.job.company} so they can reply.</T></View>
          <Button testID="apply-send" kind="primary" title="Send application" disabled={!consent} busy={send.isPending} onPress={() => send.mutate(text)} />
          <Button title="Back to edit" disabled={send.isPending} onPress={() => setReview(false)} />
        </> : <Button testID="apply-review" kind="primary" title="Review application" disabled={text.length < MIN} onPress={() => setReview(true)} />}
      </>;
    }}</QueryView>}</QueryView>
  </ScrollView>;
}
