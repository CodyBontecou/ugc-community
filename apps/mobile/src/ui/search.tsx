import { Search } from "lucide-react-native";
import { useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { radius, useTheme } from "../theme";
import { fonts } from ".";

/** A search box that reports what was typed once typing pauses, or at once on return. */
export function SearchBox({ label, placeholder, onSearch, testID }: { label: string; placeholder: string; onSearch: (text: string) => void; testID: string }) {
  const { c } = useTheme(), [text, setText] = useState("");
  useEffect(() => { const timer = setTimeout(() => onSearch(text.trim()), 350); return () => clearTimeout(timer); }, [text, onSearch]);
  return <View style={{ marginHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 8, height: 44, borderRadius: radius.control, borderWidth: 1, borderColor: c["field-line"], backgroundColor: c.surface, paddingHorizontal: 12 }}>
    <Search size={16} color={c["warm-gray-500"]} />
    <TextInput testID={testID} accessibilityLabel={label} value={text} onChangeText={setText} onSubmitEditing={() => onSearch(text.trim())} placeholder={placeholder} placeholderTextColor={c["warm-gray-500"]}
      maxLength={100} returnKeyType="search" autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" style={{ flex: 1, height: 44, fontFamily: fonts.regular, fontSize: 15, color: c["warm-gray-900"] }} />
  </View>;
}
