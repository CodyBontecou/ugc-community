import { View } from "react-native";
import { closesLabel, featureLabel, featurePhase, listingPhase, type FeaturePhase, type ListingFacts, type ListingPhase } from "@site/job-board/listing-state";
import type { Tone } from "../theme";
import { Pill } from ".";

const PHASE: Record<ListingPhase, [string, Tone]> = {
  review: ["Awaiting review", "waiting"], changes: ["Needs changes", "waiting"], live: ["Live", "live"], closing: ["Live", "live"],
  closed: ["Closed", "closed"], rejected: ["Not approved", "rejected"], unavailable: ["Status unavailable", "closed"],
};
const FEATURE: Record<FeaturePhase, Tone | undefined> = { none: undefined, pending: undefined, active: "featured", ended: "closed", refunded: "refunded" };

/** Status, closing-soon and featuring pills, worded like the site's (components/job-board/listing-status.tsx). */
export function ListingPills({ job }: { job: ListingFacts }) {
  const phase = listingPhase(job), feature = featureLabel(job), [label, tone] = PHASE[phase];
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
    <Pill label={label} tone={tone} testID={`phase-${phase}`} />
    {phase === "closing" && job.closingAt && <Pill label={closesLabel(job.closingAt)} tone="waiting" />}
    {feature && <Pill label={feature} tone={FEATURE[featurePhase(job)]} />}
  </View>;
}
