import type { MealPlan, ProfileFormState } from "@/lib/profile-types";

export type AdjustmentResult = {
  eventType: string;
  shortReason: string;
  impactSummary: string;
  adjustmentScope: string;
  adjustmentPrinciple: string;
  adjustmentReason: string;
  updatedBreakfastPlan: string;
  updatedLunchPlan: string;
  updatedDinnerPlan: string;
  updatedSnackPlan: string;
  coachMessage: string;
  source?: string;
  status?: string;
};

export type DashboardSnapshot = {
  profile: ProfileFormState;
  plan: MealPlan | null;
  lastUserEvent: string;
  adjustmentText: string;
  lastAdjustment: AdjustmentResult | null;
  adjustmentCount: number;
  taskStates: boolean[];
  completedMeals: boolean[];
};
