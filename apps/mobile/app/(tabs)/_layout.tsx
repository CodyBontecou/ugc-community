import { Tabs } from "expo-router";
import { Briefcase, LayoutDashboard, UserRound, Users } from "lucide-react-native";
import { useTheme } from "~/theme";
import { fonts } from "~/ui";

const icon = (Icon: typeof Users) => function TabIcon({ color }: { color: unknown }) { return <Icon size={22} color={color as string} />; };
export default function TabLayout() {
  const { c } = useTheme();
  return <Tabs screenOptions={{
    headerTitleStyle: { fontFamily: fonts.bold, fontSize: 17 }, headerTitleAlign: "left", headerShadowVisible: false,
    tabBarActiveTintColor: c["warm-gray-900"], tabBarInactiveTintColor: c["warm-gray-500"], tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 10 },
    tabBarStyle: { backgroundColor: c.surface, borderTopColor: c["field-line"] },
  }}>
    <Tabs.Screen name="index" options={{ title: "ugc.community", tabBarLabel: "Jobs", tabBarButtonTestID: "tab-jobs", tabBarIcon: icon(Briefcase) }} />
    <Tabs.Screen name="creators" options={{ title: "Creators", tabBarButtonTestID: "tab-creators", tabBarIcon: icon(Users) }} />
    <Tabs.Screen name="dashboard" options={{ title: "Dashboard", tabBarButtonTestID: "tab-dashboard", tabBarIcon: icon(LayoutDashboard) }} />
    <Tabs.Screen name="account" options={{ title: "Account", tabBarButtonTestID: "tab-account", tabBarIcon: icon(UserRound) }} />
  </Tabs>;
}
