import { Stack } from "expo-router";
import { navOptionsForKit } from "@/theme/home-kits";
import { useAppKit } from "@/components/theme-provider";

export default function AuthLayout() {
  const kit = useAppKit();
  return (
    <Stack screenOptions={navOptionsForKit(kit)}>
      <Stack.Screen name="callback" options={{ title: "로그인" }} />
    </Stack>
  );
}
