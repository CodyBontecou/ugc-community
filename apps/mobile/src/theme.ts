import { useColorScheme } from "react-native";

/**
 * The website's design tokens, by the same names as app/globals.css (test/theme.test.mjs fails when they differ).
 * Neutral ground, ink buttons, hairline borders, butter for Featured, Geist Mono everywhere.
 */
export const light = {
  "warm-white": "#F5F5F5", surface: "#FFFFFF", field: "#FFFFFF", "field-line": "#E5E5E5", "field-line-strong": "#D4D4D4",
  "peach-100": "#F5F5F5", "peach-200": "#EDEDED", "butter-soft": "#FFF1D1",
  "warm-gray-400": "#A3A3A3", "warm-gray-500": "#737373", "warm-gray-600": "#5C5C5C", "warm-gray-700": "#404040", "warm-gray-800": "#262626", "warm-gray-900": "#0A0A0A",
  ink: "#171717", "ink-hover": "#404040", "on-ink": "#FAFAFA",
  error: "#B0213F", "error-soft": "#FFF6F8", success: "#1F5A3D", "success-soft": "#EFFAF4",
};
export type Tokens = typeof light;
export const dark: Tokens = {
  "warm-white": "#0A0A0A", surface: "#111111", field: "#0A0A0A", "field-line": "#262626", "field-line-strong": "#3D3D3D",
  "peach-100": "#1A1A1A", "peach-200": "#222222", "butter-soft": "#2B220E",
  "warm-gray-400": "#8F8F8F", "warm-gray-500": "#A1A1A1", "warm-gray-600": "#B4B4B4", "warm-gray-700": "#D4D4D4", "warm-gray-800": "#E5E5E5", "warm-gray-900": "#EDEDED",
  ink: "#EDEDED", "ink-hover": "#CCCCCC", "on-ink": "#0A0A0A",
  error: "#FF8A9B", "error-soft": "#2A1218", success: "#8FE0B5", "success-soft": "#0F2419",
};

/** Badge and pill tones, [background, text], from the site's feed and listing pills. */
const tones = {
  featured: [["#FFE7A3", "#7A3412"], ["#3A2A0E", "#F5B83D"]],
  new: [["#DDF3E6", "#1F5A3D"], ["#12271C", "#6BD19A"]],
  live: [["#E9F8EE", "#0F6B33"], ["#12291D", "#8FE0B5"]],
  waiting: [["#FFF1D1", "#7A3412"], ["#2E2410", "#FCD34D"]],
  closed: [["#F4EFEC", "#625850"], ["#262626", "#B4B4B4"]],
  rejected: [["#FFF0F0", "#C4262F"], ["#2A1517", "#FF8A8F"]],
  refunded: [["#EEF4FF", "#1D4ED8"], ["#15203A", "#93B4FF"]],
} as const;
export type Tone = keyof typeof tones;

export const radius = { control: 8, small: 6, card: 12 };
export function useTheme() {
  const isDark = useColorScheme() === "dark";
  return { isDark, c: isDark ? dark : light, tone: (name: Tone) => tones[name][isDark ? 1 : 0], featuredLine: isDark ? "#3D2F10" : "#F0C96A" };
}
