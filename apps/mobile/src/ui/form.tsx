import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Check } from "lucide-react-native";
import { Platform, Pressable, View } from "react-native";
import type { ReactNode } from "react";
import { radius, useTheme } from "../theme";
import { Button, Muted, T } from ".";

/** A label over any control, with its hint or error. */
export function Group({ label, optional, hint, error, children, testID }: { label: string; optional?: string | boolean; hint?: string; error?: string; children: ReactNode; testID?: string }) {
  return <View testID={testID} style={{ gap: 8 }}>
    <T size={13} weight="medium">{label}{optional ? <T size={13} color="warm-gray-500"> ({optional === true ? "optional" : optional})</T> : null}</T>
    {children}
    {error ? <T size={12} color="error" accessibilityLiveRegion="polite">{error}</T> : hint ? <Muted size={12}>{hint}</Muted> : null}
  </View>;
}

/** Wrapping pills: pick one, or several with `multiple`. */
export function Chips<V extends string>({ options, value, onChange, multiple, testID }: { options: readonly (readonly [V, string])[]; value: readonly string[]; onChange: (value: V[]) => void; multiple?: boolean; testID: string }) {
  const { c } = useTheme();
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{options.map(([key, label]) => {
    const on = value.includes(key);
    return <Pressable key={key} testID={`${testID}-${key}`} accessibilityRole={multiple ? "checkbox" : "radio"} accessibilityLabel={label} accessibilityState={{ checked: on, selected: on }}
      onPress={() => onChange(multiple ? (on ? value.filter(item => item !== key) : [...value, key]) as V[] : [key])}
      style={{ minHeight: 40, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, backgroundColor: on ? c["peach-200"] : c.surface, borderColor: on ? c["warm-gray-900"] : c["field-line"] }}>
      {on && multiple && <Check size={14} color={c["warm-gray-900"]} />}<T size={13} weight={on ? "medium" : "regular"}>{label}</T>
    </Pressable>;
  })}</View>;
}

/** Full-width choices with a line of explanation each. */
export function Cards<V extends string>({ options, value, onChange, testID }: { options: readonly (readonly [V, string, string?])[]; value: string; onChange: (value: V) => void; testID: string }) {
  const { c } = useTheme();
  return <View style={{ gap: 8 }}>{options.map(([key, label, detail]) => {
    const on = value === key;
    return <Pressable key={key} testID={`${testID}-${key}`} accessibilityRole="radio" accessibilityLabel={detail ? `${label}. ${detail}` : label} accessibilityState={{ checked: on, selected: on }} onPress={() => onChange(key)}
      style={{ flexDirection: "row", gap: 12, alignItems: "flex-start", borderRadius: radius.control, borderWidth: 1, padding: 12, backgroundColor: c.surface, borderColor: on ? c["warm-gray-900"] : c["field-line"] }}>
      <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: on ? 5 : 1, borderColor: on ? c["warm-gray-900"] : c["field-line-strong"], marginTop: 2 }} />
      <View style={{ flex: 1 }}><T weight="medium">{label}</T>{detail ? <Muted size={12}>{detail}</Muted> : null}</View>
    </Pressable>;
  })}</View>;
}

const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
/** A calendar date as YYYY-MM-DD, through the platform's own picker. */
export function DateField({ value, onChange, testID }: { value: string; onChange: (value: string) => void; testID: string }) {
  const { isDark } = useTheme(), date = value ? new Date(`${value}T12:00:00`) : new Date(), change = (_: unknown, next?: Date) => { if (next) onChange(iso(next)); };
  if (Platform.OS === "ios") return <View style={{ alignItems: "flex-start" }}><DateTimePicker testID={testID} mode="date" display="compact" value={date} minimumDate={new Date()} themeVariant={isDark ? "dark" : "light"} onValueChange={change} /></View>;
  return <Button testID={testID} title={date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })} onPress={() => DateTimePickerAndroid.open({ mode: "date", value: date, minimumDate: new Date(), onValueChange: change })} />;
}

/**
 * One photo from the library, cropped to the middle and scaled to the size the site stores, as the form field "file".
 * Null when the person cancels.
 */
export async function pickImage({ width, height }: { width: number; height: number }) {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, allowsEditing: width === height, aspect: [width, height] });
  const asset = picked.canceled ? null : picked.assets[0];
  if (!asset) return null;
  const scale = Math.min(asset.width / width, asset.height / height), crop = { width: Math.floor(width * scale), height: Math.floor(height * scale) };
  const context = ImageManipulator.manipulate(asset.uri).crop({ ...crop, originX: Math.floor((asset.width - crop.width) / 2), originY: Math.floor((asset.height - crop.height) / 2) });
  if (scale > 1) context.resize({ width, height });
  // PNG keeps a logo's transparency; photos are much smaller as JPEG.
  const png = asset.mimeType === "image/png" && width === height, format = png ? SaveFormat.PNG : SaveFormat.JPEG;
  const made = await (await context.renderAsync()).saveAsync({ format, compress: png ? 1 : 0.85 });
  const form = new FormData();
  form.append("file", { uri: made.uri, name: png ? "image.png" : "image.jpg", type: png ? "image/png" : "image/jpeg" } as unknown as Blob);
  return form;
}
