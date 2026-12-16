import type { Recipe } from '@/types/recipe';

export interface MealPlanEntry {
  id: string;
  week_start: string;
  day_of_week: number;
  recipe_id: string | null;
  custom_title: string | null;
  servings: number;
  note: string | null;
  added_by_email: string;
  created_at: string;
  updated_at: string;
}

export interface MealWish {
  id: string;
  week_start: string;
  recipe_id: string;
  user_email: string;
  created_at: string;
}

export interface NewMealPlanEntryInput {
  week_start: string;
  day_of_week: number;
  recipe_id?: string | null;
  custom_title?: string | null;
  servings?: number;
  note?: string | null;
}

export interface WeekDayInfo {
  dayOfWeek: number;
  shortName: string;
  fullName: string;
  dateIso: string;
  dayLabel: string;
  isToday: boolean;
}

export type DinnerSuggestionMode =
  | 'all'
  | 'quick'
  | 'favorites'
  | 'not_recent'
  | 'untried';

export interface WishSummary {
  recipeId: string;
  recipe: Recipe;
  voterEmails: string[];
  voteCount: number;
  latestCreatedAt: string;
}
