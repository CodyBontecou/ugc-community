import { useMutation, useQuery } from "@tanstack/react-query";
import { Redirect, router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, ScrollView, Switch, View, type ScrollViewInstance } from "react-native";
import type { AppPostJob } from "@site/app-api/contract";
import { cadenceMismatch } from "@site/job-board/cadence";
import { PAY_LABELS } from "@site/job-board/display";
import { EXAMPLE_VIDEO_LIMITS } from "@site/job-board/example-videos-shared";
import { basePayTip, statesPay, titlePay, withPay } from "@site/job-board/listing-tips";
import { NAMES, PAY_HINTS, problemsIn, STEP_OF, STEPS, structuredBody, VIDEO_SLOTS, type FieldProblem } from "@site/job-board/post-form";
import { COMMON_COUNTRIES, CURRENCIES, PAY_UNITS, PAY_UNIT_LABELS, PLATFORMS, PLATFORM_LABELS, POSTED_FROM, POSTED_FROM_LABELS, SUBMIT_PAY_TYPES, USAGE_DURATIONS, USAGE_DURATION_LABELS, VIDEO_PERIODS, VIDEO_PERIOD_LABELS } from "@site/job-board/structured-terms";
import { MAX_NICHES, NICHES, TAG_INFO } from "@site/job-board/tags";
import { ApiError, queryClient, read, useMe, useSignedIn, write } from "~/api";
import { BrandTile, Button, Card, Field, Heading, Muted, Notice, QueryView, SectionTitle, T } from "~/ui";
import { ConfirmEmails } from "~/ui/confirm-emails";
import { Cards, Chips, DateField, Group, pickImage } from "~/ui/form";

type Values = Record<string, string[]>;
const SAVE_DELAY = 3000;
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
/** What a blank form starts with, as on the website. */
const defaults = (email: string): Values => ({
  compensationType: ["cash"], payUnit: ["per_video"], currency: ["USD"], videosPer: ["campaign"], revisions: ["1"], minAge: ["18"], languages: ["English"],
  applyMethod: ["quick"], applicationEmail: [email], closingDate: [inDays(30)],
});
function starting(fields: [string, string][], email: string): Values {
  const saved: Values = {};
  for (const [name, value] of fields) saved[name] = [...(saved[name] ?? []), value];
  // Drafts from before the choice existed: a link and no email means the brand's own page.
  if (!saved.applyMethod && !saved.applicationEmail?.[0] && saved.applicationUrl?.[0]) saved.applyMethod = ["link"];
  for (const name of ["applicationEmail", "closingDate"]) if (!saved[name]?.[0]) delete saved[name];
  return { ...defaults(email), ...saved };
}
/** The fields as the form sends them: only the chosen way to apply counts. */
function fieldsOf(values: Values) {
  const off = values.applyMethod?.[0] === "link" ? "applicationEmail" : "applicationUrl", all = (name: string) => name === off ? [] : values[name] ?? [];
  return { get: (name: string) => all(name)[0] ?? null, getAll: all };
}
const pairs = (values: Values) => Object.entries(values).flatMap(([name, list]) => list.map(value => [name, value] as [string, string])).filter(([, value]) => value !== "");

const TITLES: Record<AppPostJob["mode"], string> = { new: "Post a job", relist: "Post it again", changes: "Update your listing", edit: "Edit your listing" };
const USAGE = [["usageOrganic", "Organic posts on our channels"], ["usagePaid", "Paid ads"], ["usageWhitelisting", "Whitelisting / Spark Ads"], ["usageRaw", "Raw footage included"]] as const;
const APPLY = [["quick", "Quick apply on ugc.community", "Recommended. Creators apply with their profile and a short note. Each application comes to your inbox."], ["link", "Your own application page", "For brands that take applications in their own form or hiring tool."]] as const;
const DATES = [["14", "2 weeks"], ["30", "30 days"], ["60", "60 days"]] as const;

function Form({ start, email }: { start: AppPostJob; email: string }) {
  const [values, setValues] = useState(() => starting(start.fields, email)), [step, setStep] = useState(0), [problems, setProblems] = useState<FieldProblem[]>([]);
  const [videoRows, setVideoRows] = useState(() => Math.max(1, ...VIDEO_SLOTS.filter(slot => values[`exampleVideo${slot}`]?.[0])));
  const scroll = useRef<ScrollViewInstance>(null), latest = useRef(values), saved = useRef(JSON.stringify(pairs(values))), timer = useRef<ReturnType<typeof setTimeout> | null>(null), done = useRef(false);
  const signedIn = useSignedIn(), keepsDraft = start.mode === "new";
  const one = (name: string) => values[name]?.[0] ?? "", many = (name: string) => values[name] ?? [];

  // A new job's draft is saved on the account, so it opens on the website and on other devices too.
  const save = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const fields = pairs(latest.current), body = JSON.stringify(fields);
    if (!keepsDraft || done.current || body === saved.current) return;
    saved.current = body;
    void write("/api/job-board/post-drafts", { fields }).catch(() => { saved.current = ""; });
  }, [keepsDraft]);
  useEffect(() => { const watch = AppState.addEventListener("change", state => { if (state !== "active") save(); }); return () => { watch.remove(); save(); }; }, [save]);
  const set = (changes: Values) => {
    const next = { ...latest.current, ...changes };
    latest.current = next; setValues(next);
    // A fixed field loses its error at once; new ones wait for Continue.
    setProblems(current => current.length ? current.filter(problem => problemsIn(step, fieldsOf(next)).some(still => still.name === problem.name)) : current);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_DELAY);
  };
  const go = (to: number) => { setStep(to); scroll.current?.scrollTo({ y: 0, animated: false }); };
  const check = (at: number) => { const found = problemsIn(at, fieldsOf(latest.current)); setProblems(found); if (found.length) { setStep(at); scroll.current?.scrollTo({ y: 0, animated: true }); } return !found.length; };

  const submit = useMutation({
    mutationFn: () => write<{ id: string; live?: boolean }>("/api/job-board/submissions", { ...structuredBody(fieldsOf(latest.current)), ...(start.mode === "edit" ? { editJobId: start.jobId } : start.mode === "changes" ? { resubmitJobId: start.jobId } : {}) }),
    onMutate: () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } },
    onSuccess: () => { done.current = true; for (const key of ["postings", "posting", "dashboard", "post-job", "listing-emails"]) void queryClient.invalidateQueries({ queryKey: [key], refetchType: key === "post-job" ? "none" : "active" }); scroll.current?.scrollTo({ y: 0, animated: false }); },
    onError: error => { const field = error instanceof ApiError ? error.body.field : undefined; if (field) go(STEP_OF(field)); },
  });
  const logo = useMutation({ mutationFn: async () => { const file = await pickImage({ aspect: [1, 1] }); return file ? write<{ file: string }>("/api/job-board/company-logo", file) : null; }, onSuccess: result => { if (result) set({ companyLogo: [result.file] }); } });

  const error = (name: string) => problems.find(problem => problem.name === name)?.message ?? start.questions.find(question => question.field === name)?.message;
  const text = (name: string, maxLength = 1000) => ({ testID: `post-${name}`, value: one(name), maxLength, error: error(name), onChangeText: (value: string) => set({ [name]: [value] }) });
  const number = (name: string) => ({ ...text(name, 12), keyboardType: "decimal-pad" as const });
  const url = (name: string) => ({ ...text(name, 2000), keyboardType: "url" as const, autoCapitalize: "none" as const, autoCorrect: false });
  const mail = (name: string) => ({ ...text(name, 254), keyboardType: "email-address" as const, autoCapitalize: "none" as const, autoCorrect: false, autoComplete: "email" as const });
  const pick = (name: string) => ({ testID: `post-${name}`, value: many(name), onChange: (value: string[]) => set({ [name]: value }) });

  const type = one("compensationType"), guaranteed = type === "cash" || type === "mixed", tip = basePayTip(type);
  const suggested = guaranteed && !statesPay(one("title")) && one("title").trim() ? titlePay(one("payAmount"), one("payUnit"), one("currency")) : null, title = suggested ? withPay(one("title"), suggested) : null;
  const cadence = useMemo(() => cadenceMismatch(values.description?.[0] ?? "", Number(values.videos?.[0]), (values.videosPer?.[0] ?? "campaign") as (typeof VIDEO_PERIODS)[number]), [values.description, values.videos, values.videosPer]);
  const general = start.questions.filter(question => !(question.field in NAMES));

  if (submit.isSuccess) {
    const id = submit.data.id, edited = start.mode === "edit", live = edited && submit.data.live !== false;
    return <ScrollView contentInsetAdjustmentBehavior="automatic" testID="post-done" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, gap: 14 }}>
      <Heading>{live ? "Your changes are in review" : edited ? "Your changes are saved" : "Your job is in review"}</Heading>
      <Muted>{live ? "Your listing stays live as it was until we approve them. We’ll email you either way." : edited ? "Your job is still waiting for review, and we’ll review this version." : "We review every listing before it goes live, and email you when it’s up."}</Muted>
      <ConfirmEmails />
      <Button testID="post-view-listing" kind="primary" title="See the listing" onPress={() => router.replace(`/listings/${id}`)} />
      <Button title="Done" onPress={() => router.back()} />
    </ScrollView>;
  }

  return <ScrollView ref={scroll} contentInsetAdjustmentBehavior="automatic" testID="post-form" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }}>
    <View style={{ gap: 4 }}><Muted size={12} testID="post-step">Step {step + 1} of {STEPS.length}</Muted><Heading>{STEPS[step]}</Heading>
      {step === 0 && <Muted>{start.mode === "edit" ? (start.pending ? "This job is waiting for review. We’ll review the version you save, and it keeps its place." : "Your listing stays live as it is until we approve your changes.") : start.mode === "changes" ? "Answer the questions below and save. The listing goes back to review." : start.mode === "relist" ? "Filled in from your old listing. It goes through review as a new one." : "Free to post. Every listing is reviewed before it reaches the feed."}</Muted>}</View>
    {start.questions.length > 0 && <Notice tone="plain" testID="post-questions">{["What we need from you:", ...(general.length ? general : start.questions).map(question => `• ${question.message}`), general.length && general.length < start.questions.length ? "The other questions are next to their fields." : "", start.questionsExpireAt ? `Save by ${new Date(start.questionsExpireAt).toLocaleDateString("en-US", { month: "long", day: "numeric" })}.` : ""].filter(Boolean).join("\n")}</Notice>}
    {problems.length > 0 && <Notice testID="post-problems">{[problems.length === 1 ? "1 thing to fix:" : `${problems.length} things to fix:`, ...problems.map(problem => `• ${problem.message}`)].join("\n")}</Notice>}
    {submit.error && <Notice testID="post-error">{submit.error.message}</Notice>}
    {submit.error && !signedIn && <Button title="Sign in again" onPress={() => router.push("/sign-in")} />}

    {step === 0 && <>
      <Card style={{ gap: 16 }}>
        <Field label="Work email" hint="Only our review team sees this." {...mail("contactEmail")} />
        <Field label="Brand or agency" placeholder="Acme Skincare" {...text("company", 160)} />
        <Field label="Brand website" placeholder="https://acmeskincare.com" {...url("companyWebsite")} />
        <Group label="Logo" optional error={logo.error?.message}><View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}><BrandTile company={one("company") || "Brand"} logo={one("companyLogo")} size={48} />
          <Button testID="post-logo" compact title={one("companyLogo") ? "Change" : "Add a logo"} busy={logo.isPending} onPress={() => logo.mutate()} />{one("companyLogo") ? <Button compact title="Remove" onPress={() => set({ companyLogo: [""] })} /> : null}</View></Group>
      </Card>
      <Card style={{ gap: 16 }}>
        <Field label="Job title" placeholder="3 TikToks for our new serum, $150/video" hint="Lead with what gets made, then the pay." {...text("title", 200)} />
        <Field label="What’s the job?" multiline placeholder="The product, the vibe you’re after, and what a great video looks like." hint={`${one("description").length.toLocaleString("en-US")} / 12,000`} {...text("description", 12_000)} />
        <Group label="Your niche" optional={`up to ${MAX_NICHES}`} error={error("niches")}><Chips multiple options={NICHES.map(niche => [niche, TAG_INFO[niche].label] as const)} {...pick("niches")} /></Group>
      </Card>
      <Card style={{ gap: 14 }}>
        <View><SectionTitle>Example videos</SectionTitle><Muted size={12}>Optional. Links from TikTok, Instagram, YouTube or Vimeo that show the style you want.</Muted></View>
        {VIDEO_SLOTS.slice(0, videoRows).map(slot => <View key={slot} style={{ gap: 10 }}><Field label={`Video ${slot} link`} placeholder="https://www.tiktok.com/@brand/video/…" {...url(`exampleVideo${slot}`)} /><Field label="What to notice" optional {...text(`exampleVideoNote${slot}`, EXAMPLE_VIDEO_LIMITS.maxNote)} /></View>)}
        {videoRows < EXAMPLE_VIDEO_LIMITS.max && <Button compact title="Add another video" onPress={() => setVideoRows(rows => rows + 1)} />}
      </Card>
    </>}

    {step === 1 && <>
      <Card style={{ gap: 16 }}>
        <SectionTitle>Pay</SectionTitle>
        <Cards options={SUBMIT_PAY_TYPES.map(value => [value, PAY_LABELS[value], PAY_HINTS[value]] as const)} testID="post-compensationType" value={type} onChange={value => set({ compensationType: [value] })} />
        {tip && <Notice tone="plain">{tip}</Notice>}
        {guaranteed && <Field label={type === "mixed" ? "Guaranteed base" : "Guaranteed amount"} placeholder="150" {...number("payAmount")} />}
        {type === "performance_only" && <Field label="Up to" optional placeholder="500" {...number("payUpTo")} />}
        {type === "affiliate" && <Field label="Commission rate (%)" placeholder="20" {...number("commissionPercent")} />}
        {(guaranteed || type === "performance_only") && <><Group label="Paid"><Chips options={PAY_UNITS.map(unit => [unit, PAY_UNIT_LABELS[unit]] as const)} {...pick("payUnit")} /></Group><Group label="Currency"><Chips options={CURRENCIES.map(code => [code, code] as const)} {...pick("currency")} /></Group></>}
        {title && <View style={{ gap: 8 }}><Notice tone="plain">{`Creators scan titles for the pay. Try: ${title}`}</Notice><Button compact title="Use this title" onPress={() => set({ title: [title] })} /></View>}
        {["mixed", "performance_only", "affiliate"].includes(type) && <Field label={type === "mixed" ? "How the bonus is earned" : type === "affiliate" ? "More about the commission" : "How the pay is earned"} optional={type === "affiliate"} multiline placeholder="$10 per 10,000 views, up to $500 per video." {...text("payVariable")} />}
        <Field label={type === "gifted_or_unpaid" ? "What product do creators receive?" : "Payment details"} optional={type !== "gifted_or_unpaid"} multiline placeholder={type === "gifted_or_unpaid" ? "Our full skincare set (retail $120)." : "When and how you pay."} {...text("payNotes")} />
      </Card>
      <Card style={{ gap: 16 }}>
        <SectionTitle>Deliverables</SectionTitle>
        <Field label="Videos" placeholder="3" {...number("videos")} />
        <Group label="How often"><Chips options={VIDEO_PERIODS.map(period => [period, VIDEO_PERIOD_LABELS[period]] as const)} {...pick("videosPer")} /></Group>
        {cadence && <Notice tone="plain">{cadence}</Notice>}
        <View style={{ flexDirection: "row", gap: 12 }}><View style={{ flex: 1 }}><Field label="Shortest (sec)" placeholder="15" {...number("minSeconds")} /></View><View style={{ flex: 1 }}><Field label="Longest (sec)" placeholder="45" {...number("maxSeconds")} /></View></View>
        <Group label="Platforms" error={error("platforms")}><Chips multiple options={PLATFORMS.map(platform => [platform, PLATFORM_LABELS[platform]] as const)} {...pick("platforms")} /></Group>
        <Group label="Who posts the videos?" error={error("postedFrom")}><Cards options={POSTED_FROM.map(value => [value, POSTED_FROM_LABELS[value]] as const)} testID="post-postedFrom" value={one("postedFrom")} onChange={value => set({ postedFrom: [value] })} /></Group>
        <View style={{ flexDirection: "row", gap: 12 }}><View style={{ flex: 1 }}><Field label="Revisions" {...number("revisions")} /></View><View style={{ flex: 1 }}><Field label="Days to deliver" optional placeholder="14" {...number("deliveryDays")} /></View></View>
        <Field label="Anything else about the videos" optional multiline {...text("deliverablesNotes")} />
      </Card>
      <Card style={{ gap: 16 }}>
        <SectionTitle>Who can apply</SectionTitle>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}><T weight="medium" style={{ flex: 1 }}>Open worldwide</T><Switch testID="post-worldwide" accessibilityLabel="Open worldwide" value={one("worldwide") === "on"} onValueChange={on => set({ worldwide: on ? ["on"] : [] })} /></View>
        {one("worldwide") !== "on" && <><Group label="Countries" error={error("countries")}><Chips multiple options={COMMON_COUNTRIES.map(code => [code, code] as const)} {...pick("countries")} /></Group><Field label="Other countries" optional autoCapitalize="characters" placeholder="SE, PL, ZA" hint="Two-letter codes, separated by commas." {...text("otherCountries", 300)} /></>}
        <Field label="Minimum age" {...number("minAge")} />
        <Field label="Languages" hint="Separated by commas." {...text("languages", 300)} />
        <Field label="Other requirements" optional multiline {...text("eligibilityNotes")} />
      </Card>
      <Card style={{ gap: 16 }}>
        <SectionTitle>How you’ll use the content</SectionTitle>
        <Chips multiple testID="post-usage" options={USAGE} value={USAGE.map(([name]) => name).filter(name => one(name) === "on")} onChange={on => set(Object.fromEntries(USAGE.map(([name]) => [name, on.includes(name) ? ["on"] : []])))} />
        <Group label="For how long" error={error("usageDuration")}><Chips options={USAGE_DURATIONS.map(value => [value, USAGE_DURATION_LABELS[value]] as const)} {...pick("usageDuration")} /></Group>
        <Field label="Exclusivity (days)" optional placeholder="None" {...number("exclusivityDays")} />
        <Field label="Anything else about usage" optional multiline {...text("usageNotes")} />
      </Card>
    </>}

    {step === 2 && <>
      <Card style={{ gap: 16 }}>
        <Cards options={APPLY} testID="post-applyMethod" value={one("applyMethod")} onChange={value => set({ applyMethod: [value] })} />
        {one("applyMethod") === "link" ? <Field label="Application page" placeholder="https://acmeskincare.com/apply" {...url("applicationUrl")} /> : <Field label="Send applications to" hint="Each application is emailed here. Creators don’t see it." {...mail("applicationEmail")} />}
      </Card>
      <Card style={{ gap: 12 }}>
        <Group label="Closing date" error={error("closingDate")} hint="Ends at the end of that day, UTC."><DateField testID="post-closingDate" value={one("closingDate")} onChange={value => set({ closingDate: [value] })} /></Group>
        <Chips testID="post-closes" options={DATES} value={DATES.map(([days]) => days).filter(days => inDays(Number(days)) === one("closingDate"))} onChange={([days]) => set({ closingDate: [inDays(Number(days))] })} />
      </Card>
      <Muted>We review every listing before it goes live. Your contact email stays private.</Muted>
    </>}

    {step < STEPS.length - 1 ? <Button testID="post-next" kind="primary" title={`Continue to ${STEPS[step + 1]}`} onPress={() => { if (check(step)) go(step + 1); }} />
      : <Button testID="post-submit" kind="primary" title={start.mode === "edit" ? (start.pending ? "Save changes" : "Send changes for review") : "Submit for review"} busy={submit.isPending} onPress={() => { if (STEPS.every((_, at) => check(at))) submit.mutate(); }} />}
    {step > 0 && <Button testID="post-back" title="Back" disabled={submit.isPending} onPress={() => { setProblems([]); go(step - 1); }} />}
    {keepsDraft && <Muted size={12} style={{ textAlign: "center" }}>Your draft is saved to your account as you go.</Muted>}
  </ScrollView>;
}

export default function PostJob() {
  const { from, edit } = useLocalSearchParams<{ from?: string; edit?: string }>(), signedIn = useSignedIn(), me = useMe();
  const query = useQuery({ queryKey: ["post-job", from ?? "", edit ?? ""], enabled: signedIn, gcTime: 0, staleTime: Infinity, refetchOnMount: "always", queryFn: () => read<AppPostJob>(`post-job?${new URLSearchParams(edit ? { edit } : from ? { from } : {})}`) });
  // Once the form is open it stays, even if the session ends meanwhile: nothing typed is lost to signing in again.
  const [open, setOpen] = useState<{ start: AppPostJob; email: string } | null>(null);
  if (!open && query.data && !query.isFetching && me.data) setOpen({ start: query.data, email: me.data.user.email });
  if (!open && !signedIn) return <Redirect href="/sign-in" />;
  return <><Stack.Screen options={{ title: open ? TITLES[open.start.mode] : "Post a job" }} />{open ? <Form {...open} /> : <QueryView query={{ data: undefined, error: query.error ?? me.error, refetch: () => { void query.refetch(); void me.refetch(); } }}>{() => null}</QueryView>}</>;
}
