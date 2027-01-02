import { useQuery } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { BadgeCheck, Play } from "lucide-react-native";
import { Pressable, ScrollView, Share, View } from "react-native";
import type { AppCreatorPage } from "@site/app-api/contract";
import { formatRate, RATE_FIELDS } from "@site/job-board/rates-shared";
import { read, SITE, siteUrl } from "~/api";
import { useTheme } from "~/theme";
import { Avatar, Button, Card, Heading, Muted, QueryView, SectionTitle, T } from "~/ui";

const open = (url: string) => void WebBrowser.openBrowserAsync(url);
export default function Creator() {
  const { slug } = useLocalSearchParams<{ slug: string }>(), { c } = useTheme();
  const query = useQuery({ queryKey: ["creator", slug], queryFn: () => read<AppCreatorPage>(`creators/${encodeURIComponent(slug)}`) });
  return <ScrollView contentInsetAdjustmentBehavior="automatic" testID="creator-page" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}><QueryView query={query}>{({ profile, brand, community }) => {
    const links = ([["Instagram", profile.instagram], ["TikTok", profile.tiktok], ["YouTube", profile.youtube], ["Portfolio", profile.portfolio]] as const).filter(([, url]) => url);
    const rates = RATE_FIELDS.filter(field => profile.rates?.[field.key]);
    return <>
      <Stack.Screen options={{ title: profile.name }} />
      {brand?.header && <Image source={siteUrl(brand.header)} style={{ width: "100%", aspectRatio: 3, borderRadius: 12 }} contentFit="cover" accessible={false} />}
      <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}><Avatar name={profile.name} photo={brand?.photo} size={72} /><View style={{ flex: 1, minWidth: 0 }}><Heading style={{ fontSize: 22, lineHeight: 27 }}>{profile.name}</Heading><Muted>{profile.headline}</Muted></View></View>
      <Muted>{[profile.location, profile.niches, profile.availability].filter(Boolean).join(" · ")}</Muted>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{links.map(([name, url]) => <Button key={name} compact title={name} onPress={() => open(url)} />)}<Button compact title="Share" onPress={() => void Share.share({ message: `${SITE}/ugc-creators/${slug}` })} /></View>
      <Card style={{ gap: 8 }}><SectionTitle>About</SectionTitle><T color="warm-gray-700" selectable>{profile.bio}</T></Card>
      {community.portfolio.length > 0 && <View style={{ gap: 10 }}><SectionTitle>Videos</SectionTitle><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{community.portfolio.map(item =>
        <Pressable key={item.id} accessibilityRole="link" accessibilityLabel={`${item.title || "Video"}, ${item.platformLabel}`} onPress={() => open(item.url)} style={{ width: "31.5%" }}>
          <View style={{ aspectRatio: 9 / 16, borderRadius: 8, overflow: "hidden", backgroundColor: c["peach-200"], alignItems: "center", justifyContent: "center" }}>{item.thumbnail ? <Image source={siteUrl(item.thumbnail)} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : <Play size={22} color={c["warm-gray-600"]} />}</View>
          <T size={11} numberOfLines={2} style={{ marginTop: 4 }}>{item.title || item.platformLabel}</T></Pressable>)}</View></View>}
      {community.collabs.length > 0 && <Card style={{ gap: 12 }}><SectionTitle>Verified work</SectionTitle>{community.collabs.map(work => <View key={work.id} style={{ gap: 2 }}><View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}><BadgeCheck size={15} color={c.success} /><T weight="bold" style={{ flex: 1 }}>{work.company}</T></View><Muted>{work.jobTitle}</Muted>{work.testimonial && <T size={13}>“{work.testimonial}”{work.byline ? ` ${work.byline}` : ""}</T>}</View>)}</Card>}
      {rates.length > 0 && <Card style={{ gap: 8 }}><SectionTitle>Starting rates</SectionTitle>{rates.map(field => <View key={field.key} style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}><T size={13} style={{ flex: 1 }}>{field.label}</T><T size={13} weight="bold">{formatRate(profile.rates![field.key]!, field.addOn)}</T></View>)}</Card>}
    </>;
  }}</QueryView></ScrollView>;
}
