import { useMutation } from "@tanstack/react-query";
import { Redirect, router } from "expo-router";
import { useState } from "react";
import { Pressable, Share, Switch, View } from "react-native";
import type { AppMe, AppProfile } from "@site/app-api/contract";
import { safeLink } from "@site/job-board/display";
import { ChevronRight } from "lucide-react-native";
import { queryClient, SITE, useMe, useSignedIn, write } from "~/api";
import { useTheme } from "~/theme";
import { Button, Card, Field, Muted, Notice, QueryView, SectionTitle, T } from "~/ui";
import { FormPage } from "~/ui/form-page";

type Saved = NonNullable<AppMe["profile"]>;
const EMPTY: AppProfile = { name: "", headline: "", bio: "", location: "", niches: "", availability: "", instagram: "", tiktok: "", youtube: "", portfolio: "" };
const LINKS = [["instagram", "Instagram", "https://instagram.com/you"], ["tiktok", "TikTok", "https://tiktok.com/@you"], ["youtube", "YouTube", "https://youtube.com/@you"], ["portfolio", "Portfolio", "https://your-site.com"]] as const;

/** The server's rules (creatorProfileSchema in lib/job-board/profiles.ts), checked here so each field shows its own problem. */
function problemsOf(profile: AppProfile) {
  const out: Partial<Record<keyof AppProfile | "links", string>> = {};
  if (!profile.name.trim()) out.name = "Enter your name";
  if (!profile.headline.trim()) out.headline = "Add a headline";
  if (profile.bio.trim().length < 20) out.bio = "Tell brands a little about your work (at least 20 characters)";
  for (const [key] of LINKS) if (profile[key].trim() && !safeLink(profile[key].trim())) out[key] = "Use a full link, starting with https://";
  if (!LINKS.some(([key]) => profile[key].trim())) out.links = "Add at least one social or portfolio link";
  return out;
}
function Toggle({ title, body, value, onChange, testID }: { title: string; body: string; value: boolean; onChange: (value: boolean) => void; testID: string }) {
  return <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}><View style={{ flex: 1 }}><T weight="medium">{title}</T><Muted size={12}>{body}</Muted></View><Switch testID={testID} accessibilityLabel={title} value={value} onValueChange={onChange} /></View>;
}

function Editor({ account }: { account: AppMe }) {
  const saved = account.profile, { c } = useTheme();
  const [profile, setProfile] = useState<AppProfile>(() => Object.fromEntries(Object.keys(EMPTY).map(key => [key, saved?.profile[key as keyof AppProfile] ?? (key === "name" ? account.user.name : "")])) as unknown as AppProfile);
  const [searchable, setSearchable] = useState(saved?.searchable ?? false), [invites, setInvites] = useState(!saved?.invitesOff), [consent, setConsent] = useState(Boolean(saved)), [attempted, setAttempted] = useState(false);
  const save = useMutation({
    // Rates aren't sent: the server keeps the saved ones.
    mutationFn: () => write<Saved>("/api/job-board/profile", { ...profile, searchable, invitesOff: !invites }, "PUT"),
    onSuccess: () => Promise.all(["me", "creators", "creator", "job"].map(key => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
  const problems = attempted ? problemsOf(profile) : {}, count = Object.keys(problems).length, shareId = save.data?.shareId ?? saved?.shareId, slug = (save.data ?? saved)?.searchable ? (save.data ?? saved)?.publicSlug : null;
  const field = (key: keyof AppProfile) => ({ testID: `profile-${key}`, value: profile[key], error: problems[key], onChangeText: (text: string) => { setProfile(current => ({ ...current, [key]: text })); if (save.isSuccess) save.reset(); } });
  const submit = () => { setAttempted(true); if (!Object.keys(problemsOf(profile)).length && consent) save.mutate(); };
  return <>
    {(saved || save.data) && <Card style={{ padding: 0 }}>{([["Photo, header and color", "/profile-look", "open-look"], ["Portfolio videos", "/portfolio", "open-portfolio"], ["Starting rates", "/rates", "open-rates"]] as const).map(([title, href, id], index) =>
      <Pressable key={href} testID={id} accessibilityRole="button" onPress={() => router.push(href)} style={{ flexDirection: "row", alignItems: "center", padding: 16, borderTopWidth: index ? 1 : 0, borderTopColor: c["field-line"] }}><T weight="medium" style={{ flex: 1 }}>{title}</T><ChevronRight size={18} color={c["warm-gray-500"]} /></Pressable>)}</Card>}
    <Card style={{ gap: 16 }}>
      <SectionTitle>About you</SectionTitle>
      <Field label="Name" maxLength={100} autoComplete="name" {...field("name")} />
      <Field label="Headline" maxLength={160} placeholder="Skincare UGC creator" {...field("headline")} />
      <Field label="About you" multiline maxLength={2000} hint={`${profile.bio.length} / 2,000`} {...field("bio")} />
      <Field label="Location" optional maxLength={160} {...field("location")} />
      <Field label="Niches" optional maxLength={300} placeholder="Skincare, fitness, tech" {...field("niches")} />
      <Field label="Availability note" optional maxLength={300} {...field("availability")} />
    </Card>
    <Card style={{ gap: 16 }}>
      <View><SectionTitle>Work links</SectionTitle>{problems.links ? <T size={12} color="error">{problems.links}</T> : <Muted size={12}>At least one.</Muted>}</View>
      {LINKS.map(([key, label, placeholder]) => <Field key={key} label={label} placeholder={placeholder} maxLength={2000} autoCapitalize="none" autoCorrect={false} keyboardType="url" {...field(key)} />)}
    </Card>
    <Card style={{ gap: 18 }}>
      <SectionTitle>Who can find you</SectionTitle>
      <Toggle testID="profile-searchable" title="List me in the creator directory" body="Brands can find you and invite you to apply, and search engines can show your profile. Your email stays private." value={searchable} onChange={setSearchable} />
      {searchable && <Toggle testID="profile-invites" title="Brands can invite me to apply" body="One email per listing, through us. At most 3 a week." value={invites} onChange={setInvites} />}
      {!saved && <Toggle testID="profile-consent" title="Create my profile" body="I agree to a profile anyone with its link can open, shared with the brands I apply to. My email stays off it." value={consent} onChange={setConsent} />}
    </Card>
    {attempted && !consent && <Notice>Agree to create your profile first.</Notice>}
    {count > 0 && <Notice testID="profile-problems">{count === 1 ? "1 thing to fix above." : `${count} things to fix above.`}</Notice>}
    {save.error && <Notice testID="profile-error">{save.error.message}</Notice>}
    {save.isSuccess && <Notice tone="success" testID="profile-saved">Profile saved. Future applications use it; ones you already sent keep their original details.</Notice>}
    <Button testID="profile-save" kind="primary" title={saved || save.data ? "Save profile" : "Create profile"} busy={save.isPending} onPress={submit} />
    {shareId && <Button title="Share your profile" onPress={() => void Share.share({ message: slug ? `${SITE}/ugc-creators/${slug}` : `${SITE}/creator-profile/${shareId}` })} />}
    {slug && <Button testID="view-public-profile" title="See your public profile" onPress={() => router.push(`/creators/${slug}`)} />}
  </>;
}

export default function Profile() {
  const signedIn = useSignedIn(), me = useMe();
  if (!signedIn) return <Redirect href="/dashboard" />;
  return <FormPage testID="profile-page">
    <QueryView query={me}>{account => <Editor account={account} />}</QueryView>
  </FormPage>;
}
