import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Bookmark, ChevronRight, UserRound } from "lucide-react-native";
import type { AppDashboard, AppRole } from "@site/app-api/contract";
import { queryClient, useDashboard, useMe, useSignedIn, write } from "~/api";
import { useTheme } from "~/theme";
import { Button, Card, Heading, Message, Muted, Notice, Pill, QueryView, SectionTitle, T } from "~/ui";
import { ListingPills } from "~/ui/listing";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function RoleChooser() {
  const choose = useMutation({ mutationFn: (role: AppRole) => write("/api/account/role", { role }), onSuccess: () => queryClient.invalidateQueries() });
  return <View style={{ gap: 14 }}>
    <Heading>What brings you here?</Heading>
    <Muted>This sets up your dashboard. You can switch any time.</Muted>
    {choose.error && <Notice>{choose.error.message}</Notice>}
    <Button testID="role-creator" title="I’m a creator looking for work" onPress={() => choose.mutate("creator")} disabled={choose.isPending} />
    <Button testID="role-brand" title="I’m hiring creators" onPress={() => choose.mutate("brand")} disabled={choose.isPending} />
  </View>;
}

function BrandDashboard({ data }: { data: AppDashboard["postings"] }) {
  const { c } = useTheme();
  return <>
    <Button testID="post-job" kind="primary" title="Post a job" onPress={() => router.push("/post-job")} />
    <View style={{ flexDirection: "row", gap: 10 }}>{([["Listings", data.total], ["Live", data.published], ["In review", data.pending]] as const).map(([label, value]) =>
      <Card key={label} style={{ flex: 1, padding: 12 }}><Muted size={12}>{label}</Muted><T size={26} weight="bold">{value}</T></Card>)}</View>
    <SectionTitle>Recent listings</SectionTitle>
    {data.jobs.length === 0 ? <Card><T weight="bold">No listings yet</T><Muted>Posting is free. Your listings show up here, with their views and applicants.</Muted></Card>
      : <Card style={{ padding: 0 }}>{data.jobs.map((job, index) => <Pressable key={job.id} testID={`listing-${job.id}`} accessibilityRole="button" onPress={() => router.push(`/listings/${job.id}`)}
        style={{ padding: 16, gap: 6, borderTopWidth: index ? 1 : 0, borderTopColor: c["field-line"] }}>
        <T weight="bold">{job.title}</T><Muted size={12}>{job.company} · posted {day(job.created_at)}</Muted>
        <ListingPills job={{ status: job.status, closingAt: job.closing_at, featuredUntil: job.featured_until }} />
      </Pressable>)}</Card>}
    {data.total > 0 && <Button testID="all-listings" title="All listings and numbers" onPress={() => router.push("/listings")} />}
  </>;
}

function CreatorDashboard({ applications, hasProfile }: { applications: AppDashboard["applications"]; hasProfile: boolean }) {
  const { c } = useTheme();
  const link = (title: string, Icon: typeof Bookmark, href: "/profile" | "/saved", testID: string) => <Pressable testID={testID} accessibilityRole="button" onPress={() => router.push(href)} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16 }}>
    <Icon size={18} color={c["warm-gray-700"]} /><T weight="medium" style={{ flex: 1 }}>{title}</T><ChevronRight size={18} color={c["warm-gray-500"]} /></Pressable>;
  return <>
    <Card style={{ padding: 0 }}>{link(hasProfile ? "Your creator profile" : "Create your creator profile", UserRound, "/profile", "open-profile")}<View style={{ height: 1, backgroundColor: c["field-line"] }} />{link("Saved jobs", Bookmark, "/saved", "open-saved")}</Card>
    <SectionTitle>Your applications</SectionTitle>
    {applications.length === 0 ? <Card style={{ gap: 12 }}><Muted>Jobs you apply to show up here, and so does when a brand opens your application.</Muted><Button title="Browse jobs" onPress={() => router.navigate("/")} /></Card>
      : <Card style={{ padding: 0 }}>{applications.map((entry, index) => <Pressable key={entry.id} testID={`application-${entry.id}`} accessibilityRole="button" onPress={() => router.push(`/jobs/${entry.job_id}`)}
        style={{ padding: 16, gap: 6, borderTopWidth: index ? 1 : 0, borderTopColor: c["field-line"] }}>
        <T weight="bold">{entry.job_title}</T><Muted size={12}>{entry.company} · {day(entry.created_at)}</Muted>
        {entry.status === "sent" ? <Pill label={entry.seen_at ? "Opened by the brand" : "Sent"} tone={entry.seen_at ? "live" : "closed"} /> : <Pill label={entry.failure_retryable ? "Not sent, open to retry" : "Send status needs checking"} tone="waiting" />}
      </Pressable>)}</Card>}
  </>;
}

export default function Dashboard() {
  const { c } = useTheme(), signedIn = useSignedIn(), query = useDashboard(), me = useMe();
  if (!signedIn) return <Message testID="dashboard-signed-out" title="Your jobs, in one place" body="Sign in to manage your listings and applicants, or to follow your applications." action="Sign in or sign up" onAction={() => router.push("/sign-in")} />;
  return <ScrollView testID="dashboard" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={c["warm-gray-600"]} />}>
    <QueryView query={query}>{data => data.role === null ? <RoleChooser /> : <>
      <Heading>Hey {me.data?.user.name.trim().split(/\s+/)[0] || "there"}</Heading>
      {data.role === "brand" ? <BrandDashboard data={data.postings} /> : <CreatorDashboard applications={data.applications} hasProfile={Boolean(me.data?.profile)} />}
    </>}</QueryView>
  </ScrollView>;
}
