import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import type { AppFeed } from "@site/app-api/contract";
import { PAY_LABELS, PAY_TYPES } from "@site/job-board/display";
import { SORTS, SORT_LABELS } from "@site/job-board/pay";
import { NICHES, PLATFORM_TAGS, TAG_INFO } from "@site/job-board/tags";
import { read, useSignedIn } from "~/api";
import { useTheme } from "~/theme";
import { Choices, Loading, Message, Muted } from "~/ui";
import { JobRow, SHORT_TAG } from "~/ui/job-row";
import { SearchBox } from "~/ui/search";

const TAGS = [["", "All"], ...[...PLATFORM_TAGS, ...NICHES].map(tag => [tag, SHORT_TAG[tag] || TAG_INFO[tag].label] as const)] as const;
const PAY = [["", "Any pay"], ...PAY_TYPES.filter(type => type !== "unspecified").map(type => [type, PAY_LABELS[type]] as const)] as const;
const SORT = SORTS.map(value => [value, SORT_LABELS[value]] as const);

export default function Jobs() {
  const { c } = useTheme(), signedIn = useSignedIn();
  const [q, setQ] = useState(""), [tag, setTag] = useState<string>(""), [pay, setPay] = useState<string>(""), [sort, setSort] = useState<(typeof SORTS)[number]>("");
  const query = useInfiniteQuery({
    queryKey: ["feed", signedIn, q, tag, pay, sort], initialPageParam: 1, placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) => read<AppFeed>(`feed?${new URLSearchParams({ q, tag, pay, sort, page: String(pageParam) })}`),
    getNextPageParam: last => last.nextPage ?? undefined,
  });
  const pages = query.data?.pages ?? [], jobs = [...new Map(pages.flatMap(page => page.jobs).map(job => [job.id, job])).values()], first = pages[0];
  const filtered = Boolean(q || tag || pay);
  return <FlatList testID="jobs-feed" data={jobs} keyExtractor={job => job.id} renderItem={({ item }) => <JobRow job={item} />} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
    refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isFetchingNextPage && !query.isPlaceholderData} onRefresh={() => void query.refetch()} tintColor={c["warm-gray-600"]} />}
    onEndReached={() => { if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage(); }} onEndReachedThreshold={0.6}
    ListHeaderComponent={<View style={{ gap: 10, paddingTop: 4, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: c["field-line"] }}>
      <SearchBox testID="jobs-search" label="Search jobs" placeholder="Brand, platform, product…" onSearch={setQ} />
      <Choices testID="jobs-tag" label="Platform or niche" options={TAGS} value={tag} onChange={setTag} />
      <Choices testID="jobs-pay" label="Pay type" options={PAY} value={pay} onChange={setPay} />
      <Choices testID="jobs-sort" label="Sort" options={SORT} value={sort} onChange={setSort} />
      {first && <Muted size={12} style={{ paddingHorizontal: 16 }}>{first.total} {filtered ? (first.total === 1 ? "job found" : "jobs found") : "open"} · every job reviewed · never pay to apply</Muted>}
    </View>}
    ListEmptyComponent={query.error ? <Message testID="load-failed" title="Jobs didn’t load" body={query.error.message} action="Try again" onAction={() => void query.refetch()} /> : query.isPending ? <Loading />
      : <Message testID="jobs-empty" title={filtered ? "No jobs match these filters" : "No open jobs right now"} body={filtered ? "Try another pay type, or clear the search." : "New briefs are reviewed every day."} />}
    ListFooterComponent={first?.locked ? <Message testID="jobs-locked" title={`See all ${first.total} jobs`} body="A free account shows every search result and lets you apply in one tap." action="Sign in or sign up" onAction={() => router.push("/sign-in")} />
      : query.isFetchingNextPage ? <Loading /> : <View style={{ height: 32 }} />} />;
}
