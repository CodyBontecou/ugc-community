import { useInfiniteQuery } from "@tanstack/react-query";
import { Redirect, router } from "expo-router";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import type { AppPostings } from "@site/app-api/contract";
import { read, useSignedIn } from "~/api";
import { useTheme } from "~/theme";
import { Loading, Message, Muted, T } from "~/ui";
import { ListingPills } from "~/ui/listing";
import { Metrics } from "~/ui/metrics";

export default function Listings() {
  const { c } = useTheme(), signedIn = useSignedIn();
  const query = useInfiniteQuery({
    queryKey: ["postings"], enabled: signedIn, initialPageParam: 1, queryFn: ({ pageParam }) => read<AppPostings>(`postings?page=${pageParam}`),
    getNextPageParam: last => last.page * last.pageSize < last.totalJobs ? last.page + 1 : undefined,
  });
  if (!signedIn) return <Redirect href="/dashboard" />;
  const report = query.data?.pages[0];
  return <FlatList contentInsetAdjustmentBehavior="automatic" testID="listings" data={query.data?.pages.flatMap(page => page.jobs) ?? []} keyExtractor={job => job.id}
    refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isFetchingNextPage} onRefresh={() => void query.refetch()} tintColor={c["warm-gray-600"]} />}
    onEndReachedThreshold={0.6} onEndReached={() => { if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage(); }}
    ListHeaderComponent={report && report.totalJobs > 0 ? <View style={{ padding: 16 }}><Metrics data={report.current} days={report.days} /></View> : undefined}
    ListEmptyComponent={query.error ? <Message testID="load-failed" title="Your postings didn’t load" body={query.error.message} action="Try again" onAction={() => void query.refetch()} /> : query.isPending ? <Loading /> : <Message title="No listings yet" body="Posting is free, and every listing is reviewed first." action="Post a job" onAction={() => router.push("/post-job")} />}
    renderItem={({ item: job }) => <Pressable testID={`listing-${job.id}`} accessibilityRole="button" onPress={() => router.push(`/listings/${job.id}`)} style={({ pressed }) => ({ padding: 16, gap: 6, borderTopWidth: 1, borderTopColor: c["field-line"], opacity: pressed ? 0.7 : 1 })}>
      <T weight="bold">{job.title}</T>
      <Muted size={12}>{job.briefs} views · {Math.max(job.clicks, job.sentToSite)} apply clicks{job.applicantsTotal ? ` · ${job.applicantsTotal} ${job.applicantsTotal === 1 ? "applicant" : "applicants"}` : ""}{job.applicantsNew ? ` (${job.applicantsNew} new)` : ""}</Muted>
      <ListingPills job={job} />
    </Pressable>} />;
}
