import { useMutation, useQuery } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { FlatList, Linking, RefreshControl, View } from "react-native";
import { Mail } from "lucide-react-native";
import type { AppApplicant, AppApplicants } from "@site/app-api/contract";
import { APPLICANT_SEEN_NOTICE, APPLICANT_STATUSES, APPLICANT_STATUS_LABELS, type ApplicantStatus } from "@site/job-board/applicant-inbox-terms";
import { queryClient, read, useSignedIn, write } from "~/api";
import { useTheme } from "~/theme";
import { Avatar, Button, Card, Choices, Loading, Message, Muted, Notice, T } from "~/ui";

const STATUS = APPLICANT_STATUSES.map(status => [status, APPLICANT_STATUS_LABELS[status]] as const);

function Applicant({ applicant, jobId }: { applicant: AppApplicant; jobId: string }) {
  const { c } = useTheme(), [failed, setFailed] = useState("");
  const label = useMutation({
    mutationFn: (status: ApplicantStatus) => write(`/api/job-board/applicants/${encodeURIComponent(applicant.id)}`, { status }),
    onMutate: () => setFailed(""), onError: error => setFailed(error.message),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["applicants", jobId] }),
  });
  // No mail app, or none set up: the address is still there to copy.
  const reply = () => Linking.openURL(applicant.replyHref).catch(() => setFailed(`No mail app here. Write to ${decodeURIComponent(applicant.replyHref.slice(7).split("?")[0])}.`));
  return <Card testID={`applicant-${applicant.id}`} style={{ marginHorizontal: 16, marginBottom: 12, gap: 12 }}>
    <View style={{ flexDirection: "row", gap: 12 }}><Avatar name={applicant.name} photo={applicant.brand?.photo} /><View style={{ flex: 1, minWidth: 0 }}><T size={16} weight="bold">{applicant.name}</T>{applicant.headline ? <T size={13}>{applicant.headline}</T> : null}
      <Muted size={12}>{[applicant.location, `Applied ${new Date(applicant.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`, applicant.verified ? `${applicant.verified} verified ${applicant.verified === 1 ? "hire" : "hires"}` : ""].filter(Boolean).join(" · ")}</Muted></View></View>
    <T selectable>{applicant.message}</T>
    {applicant.rates.map(rate => <View key={rate.label} style={{ flexDirection: "row", justifyContent: "space-between" }}><Muted>{rate.label}</Muted><T size={13} weight="bold">{rate.value}</T></View>)}
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}><Button compact title="Reply" icon={<Mail size={14} color={c["warm-gray-900"]} />} onPress={() => void reply()} />{applicant.links.map(link => <Button key={link.label} compact title={link.handle || link.label} onPress={() => void WebBrowser.openBrowserAsync(link.url)} />)}</View>
    <View style={{ marginHorizontal: -16 }}><Choices testID={`status-${applicant.id}`} label={`Status for ${applicant.name}`} options={STATUS} value={label.isPending ? label.variables : applicant.status} onChange={status => { if (!label.isPending && status !== applicant.status) label.mutate(status); }} /></View>
    {failed ? <Notice>{failed}</Notice> : null}
  </Card>;
}

export default function Applicants() {
  const { id } = useLocalSearchParams<{ id: string }>(), { c } = useTheme(), signedIn = useSignedIn(), [filter, setFilter] = useState<ApplicantStatus | "">("");
  const query = useQuery({ queryKey: ["applicants", id], enabled: signedIn, queryFn: () => read<AppApplicants>(`postings/${encodeURIComponent(id)}/applicants`) });
  const count = query.data?.counts.all ?? 0;
  // Creators are told when a brand opens their application, so this is sent once the list is on screen under the notice that says so.
  useEffect(() => { if (count) void write(`/api/app/v1/postings/${encodeURIComponent(id)}/seen`, {}).then(() => Promise.all([queryClient.invalidateQueries({ queryKey: ["postings"] }), queryClient.invalidateQueries({ queryKey: ["posting", id] })])).catch(() => {}); }, [count, id]);
  if (!signedIn) return <Redirect href="/dashboard" />;
  const data = query.data, shown = data?.applicants.filter(applicant => !filter || applicant.status === filter) ?? [];
  return <FlatList contentInsetAdjustmentBehavior="automatic" testID="applicants" data={shown} keyExtractor={applicant => applicant.id} renderItem={({ item }) => <Applicant applicant={item} jobId={id} />}
    refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={c["warm-gray-600"]} />}
    ListHeaderComponent={data && count > 0 ? <View style={{ gap: 12, paddingVertical: 12 }}>
      <Muted style={{ paddingHorizontal: 16 }}>{data.job.title} · {data.job.company}</Muted>
      <View style={{ paddingHorizontal: 16 }}><Notice tone="plain" testID="seen-notice">{APPLICANT_SEEN_NOTICE}</Notice></View>
      <Choices testID="applicants-tab" label="Filter applicants by status" value={filter} onChange={setFilter} options={[["", `All ${count}`], ...STATUS.map(([status, label]) => [status, `${label} ${data.counts[status]}`] as const)]} />
    </View> : undefined}
    ListEmptyComponent={query.error ? <Message testID="load-failed" title="Applicants didn’t load" body={query.error.message} action="Try again" onAction={() => void query.refetch()} /> : query.isPending ? <Loading />
      : count ? <Muted style={{ padding: 16 }}>No applicants with this status.</Muted> : <Message title="No applications yet" body="Creators who quick apply to this listing show up here, and in your inbox by email. Listings that send creators to your own site get their applications there." />} />;
}
