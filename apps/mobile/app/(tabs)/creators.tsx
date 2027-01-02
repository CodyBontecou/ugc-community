import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { BadgeCheck } from "lucide-react-native";
import type { AppCreator, AppCreators } from "@site/app-api/contract";
import { read } from "~/api";
import { useTheme } from "~/theme";
import { Avatar, Choices, Loading, Message, Muted, T } from "~/ui";
import { SearchBox } from "~/ui/search";

const PLATFORMS = [["", "All"], ["tiktok", "TikTok"], ["instagram", "Instagram"], ["youtube", "YouTube"]] as const;
const SORTS = [["verified", "Most verified jobs"], ["recent", "Recently updated"], ["rate", "Lowest rate"]] as const;

function CreatorRow({ creator }: { creator: AppCreator }) {
  const { c } = useTheme(), { profile } = creator;
  return <Pressable testID={`creator-${creator.slug}`} accessibilityRole="button" accessibilityLabel={`${profile.name}, ${profile.headline}`} onPress={() => router.push(`/creators/${creator.slug}`)}
    style={({ pressed }) => ({ flexDirection: "row", gap: 12, alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: c["field-line"], opacity: pressed ? 0.7 : 1 })}>
    <Avatar name={profile.name} photo={creator.brand?.photo} />
    <View style={{ flex: 1, minWidth: 0 }}>
      <T weight="bold" numberOfLines={1}>{profile.name}</T>
      <T size={12} color="warm-gray-600" numberOfLines={2}>{profile.headline}</T>
      <Muted size={12} numberOfLines={1}>{[profile.location, creator.videos ? `${creator.videos} ${creator.videos === 1 ? "video" : "videos"}` : ""].filter(Boolean).join(" · ")}</Muted>
    </View>
    <View style={{ alignItems: "flex-end", gap: 2 }}>
      {creator.publicRate !== null && <T size={13} weight="bold">From ${creator.publicRate}</T>}
      {creator.verified > 0 && <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}><BadgeCheck size={13} color={c.success} /><T size={11} color="success">{creator.verified} verified</T></View>}
    </View>
  </Pressable>;
}

export default function Creators() {
  const { c } = useTheme(), [q, setQ] = useState(""), [platform, setPlatform] = useState<string>(""), [sort, setSort] = useState<string>("verified");
  const query = useInfiniteQuery({
    queryKey: ["creators", q, platform, sort], initialPageParam: 1, placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) => read<AppCreators>(`creators?${new URLSearchParams({ q, platform, sort, page: String(pageParam) })}`),
    getNextPageParam: last => last.nextPage ?? undefined,
  });
  return <FlatList testID="creators-list" data={query.data?.pages.flatMap(page => page.creators) ?? []} keyExtractor={creator => creator.slug} renderItem={({ item }) => <CreatorRow creator={item} />}
    keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" onEndReachedThreshold={0.6} onEndReached={() => { if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage(); }}
    refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isFetchingNextPage && !query.isPlaceholderData} onRefresh={() => void query.refetch()} tintColor={c["warm-gray-600"]} />}
    ListHeaderComponent={<View style={{ gap: 10, paddingTop: 4, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: c["field-line"] }}>
      <SearchBox testID="creators-search" label="Search creators" placeholder="Name, niche, location…" onSearch={setQ} />
      <Choices testID="creators-platform" label="Platform" options={PLATFORMS} value={platform} onChange={setPlatform} />
      <Choices testID="creators-sort" label="Sort" options={SORTS} value={sort} onChange={setSort} />
    </View>}
    ListEmptyComponent={query.error ? <Message testID="load-failed" title="Creators didn’t load" body={query.error.message} action="Try again" onAction={() => void query.refetch()} /> : query.isPending ? <Loading />
      : <Message testID="creators-empty" title="No creators match" body="Try fewer words or another platform." />} />;
}
