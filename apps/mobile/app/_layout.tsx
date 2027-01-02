import { GeistMono_400Regular, GeistMono_500Medium, GeistMono_700Bold, useFonts } from "@expo-google-fonts/geist-mono";
import { focusManager, QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { loadSession, queryClient } from "~/api";
import { useTheme } from "~/theme";
import { fonts } from "~/ui";

void SplashScreen.preventAutoHideAsync();

export default function Layout() {
  const { c, isDark } = useTheme(), [ready, setReady] = useState(false);
  const [loaded, fontError] = useFonts({ GeistMono_400Regular, GeistMono_500Medium, GeistMono_700Bold });
  useEffect(() => { void loadSession().finally(() => setReady(true)); }, []);
  // Coming back to the app refreshes what's on screen, like returning to a browser tab.
  useEffect(() => { const watch = AppState.addEventListener("change", state => focusManager.setFocused(state === "active")); return () => watch.remove(); }, []);
  const shown = ready && (loaded || Boolean(fontError));
  useEffect(() => { if (shown) void SplashScreen.hideAsync(); }, [shown]);
  if (!shown) return null;
  const base = isDark ? DarkTheme : DefaultTheme;
  return <QueryClientProvider client={queryClient}>
    <ThemeProvider value={{ ...base, colors: { ...base.colors, background: c["warm-white"], card: c["warm-white"], text: c["warm-gray-900"], border: c["field-line"], primary: c["warm-gray-900"] } }}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerTitleStyle: { fontFamily: fonts.bold, fontSize: 15 }, headerBackButtonDisplayMode: "minimal", headerShadowVisible: false }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="jobs/[id]/index" options={{ title: "Job" }} />
        <Stack.Screen name="jobs/[id]/apply" options={{ title: "Apply" }} />
        <Stack.Screen name="creators/[slug]" options={{ title: "Creator" }} />
        <Stack.Screen name="listings/index" options={{ title: "Your postings" }} />
        <Stack.Screen name="listings/[id]/index" options={{ title: "Listing" }} />
        <Stack.Screen name="listings/[id]/applicants" options={{ title: "Applicants" }} />
        <Stack.Screen name="saved" options={{ title: "Saved jobs" }} />
        <Stack.Screen name="profile" options={{ title: "Creator profile" }} />
        <Stack.Screen name="profile-look" options={{ title: "Photo and color" }} />
        <Stack.Screen name="portfolio" options={{ title: "Portfolio" }} />
        <Stack.Screen name="rates" options={{ title: "Starting rates" }} />
        <Stack.Screen name="post-job" options={{ title: "Post a job" }} />
        <Stack.Screen name="sign-in" options={{ headerShown: false, presentation: "modal" }} />
      </Stack>
    </ThemeProvider>
  </QueryClientProvider>;
}
