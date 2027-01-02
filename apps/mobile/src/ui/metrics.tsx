import { View } from "react-native";
import type { AppMetrics } from "@site/app-api/contract";
import { Card, Muted, T } from ".";

/** Views, apply clicks and applications. Clicks: the larger of browser clicks and server-counted visits to the brand's site, like the site. */
export function Metrics({ data, days }: { data: AppMetrics; days: number }) {
  const cells = [["Seen in feed", data.impressions], ["Views", data.briefs], ["Apply clicks", Math.max(data.clicks, data.sentToSite)], ["Applications", data.applications], ["Saves", data.saves]] as const;
  return <View style={{ gap: 8 }}><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{cells.map(([label, value]) =>
    <Card key={label} style={{ flexGrow: 1, flexBasis: "30%", padding: 12 }}><Muted size={11}>{label}</Muted><T size={22} weight="bold">{value.toLocaleString("en-US")}</T></Card>)}</View>
    <Muted size={12}>Last {days} days</Muted></View>;
}
