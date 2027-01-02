import { useMutation, useQuery } from "@tanstack/react-query";
import { Redirect } from "expo-router";
import { Image } from "expo-image";
import { useState } from "react";
import { Alert, View } from "react-native";
import { ArrowDown, ArrowUp, Play, Star } from "lucide-react-native";
import { PLATFORM_LABELS, PORTFOLIO_FORMATS, PORTFOLIO_LIMITS, type PortfolioItem } from "@site/job-board/portfolio-shared";
import { queryClient, siteUrl, useSignedIn, write } from "~/api";
import { useTheme } from "~/theme";
import { Button, Card, Field, Muted, Notice, Pill, QueryView, SectionTitle, T } from "~/ui";
import { FormPage } from "~/ui/form-page";
import { Chips, Group } from "~/ui/form";

const ROUTE = "/api/job-board/portfolio", KEY = ["portfolio"];
const refresh = () => Promise.all(["portfolio", "creators", "creator"].map(key => queryClient.invalidateQueries({ queryKey: [key] })));

function Item({ item, ids }: { item: PortfolioItem; ids: string[] }) {
  const { c } = useTheme(), at = ids.indexOf(item.id);
  const [open, setOpen] = useState(false), [title, setTitle] = useState(item.title), [madeFor, setMadeFor] = useState(item.madeFor ?? ""), [formats, setFormats] = useState<string[]>(item.formats);
  const change = useMutation({ mutationFn: ({ path, body, method }: { path: string; body?: unknown; method: string }) => write(`${ROUTE}/${path}`, body, method), onSuccess: refresh });
  const patch = (body: object, then?: () => void) => change.mutate({ path: `items/${item.id}`, method: "PATCH", body }, { onSuccess: then });
  const move = (by: number) => { const next = [...ids]; next.splice(at, 1); next.splice(at + by, 0, item.id); change.mutate({ path: "order", method: "PUT", body: { ids: next } }); };
  return <Card testID={`video-${item.id}`} style={{ gap: 12 }}>
    <View style={{ flexDirection: "row", gap: 12 }}>
      <View style={{ width: 54, height: 96, borderRadius: 8, overflow: "hidden", backgroundColor: c["peach-200"], alignItems: "center", justifyContent: "center" }}>{item.thumbnail ? <Image source={siteUrl(item.thumbnail)} style={{ width: "100%", height: "100%" }} contentFit="cover" accessible={false} /> : <Play size={20} color={c["warm-gray-600"]} />}</View>
      <View style={{ flex: 1, gap: 4 }}><T weight="bold" numberOfLines={2}>{item.title || "Untitled video"}</T><Muted size={12}>{[PLATFORM_LABELS[item.platform] ?? item.platform, ...item.formats].join(" · ")}</Muted>{item.featured && <Pill label="Featured" tone="featured" />}{item.hidden && <Muted size={12}>Hidden{item.hiddenNote ? `: ${item.hiddenNote}` : ""}</Muted>}</View>
    </View>
    {open && <><Field testID="video-title" label="Title" maxLength={PORTFOLIO_LIMITS.maxTitle} value={title} onChangeText={setTitle} /><Field label="Made for" optional maxLength={PORTFOLIO_LIMITS.maxMadeFor} value={madeFor} onChangeText={setMadeFor} />
      <Group label="Formats" optional={`up to ${PORTFOLIO_LIMITS.maxFormats}`}><Chips multiple testID="video-format" options={PORTFOLIO_FORMATS.map(format => [format, format] as const)} value={formats} onChange={next => setFormats(next.slice(0, PORTFOLIO_LIMITS.maxFormats))} /></Group>
      <Button testID="video-save" title="Save" kind="primary" busy={change.isPending} onPress={() => patch({ title, madeFor, formats }, () => setOpen(false))} /></>}
    {change.error && <Notice>{change.error.message}</Notice>}
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <Button testID={`edit-${item.id}`} compact title={open ? "Cancel" : "Edit"} onPress={() => setOpen(!open)} />
      <Button compact title={item.featured ? "Unfeature" : "Feature"} disabled={change.isPending} icon={<Star size={13} color={c["warm-gray-900"]} />} onPress={() => patch({ featured: !item.featured })} />
      {at > 0 && <Button compact title="Up" disabled={change.isPending} icon={<ArrowUp size={13} color={c["warm-gray-900"]} />} onPress={() => move(-1)} />}
      {at < ids.length - 1 && <Button compact title="Down" disabled={change.isPending} icon={<ArrowDown size={13} color={c["warm-gray-900"]} />} onPress={() => move(1)} />}
      <Button testID={`remove-${item.id}`} compact kind="danger" title="Remove" disabled={change.isPending} onPress={() => Alert.alert("Remove this video?", "It leaves your profile. The video itself isn’t touched.", [{ text: "Keep it", style: "cancel" }, { text: "Remove it", style: "destructive", onPress: () => change.mutate({ path: `items/${item.id}`, method: "DELETE" }) }])} />
    </View>
  </Card>;
}

export default function Portfolio() {
  const signedIn = useSignedIn(), [url, setUrl] = useState("");
  const query = useQuery({ queryKey: KEY, enabled: signedIn, queryFn: () => write<{ items: PortfolioItem[] }>(ROUTE, undefined, "GET") });
  const add = useMutation({ mutationFn: () => write(ROUTE, { url: url.trim() }), onSuccess: async () => { setUrl(""); await refresh(); } });
  if (!signedIn) return <Redirect href="/dashboard" />;
  return <FormPage testID="portfolio-page"><QueryView query={query}>{({ items }) => <>
    {items.length < PORTFOLIO_LIMITS.maxItems ? <Card style={{ gap: 12 }}><View><SectionTitle>Add a video</SectionTitle><Muted>Paste a TikTok, Instagram, YouTube or Vimeo link.</Muted></View>
      <Field testID="video-url" label="Video link" value={url} onChangeText={setUrl} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="https://www.tiktok.com/@you/video/…" error={add.error?.message} />
      <Button testID="video-add" kind="primary" title="Add video" disabled={!url.trim()} busy={add.isPending} onPress={() => add.mutate()} /></Card> : <Notice tone="plain">{`You have ${PORTFOLIO_LIMITS.maxItems} videos, the most a portfolio holds. Remove one to add another.`}</Notice>}
    <Muted>{items.length ? `${items.length} of ${PORTFOLIO_LIMITS.maxItems} · up to ${PORTFOLIO_LIMITS.maxFeatured} featured` : "No videos yet. Creators with a few recent ones are easier to hire."}</Muted>
    {items.map(item => <Item key={item.id} item={item} ids={items.map(other => other.id)} />)}
  </>}</QueryView></FormPage>;
}
