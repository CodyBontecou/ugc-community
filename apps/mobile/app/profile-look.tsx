import { useMutation, useQuery } from "@tanstack/react-query";
import { Redirect } from "expo-router";
import { Image } from "expo-image";
import { Pressable, View } from "react-native";
import { Check } from "lucide-react-native";
import { ACCENT_IDS, ACCENTS, PROFILE_IMAGE, type AccentId, type OwnBrand, type ProfileImageKind } from "@site/job-board/profile-brand-shared";
import { queryClient, siteUrl, useMe, useSignedIn, write } from "~/api";
import { useTheme } from "~/theme";
import { Avatar, Button, Card, Muted, Notice, QueryView, SectionTitle, T } from "~/ui";
import { FormPage } from "~/ui/form-page";
import { pickImage } from "~/ui/form";

const ROUTE = "/api/job-board/profile/brand", KEY = ["profile-look"];
type Change = { upload: ProfileImageKind } | { remove: ProfileImageKind } | { accent: AccentId | null };

/** The creator's photo, header image and accent color (the site's brand kit). Each change saves at once. */
export default function ProfileLook() {
  const { c, isDark } = useTheme(), signedIn = useSignedIn(), me = useMe();
  const query = useQuery({ queryKey: KEY, enabled: signedIn, queryFn: () => write<{ brand: OwnBrand }>(ROUTE, undefined, "GET") });
  const change = useMutation({
    mutationFn: async (next: Change) => {
      if ("accent" in next) return write<{ brand: OwnBrand }>(ROUTE, next, "PUT");
      if ("remove" in next) return write<{ brand: OwnBrand }>(`${ROUTE}?kind=${next.remove}`, undefined, "DELETE");
      const form = await pickImage(PROFILE_IMAGE[next.upload]);
      if (!form) return null;
      form.append("kind", next.upload);
      return write<{ brand: OwnBrand }>(ROUTE, form);
    },
    onSuccess: result => { if (!result) return; queryClient.setQueryData(KEY, result); for (const key of ["me", "creators", "creator"]) void queryClient.invalidateQueries({ queryKey: [key] }); },
  });
  if (!signedIn) return <Redirect href="/dashboard" />;
  const busy = (kind: ProfileImageKind) => change.isPending && "upload" in change.variables && change.variables.upload === kind;
  const actions = (kind: ProfileImageKind, has: boolean) => <View style={{ flexDirection: "row", gap: 8 }}><Button testID={`upload-${kind}`} compact title={has ? "Change" : "Upload"} busy={busy(kind)} disabled={change.isPending} onPress={() => change.mutate({ upload: kind })} />{has && <Button compact title="Remove" disabled={change.isPending} onPress={() => change.mutate({ remove: kind })} />}</View>;
  return <FormPage testID="look-page"><QueryView query={query}>{({ brand }) => <>
    {change.error && <Notice testID="look-error">{change.error.message}</Notice>}
    <Card style={{ gap: 12 }}><SectionTitle>Profile photo</SectionTitle><View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}><Avatar name={me.data?.profile?.profile.name ?? ""} photo={brand.photo} size={72} />{actions("photo", Boolean(brand.photo))}</View>{brand.photoHidden && <Muted>This photo was hidden after a report. Upload another one to show a photo again.</Muted>}</Card>
    <Card style={{ gap: 12 }}><SectionTitle>Header image</SectionTitle>{brand.header ? <Image source={siteUrl(brand.header)} style={{ width: "100%", aspectRatio: 3, borderRadius: 8 }} contentFit="cover" accessible={false} /> : <Muted>A wide image across the top of your profile. We use the middle of the one you pick.</Muted>}{actions("header", Boolean(brand.header))}{brand.headerHidden && <Muted>This header was hidden after a report. Upload another one to show a header again.</Muted>}</Card>
    <Card style={{ gap: 12 }}><SectionTitle>Accent color</SectionTitle><View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>{ACCENT_IDS.map(id => { const on = brand.accent === id; return <Pressable key={id} testID={`accent-${id}`} accessibilityRole="radio" accessibilityLabel={ACCENTS[id].label} accessibilityState={{ checked: on, selected: on }} disabled={change.isPending} onPress={() => change.mutate({ accent: on ? null : id })} style={{ alignItems: "center", gap: 4, width: 60 }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: ACCENTS[id][isDark ? "dark" : "light"], alignItems: "center", justifyContent: "center" }}>{on && <Check size={20} color={c["warm-white"]} />}</View><T size={11}>{ACCENTS[id].label}</T></Pressable>; })}</View></Card>
  </>}</QueryView></FormPage>;
}
