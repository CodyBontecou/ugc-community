import { useMutation, useQuery } from "@tanstack/react-query";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Alert, RefreshControl, ScrollView, View } from "react-native";
import { ChevronRight } from "lucide-react-native";
import type { AppPosting, AppPostings } from "@site/app-api/contract";
import { EXTEND_DAYS, extendedClosing, featurePhase, listingPhase } from "@site/job-board/listing-state";
import { queryClient, read, SITE, useSignedIn, write } from "~/api";
import { useTheme } from "~/theme";
import { Button, Card, Choices, Heading, Message, Muted, Notice, QueryView, SectionTitle, T } from "~/ui";
import { ListingPills } from "~/ui/listing";
import { Metrics } from "~/ui/metrics";

type Action = "close" | "extend" | "withdraw";
const DAYS = [["7", "7 days"], ["30", "30 days"], ["90", "90 days"]] as const;
const date = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** What closing or withdrawing does, and what happens to a paid feature (components/job-board/listing-actions.tsx). */
function warning(job: AppPosting, action: "close" | "withdraw") {
  const feature = featurePhase(job);
  if (action === "close") return `It leaves the feed now and creators can’t apply any more.${feature === "active" ? " Featuring stops too and isn’t refunded." : ""}`;
  return `It leaves the review queue and won’t be published. You can post it again later.${feature === "pending" ? " Your Featured payment is refunded in full." : feature === "active" ? " Featuring stops too and isn’t refunded." : ""}`;
}

export default function Listing() {
  const { id } = useLocalSearchParams<{ id: string }>(), { c } = useTheme(), signedIn = useSignedIn(), [days, setDays] = useState<string>("30");
  const query = useQuery({ queryKey: ["posting", id, days], enabled: signedIn, placeholderData: previous => previous, queryFn: () => read<AppPostings>(`postings/${encodeURIComponent(id)}?days=${days}`) });
  const act = useMutation({
    mutationFn: (action: Action) => write(`/api/job-board/listings/${encodeURIComponent(id)}`, { action }),
    onSuccess: () => Promise.all(["posting", "postings", "dashboard", "feed", "job"].map(key => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
  if (!signedIn) return <Redirect href="/dashboard" />;
  const confirm = (job: AppPosting, action: "close" | "withdraw") => Alert.alert(action === "close" ? "Close this listing early?" : "Withdraw this listing?", warning(job, action),
    [{ text: action === "close" ? "Keep it open" : "Keep it in review", style: "cancel" }, { text: action === "close" ? "Close it now" : "Withdraw it", style: "destructive", onPress: () => act.mutate(action) }]);
  return <ScrollView contentInsetAdjustmentBehavior="automatic" testID="listing-page" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isPlaceholderData} onRefresh={() => void query.refetch()} tintColor={c["warm-gray-600"]} />}>
    <QueryView query={query}>{report => {
      const job = report.jobs[0];
      if (!job) return <Message title="Listing not found" body="It may have been removed." />;
      const phase = listingPhase(job), live = phase === "live" || phase === "closing", ran = live || phase === "closed", extendTo = phase === "closing" ? extendedClosing(job) : null;
      // A listing closed early or withdrawn keeps its planned date, which is no longer true.
      const past = job.closingAt ? job.closingAt <= new Date().toISOString() : false;
      const closing = job.closingAt && (phase !== "closed" || past) ? ` · ${past ? "closed" : "closes"} ${date(job.closingAt)}` : "";
      const pending = (action: Action) => act.isPending && act.variables === action, onSite = (path: string) => void WebBrowser.openBrowserAsync(`${SITE}${path}`);
      return <>
        <Heading style={{ fontSize: 22, lineHeight: 27 }}>{job.title}</Heading>
        <Muted>{job.company}{closing}</Muted>
        <ListingPills job={job} />
        {phase === "rejected" && <Notice testID="rejection">{job.rejectionReason || "This listing wasn’t approved."}</Notice>}
        {phase === "changes" && <Notice tone="plain" testID="changes">We need a few changes before this can go live. Our questions are on your listing on ugc.community.</Notice>}
        {job.editStatus === "pending_review" && <Notice tone="plain">Your changes are waiting for review. The live listing stays as it is until then.</Notice>}
        {job.editStatus === "rejected" && <Notice>{job.editRejectionReason || "Your last changes weren’t approved. The live listing stays as it was."}</Notice>}
        {act.error && <Notice testID="action-error">{act.error.message}</Notice>}
        {ran && <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}><View style={{ flex: 1 }}><SectionTitle>Applicants</SectionTitle><Muted>{job.applicantsTotal ? `${job.applicantsTotal} so far${job.applicantsNew ? `, ${job.applicantsNew} new` : ""}` : "None yet"}</Muted></View>
          <Button testID="open-applicants" compact title="Open" icon={<ChevronRight size={14} color={c["warm-gray-900"]} />} onPress={() => router.push(`/listings/${id}/applicants`)} /></Card>}
        {ran && <><View style={{ marginHorizontal: -16 }}><Choices testID="days" label="Period" options={DAYS} value={days} onChange={setDays} /></View><Metrics data={report.current} days={report.days} /></>}
        {ran && report.sources.length > 0 && <Card style={{ gap: 8 }}><SectionTitle>Where views come from</SectionTitle>{report.sources.map(source => <View key={source.label} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}><T size={13} style={{ flex: 1 }}>{source.label}</T><T size={13} weight="bold">{source.sessions}</T></View>)}</Card>}
        <SectionTitle>Manage</SectionTitle>
        {live && <Button title="View in the feed" onPress={() => router.push(`/jobs/${id}`)} />}
        {extendTo && <Button testID="extend" title={`Extend ${EXTEND_DAYS} days, to ${date(extendTo)}`} busy={pending("extend")} disabled={act.isPending} onPress={() => act.mutate("extend")} />}
        {(live || phase === "review") && <Button testID="edit-on-site" title="Edit on ugc.community" onPress={() => onSite(`/post-job?edit=${encodeURIComponent(id)}`)} />}
        {["closed", "changes", "rejected"].includes(phase) && <Button testID="repost-on-site" title={phase === "closed" ? "Post it again on ugc.community" : "Update it on ugc.community"} onPress={() => onSite(`/post-job?from=${encodeURIComponent(id)}`)} />}
        {live && <Button testID="close-early" kind="danger" title="Close early" busy={pending("close")} disabled={act.isPending} onPress={() => confirm(job, "close")} />}
        {phase === "review" && <Button testID="withdraw" kind="danger" title="Withdraw" busy={pending("withdraw")} disabled={act.isPending} onPress={() => confirm(job, "withdraw")} />}
      </>;
    }}</QueryView>
  </ScrollView>;
}
