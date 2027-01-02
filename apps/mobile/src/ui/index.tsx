import { Image } from "expo-image";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from "react-native";
import { AlertCircle } from "lucide-react-native";
import { companyLogoPath } from "@site/job-board/company-logo-path";
import { brandInitial, brandSwatch } from "@site/job-board/showcase-display";
import { siteUrl } from "../api";
import { radius, useTheme, type Tokens, type Tone } from "../theme";

export const fonts = { regular: "GeistMono_400Regular", medium: "GeistMono_500Medium", bold: "GeistMono_700Bold" };
type Weight = keyof typeof fonts;

export function T({ size = 14, weight = "regular", color = "warm-gray-900", style, ...props }: TextProps & { size?: number; weight?: Weight; color?: keyof Tokens }) {
  const { c } = useTheme();
  return <Text maxFontSizeMultiplier={1.6} {...props} style={[{ fontFamily: fonts[weight], fontSize: size, lineHeight: Math.round(size * (size > 20 ? 1.2 : 1.5)), color: c[color], letterSpacing: size > 20 ? -0.6 : 0 }, style]} />;
}
export const Heading = (props: TextProps) => <T accessibilityRole="header" size={26} weight="bold" {...props} />;
export const SectionTitle = (props: TextProps) => <T accessibilityRole="header" size={16} weight="bold" {...props} />;
export const Muted = ({ size = 13, ...props }: TextProps & { size?: number }) => <T size={size} color="warm-gray-600" {...props} />;
/** The small uppercase label above a value. */
export const Label = ({ children }: { children: string }) => <T size={11} weight="medium" color="warm-gray-500" style={{ letterSpacing: 0.6 }} accessibilityLabel={children}>{children.toUpperCase()}</T>;

export function Button({ title, onPress, kind = "secondary", busy, disabled, icon, testID, style, compact }: {
  title: string; onPress: () => void; kind?: "primary" | "secondary" | "danger"; busy?: boolean; disabled?: boolean; icon?: ReactNode; testID?: string; style?: StyleProp<ViewStyle>; compact?: boolean;
}) {
  const { c } = useTheme(), primary = kind === "primary", off = busy || disabled;
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: Boolean(off), busy: Boolean(busy) }} disabled={off} onPress={onPress} hitSlop={compact ? 6 : 0}
    style={({ pressed }) => [styles.button, { minHeight: compact ? 36 : 46, paddingHorizontal: compact ? 12 : 18, opacity: disabled ? 0.5 : 1,
      backgroundColor: primary ? (pressed ? c["ink-hover"] : c.ink) : pressed ? c["peach-200"] : c.surface, borderColor: primary ? "transparent" : c["field-line"] }, style]}>
    {busy ? <ActivityIndicator size="small" color={primary ? c["on-ink"] : c["warm-gray-900"]} /> : icon}
    <T size={compact ? 13 : 15} weight={primary ? "bold" : "medium"} color={primary ? "on-ink" : kind === "danger" ? "error" : "warm-gray-900"}>{title}</T>
  </Pressable>;
}

export function Card({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { c } = useTheme();
  return <View testID={testID} style={[styles.card, { backgroundColor: c.surface, borderColor: c["field-line"] }, style]}>{children}</View>;
}

export function Pill({ label, tone, testID }: { label: string; tone?: Tone; testID?: string }) {
  const theme = useTheme(), [background, color] = tone ? theme.tone(tone) : ["transparent", theme.c["warm-gray-700"]];
  return <View testID={testID} style={[styles.pill, { backgroundColor: background, borderColor: tone ? "transparent" : theme.c["field-line"] }]}><T size={11} weight="medium" style={{ color }}>{label}</T></View>;
}
export function Badge({ label, tone }: { label: string; tone: Tone }) {
  const [background, color] = useTheme().tone(tone);
  return <View style={{ backgroundColor: background, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 }}><T size={9} weight="bold" style={{ color, letterSpacing: 0.4 }}>{label}</T></View>;
}

/** A horizontal row of filter pills, one of them on. */
export function Choices<V extends string>({ options, value, onChange, label, testID }: { options: readonly (readonly [V, string])[]; value: V; onChange: (value: V) => void; label: string; testID?: string }) {
  const { c } = useTheme();
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={label} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 16 }}>
    {options.map(([key, text]) => { const on = key === value; return <Pressable key={key} testID={testID && `${testID}-${key || "all"}`} accessibilityRole="button" accessibilityLabel={text} accessibilityState={{ selected: on }} onPress={() => onChange(key)} hitSlop={6}
      style={{ height: 34, justifyContent: "center", borderRadius: 17, borderWidth: 1, paddingHorizontal: 13, backgroundColor: on ? c.ink : c.surface, borderColor: on ? c.ink : c["field-line"] }}>
      <T size={12} weight={on ? "bold" : "regular"} color={on ? "on-ink" : "warm-gray-700"}>{text}</T></Pressable>; })}
  </ScrollView>;
}

/** The brand's logo, else its first letter on its color, as on the site. */
export function BrandTile({ company, logo, size = 40 }: { company: string; logo?: string | null; size?: number }) {
  const [failed, setFailed] = useState(false), path = companyLogoPath(logo), box = { width: size, height: size, borderRadius: size > 50 ? 12 : 8 };
  if (path && !failed) return <Image source={siteUrl(path)} style={[box, { backgroundColor: "#FFFFFF" }]} contentFit="contain" onError={() => setFailed(true)} accessible={false} />;
  return <View style={[box, styles.center, { backgroundColor: brandSwatch(company).solid }]} accessible={false}><T size={size * 0.42} weight="bold" style={{ color: "#FFFFFF", lineHeight: size * 0.56 }}>{brandInitial(company)}</T></View>;
}
export function Avatar({ name, photo, size = 44 }: { name: string; photo?: string | null; size?: number }) {
  const { c } = useTheme(), box = { width: size, height: size, borderRadius: size / 2 };
  if (photo) return <Image source={siteUrl(photo)} style={[box, { backgroundColor: c["peach-200"] }]} contentFit="cover" accessible={false} />;
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? "").join("");
  return <View style={[box, styles.center, { backgroundColor: c["peach-200"] }]} accessible={false}><T size={size * 0.32} weight="bold">{initials || "?"}</T></View>;
}

export function Field({ label, optional, hint, error, style, ...props }: TextInputProps & { label: string; optional?: boolean; hint?: string; error?: string }) {
  const { c } = useTheme(), [focused, setFocused] = useState(false);
  return <View style={{ gap: 6 }}>
    <T size={13} weight="medium">{label}{optional ? <T size={13} color="warm-gray-500"> (optional)</T> : null}</T>
    <TextInput accessibilityLabel={label} accessibilityHint={error || hint} placeholderTextColor={c["warm-gray-500"]} maxFontSizeMultiplier={1.6} {...props}
      onFocus={event => { setFocused(true); props.onFocus?.(event); }} onBlur={event => { setFocused(false); props.onBlur?.(event); }}
      style={[styles.input, { backgroundColor: c.field, color: c["warm-gray-900"], borderColor: error ? c.error : focused ? c["warm-gray-900"] : c["field-line"] }, props.multiline && { minHeight: 120, textAlignVertical: "top" }, style as StyleProp<TextStyle>]} />
    {error ? <T size={12} color="error" accessibilityLiveRegion="polite">{error}</T> : hint ? <Muted size={12}>{hint}</Muted> : null}
  </View>;
}

export function Notice({ children, tone = "error", testID }: { children: ReactNode; tone?: "error" | "success" | "plain"; testID?: string }) {
  const { c } = useTheme(), color = tone === "error" ? "error" : tone === "success" ? "success" : "warm-gray-800";
  return <View testID={testID} accessibilityRole={tone === "error" ? "alert" : undefined} accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor: tone === "plain" ? c["peach-200"] : c[`${tone}-soft`] }]}>
    {tone === "error" && <AlertCircle size={16} color={c.error} style={{ marginTop: 2 }} />}<T size={13} color={color} style={{ flex: 1 }}>{children}</T>
  </View>;
}

/** Empty, signed-out and failed screens: a title, a line and one action. */
export function Message({ title, body, action, onAction, testID }: { title: string; body: string; action?: string; onAction?: () => void; testID?: string }) {
  return <View testID={testID} style={{ alignItems: "center", gap: 8, paddingVertical: 48, paddingHorizontal: 32 }}>
    <T size={16} weight="bold" style={{ textAlign: "center" }} accessibilityRole="header">{title}</T>
    <Muted style={{ textAlign: "center" }}>{body}</Muted>
    {action && onAction && <Button title={action} onPress={onAction} kind="primary" style={{ marginTop: 10 }} testID={testID && `${testID}-action`} />}
  </View>;
}
export const Loading = () => { const { c } = useTheme(); return <View style={{ paddingVertical: 64 }}><ActivityIndicator color={c["warm-gray-600"]} accessibilityLabel="Loading" /></View>; };
/** Loading, failed or ready. Data already on screen stays there when a refresh fails. */
export function QueryView<D>({ query, children }: { query: { data: D | undefined; error: Error | null; refetch: () => unknown }; children: (data: D) => ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.error) return <Message testID="load-failed" title="That didn’t load" body={query.error.message} action="Try again" onAction={() => void query.refetch()} />;
  return <Loading />;
}

const styles = StyleSheet.create({
  button: { borderRadius: radius.control, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  card: { borderRadius: radius.card, borderWidth: 1, padding: 16 },
  pill: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 2, alignSelf: "flex-start" },
  input: { borderRadius: radius.control, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 11, fontFamily: fonts.regular, fontSize: 16 },
  notice: { borderRadius: radius.control, padding: 12, flexDirection: "row", gap: 8 },
  center: { alignItems: "center", justifyContent: "center" },
});
