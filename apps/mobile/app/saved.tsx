import { useQuery } from "@tanstack/react-query";
import { Redirect, router } from "expo-router";
import { FlatList, RefreshControl } from "react-native";
import type { AppSaved } from "@site/app-api/contract";
import { read, useSignedIn } from "~/api";
import { Loading, Message } from "~/ui";
import { JobRow } from "~/ui/job-row";

export default function Saved() {
  const signedIn = useSignedIn(), query = useQuery({ queryKey: ["saved"], enabled: signedIn, queryFn: () => read<AppSaved>("saved") });
  if (!signedIn) return <Redirect href="/dashboard" />;
  return <FlatList contentInsetAdjustmentBehavior="automatic" testID="saved-jobs" data={query.data?.jobs ?? []} keyExtractor={job => job.id} renderItem={({ item }) => <JobRow job={item} closed={!item.open} />}
    refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}
    ListEmptyComponent={query.error ? <Message testID="load-failed" title="Saved jobs didn’t load" body={query.error.message} action="Try again" onAction={() => void query.refetch()} /> : query.isPending ? <Loading />
      : <Message title="Nothing saved yet" body="Tap Save on a job to keep it here." action="Browse jobs" onAction={() => router.navigate("/")} />} />;
}
