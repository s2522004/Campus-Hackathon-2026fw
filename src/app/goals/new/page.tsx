import { configuredGoalProvider } from "@/lib/ai/planner";

export const dynamic = "force-dynamic";

import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { GoalPlanWizard } from "@/components/goals/GoalPlanWizard";

export default function NewGoalPage() {
  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          ホームに戻る
        </Link>
      </div>

      <GoalPlanWizard provider={configuredGoalProvider()} />
    </div>
  );
}
