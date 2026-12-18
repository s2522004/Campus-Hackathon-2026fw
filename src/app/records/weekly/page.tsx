import { configuredGoalProvider } from "@/lib/ai/planner";
import WeeklyReflection from "./WeeklyReflection";

export const dynamic = "force-dynamic";

export default function WeeklyPage() {
  return <WeeklyReflection provider={configuredGoalProvider()} />;
}
