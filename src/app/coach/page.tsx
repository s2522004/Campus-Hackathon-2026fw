import { configuredGoalProvider } from "@/lib/ai/planner";
import CoachChat from "./CoachChat";

export const dynamic = "force-dynamic";

export default function CoachPage() {
  return <CoachChat provider={configuredGoalProvider()} />;
}
