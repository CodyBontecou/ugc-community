import { router } from "expo-router";
import { Pressable, View } from "react-native";
import type { AppJob } from "@site/app-api/contract";
import { isFeatured } from "@site/job-board/featured-terms";
import { isNew, postedAgo } from "@site/job-board/freshness";
import { oneLiner, payFigure } from "@site/job-board/showcase-display";
import { TAG_INFO, parseTags } from "@site/job-board/tags";
import { radius, useTheme } from "../theme";
import { Badge, BrandTile, T } from ".";

export const SHORT_TAG: Record<string, string> = { instagram: "Reels", youtube: "Shorts" };
const rowTags = (job: AppJob) => parseTags(job.tags).filter(tag => tag !== "worldwide").slice(0, 3).map(tag => SHORT_TAG[tag] || TAG_INFO[tag].label.replace(/ &.*$/, ""));

/** One job in the feed: the site's phone row (FeedRow in components/showcase/home.tsx). Featured rows sit on butter. */
export function JobRow({ job, closed = false }: { job: AppJob; closed?: boolean }) {
  const { c, featuredLine } = useTheme(), featured = !closed && isFeatured(job), pay = payFigure(job), ago = postedAgo(job.published_at);
  const badge = closed ? ["CLOSED", "closed"] as const : featured ? ["FEATURED", "featured"] as const : isNew(job.published_at) ? ["NEW", "new"] as const : null;
  return <Pressable testID={`job-${job.id}`} accessibilityRole="button" onPress={() => router.push(`/jobs/${job.id}`)}
    accessibilityLabel={[badge?.[0].toLowerCase(), job.title, job.company, `${pay.value} ${pay.unit}`].filter(Boolean).join(", ")}
    style={({ pressed }) => ({ flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, opacity: pressed ? 0.7 : closed ? 0.6 : 1, borderBottomColor: featured ? featuredLine : c["field-line"], backgroundColor: featured ? c["butter-soft"] : "transparent" })}>
    <BrandTile company={job.company} logo={job.company_logo} />
    <View style={{ flex: 1, minWidth: 0 }}>
      {(badge || ago) && <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 }}>{badge && <Badge label={badge[0]} tone={badge[1]} />}{ago && <T size={11} color="warm-gray-600">{ago}</T>}</View>}
      <T weight="bold" numberOfLines={2} style={{ lineHeight: 19 }}>{job.title}</T>
      <T size={12} color="warm-gray-600" numberOfLines={2} style={{ marginTop: 2 }}>{job.company} · {oneLiner(job)}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>{rowTags(job).map(tag => <View key={tag} style={{ borderRadius: radius.card, borderWidth: 1, borderColor: featured ? featuredLine : c["field-line"], paddingHorizontal: 8 }}><T size={11} color="warm-gray-700">{tag}</T></View>)}</View>
    </View>
    <View style={{ alignItems: "flex-end", justifyContent: "center", maxWidth: 96 }}>
      <T size={pay.numeric ? 16 : 12} weight={pay.numeric ? "bold" : "regular"} color={pay.numeric ? "warm-gray-900" : "warm-gray-600"} style={{ textAlign: "right" }}>{pay.value}</T>
      {pay.numeric && <T size={10} color="warm-gray-600">per video</T>}
    </View>
  </Pressable>;
}
