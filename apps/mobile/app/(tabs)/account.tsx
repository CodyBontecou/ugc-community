import { useMutation } from "@tanstack/react-query";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ScrollView, View } from "react-native";
import type { AppRole } from "@site/app-api/contract";
import { queryClient, signOut, SITE, useMe, useSignedIn, write } from "~/api";
import { Avatar, Button, Card, Choices, Message, Muted, Notice, QueryView, SectionTitle, T } from "~/ui";

const ROLES = [["creator", "Creator"], ["brand", "Brand"]] as const;
const LINKS = [["Help and contact", "/contact"], ["Privacy", "/privacy"], ["Terms", "/terms"]] as const;

export default function Account() {
  const signedIn = useSignedIn(), me = useMe(), leave = useMutation({ mutationFn: signOut });
  const role = useMutation({ mutationFn: (next: AppRole) => write("/api/account/role", { role: next }), onSuccess: () => queryClient.invalidateQueries() });
  return <ScrollView testID="account" contentContainerStyle={{ padding: 16, gap: 14 }}>
    {!signedIn ? <Message testID="account-signed-out" title="You’re signed out" body="One account for posting jobs and applying to them. The same one as on ugc.community." action="Sign in or sign up" onAction={() => router.push("/sign-in")} />
      : <QueryView query={me}>{({ user, role: current, brand }) => <>
        <Card style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <Avatar name={user.name || user.email} photo={brand.photo ?? user.image} size={52} />
          <View style={{ flex: 1, minWidth: 0 }}><T size={16} weight="bold">{user.name || "Your account"}</T><Muted testID="account-email">{user.email}</Muted></View>
        </Card>
        <Card style={{ gap: 10, paddingHorizontal: 0 }}>
          <View style={{ paddingHorizontal: 16 }}><SectionTitle>Dashboard view</SectionTitle><Muted>Creators see applications; brands see listings.</Muted></View>
          <Choices testID="account-role" label="Dashboard view" options={ROLES} value={(role.isPending ? role.variables : current) ?? ("" as AppRole)} onChange={next => role.mutate(next)} />
        </Card>
        {role.error && <Notice>{role.error.message}</Notice>}
        <Button testID="edit-profile" title="Edit creator profile" onPress={() => router.push("/profile")} />
        <Button testID="sign-out" title="Sign out" kind="danger" busy={leave.isPending} onPress={() => leave.mutate()} />
      </>}</QueryView>}
    <View style={{ gap: 4, marginTop: 8 }}>{LINKS.map(([title, path]) => <T key={path} accessibilityRole="link" size={13} color="warm-gray-600" style={{ paddingVertical: 10, textDecorationLine: "underline" }} onPress={() => void WebBrowser.openBrowserAsync(`${SITE}${path}`)}>{title}</T>)}</View>
  </ScrollView>;
}
