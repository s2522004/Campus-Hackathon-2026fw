import { configuredGoalProvider } from "@/lib/ai/planner";
import { GoalDetailPage } from "./GoalDetailPage";

export const dynamic = "force-dynamic";

export default function Page() {
  return <GoalDetailPage provider={configuredGoalProvider()} />;
}
