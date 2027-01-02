import { useHeaderHeight } from "expo-router/build/react-navigation/elements/index";
import type { Ref } from "react";
import { Platform, ScrollView, type ScrollViewInstance, type ScrollViewProps } from "react-native";

/**
 * The scrolling body of a page with fields, under a stack header. On iOS pages run beneath the header. The system's own
 * inset for it is lost when the keyboard opens or a page scrolls to 0, hiding the first field's label, so this pads instead.
 */
export function FormPage({ ref, ...props }: ScrollViewProps & { ref?: Ref<ScrollViewInstance> }) {
  const header = useHeaderHeight(), top = Platform.OS === "ios" ? header : 0;
  return <ScrollView ref={ref} contentInsetAdjustmentBehavior="never" scrollIndicatorInsets={{ top }} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
    {...props} contentContainerStyle={{ padding: 16, paddingTop: top + 16, gap: 14, paddingBottom: 48 }} />;
}
