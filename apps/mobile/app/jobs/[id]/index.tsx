import { useMutation, useQuery } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Bookmark, ExternalLink, Share2 } from "lucide-react-native";
import { RefreshControl, ScrollView, Share, View } from "react-native";
import type { AppJobPage } from "@site/app-api/contract";
import { applicantCountries } from "@site/job-board/countries";
import { applyOptions, PAY_LABELS, safeLink } from "@site/job-board/display";
import { compensationSummary } from "@site/job-board/presentation";
import { parseExampleVideos, platformLabel } from "@site/job-board/example-videos-shared";
import { payFigure, totalLabel, videosLabel } from "@site/job-board/showcase-display";
import { queryClient, read, SITE, useSignedIn, write } from "~/api";
import { useTheme } from "~/theme";
import { BrandTile, Button, Card, Heading, Label, Muted, Notice, Pill, QueryView, SectionTitle, T } from "~/ui";
import { JobRow } from "~/ui/job-row";

const date = (iso: string | null) => iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";
export const jobQuery = (id: string, signedIn: boolean) => ({ queryKey: ["job", id, signedIn], queryFn: () => read<AppJobPage>(`jobs/${encodeURIComponent(id)}`) });

/** The site's job page (components/job-board/job-page-view.tsx), for a phone. */
export default function Job() {
  const { id } = useLocalSearchParams<{ id: string }>(), signedIn = useSignedIn(), { c } = useTheme();
  const query = useQuery(jobQuery(id, signedIn));
  const save = useMutation({
    mutationFn: (saved: boolean) => write<{ saved: boolean }>("/api/job-board/saved", { jobId: id, action: saved ? "remove" : "save" }),
    onSuccess: async () => { await Promise.all([queryClient.invalidateQueries({ queryKey: ["job", id] }), queryClient.invalidateQueries({ queryKey: ["saved"] })]); },
  });
  return <ScrollView contentInsetAdjustmentBehavior="automatic" testID="job-page" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={c["warm-gray-600"]} />}>
    <QueryView query={query}>{({ job, stats, more, saved, apply }) => {
      const { quick, site, how } = applyOptions(job), pay = payFigure(job), total = totalLabel(job), countries = applicantCountries(job.applicant_countries), website = job.company_website ? safeLink(job.company_website) : null;
      const examples = parseExampleVideos(job.example_videos), sent = apply?.state?.kind === "sent", onSite = () => void WebBrowser.openBrowserAsync(`${SITE}${site}`);
      const facts = [pay.numeric ? `Pays ${pay.value} per video` : null, job.closing_at ? `${job.closed ? "Closed" : "Closes"} ${date(job.closing_at)}` : null, !job.closed && stats.payRank ? `#${stats.payRank} by pay of ${stats.openJobs}` : null].filter(Boolean).join(" · ");
      const details: [string, string][] = [["Deliverables", job.deliverables || "Not stated"], ["Pay", compensationSummary(job.compensation_text, job.compensation_type)], ["Eligibility", job.eligibility || "Not stated"], ["Usage rights", job.usage_rights || "Not stated"],
        ["Where", countries.length ? `Remote, ${countries.join(", ")}` : "Remote"], [job.closed ? "Closed" : "Closes", date(job.closing_at) || "Open until filled"], ["Reviewed", date(job.verified_at || job.published_at) || "—"], ["How to apply", job.closed ? "Applications are closed" : how]];
      return <>
        <Stack.Screen options={{ title: job.company }} />
        <View style={{ flexDirection: "row", gap: 14 }}>
          <BrandTile company={job.company} logo={job.company_logo} size={56} />
          <View style={{ flex: 1, minWidth: 0 }}><Heading style={{ fontSize: 22, lineHeight: 27 }}>{job.title}</Heading><Muted>{job.company}</Muted></View>
        </View>
        {facts ? <Muted>{facts}</Muted> : null}
        <Pill label={PAY_LABELS[job.compensation_type] || "Pay not specified"} />
        {job.closed && <Notice tone="plain" testID="job-closed">This job is closed. {job.company} isn’t taking applications for it anymore.</Notice>}
        {sent && <Notice tone="success" testID="job-applied">You applied on {date((apply!.state as { sentAt: string }).sentAt)}. {job.company} replies by email.</Notice>}
        {!job.closed && !sent && (quick ? <Button testID="apply" kind="primary" title="Apply now" onPress={() => router.push(signedIn ? `/jobs/${id}/apply` : "/sign-in")} />
          : site ? <Button testID="apply-site" kind="primary" title={`Apply on ${job.company}’s site`} icon={<ExternalLink size={15} color={c["on-ink"]} />} onPress={onSite} /> : null)}
        {!job.closed && !sent && quick && site && <Button title={`Or apply on ${job.company}’s site`} onPress={onSite} />}
        <View style={{ flexDirection: "row", gap: 8 }}>
          {(!job.closed || saved) && <Button testID="save-job" style={{ flex: 1 }} title={saved ? "Saved" : "Save"} busy={save.isPending} icon={<Bookmark size={15} color={c["warm-gray-900"]} fill={saved ? c["warm-gray-900"] : "none"} />} onPress={() => signedIn ? save.mutate(saved) : router.push("/sign-in")} />}
          <Button style={{ flex: 1 }} title="Share" icon={<Share2 size={15} color={c["warm-gray-900"]} />} onPress={() => void Share.share({ message: `${SITE}/jobs/${job.id}` })} />
          {website && <Button style={{ flex: 1 }} title="Visit" onPress={() => void WebBrowser.openBrowserAsync(website)} />}
        </View>
        {save.error && <Notice>{save.error.message}</Notice>}
        <View style={{ flexDirection: "row", gap: 8 }}>{([["Per video", pay.value], [!job.video_period || job.video_period === "campaign" ? "Total" : "Per month", total], ["Videos", videosLabel(job)]] as const).map(([term, value]) =>
          <Card key={term} style={{ flex: 1, padding: 12 }}><Muted size={12}>{term}</Muted><T size={value.length > 7 ? 13 : 20} weight="bold" numberOfLines={2}>{value}</T></Card>)}</View>
        <Card style={{ gap: 14 }}><SectionTitle>Job details</SectionTitle>{details.map(([term, value]) => <View key={term} style={{ gap: 2 }}><Label>{term}</Label><T selectable>{value}</T></View>)}</Card>
        <Card style={{ gap: 10 }}><SectionTitle>The brief from {job.company}</SectionTitle><T color="warm-gray-700" selectable>{job.description}</T>
          {job.compensation_text ? <><T weight="bold" style={{ marginTop: 6 }}>Compensation details</T><T color="warm-gray-700" selectable>{job.compensation_text}</T></> : null}
          <Muted size={12}>Terms provided by the brand. The employer is not independently verified. Never pay to apply for a job.</Muted></Card>
        {examples.length > 0 && <Card style={{ gap: 10 }}><SectionTitle>Example videos</SectionTitle>{examples.map(video => <View key={video.url} style={{ gap: 4 }}><Button title={video.title || `Watch on ${platformLabel(video.platform)}`} onPress={() => void WebBrowser.openBrowserAsync(video.url)} />{video.note ? <Muted>{video.note}</Muted> : null}</View>)}</Card>}
        {more.length > 0 && <View style={{ marginHorizontal: -16 }}><View style={{ paddingHorizontal: 16, paddingVertical: 8 }}><SectionTitle>More UGC jobs</SectionTitle></View>{more.map(other => <JobRow key={other.id} job={other} />)}</View>}
      </>;
    }}</QueryView>
  </ScrollView>;
}
