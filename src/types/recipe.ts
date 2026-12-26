import type { RecipeCategory } from '@/config/family';

export interface RecipeIngredient {
  id: string;
  group_name: string | null;
  quantity: number | null;
  quantity_max: number | null;
  unit: string | null;
  item: string;
  note: string | null;
  original_text?: string | null;
  sort_order: number;
}

export interface RecipeStep {
  id: string;
  step_number: number;
  instruction: string;
  duration_minutes: number | null;
}

export interface Recipe {
  id: string;
  title: string;
  category: RecipeCategory;
  tags: string[];
  servings: number;
  display_servings?: number | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  source_name: string | null;
  source_url: string | null;
  image_url: string | null;
  image_path?: string | null;
  notes: string | null;
  is_global?: boolean;
  origin_recipe_id?: string | null;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecipeDraft {
  title: string;
  category: RecipeCategory;
  tags: string[];
  servings: number;
  display_servings?: number | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  source_name: string | null;
  source_url: string | null;
  image_url: string | null;
  image_path?: string | null;
  imageFile?: Blob | null;
  notes: string | null;
  is_global?: boolean;
  origin_recipe_id?: string | null;
  ingredients: Omit<RecipeIngredient, 'id'>[];
  steps: Omit<RecipeStep, 'id'>[];
}

export interface RecipeUserState {
  recipe_id: string;
  user_email: string;
  rating: number | null;
  tried: boolean;
  personal_note: string | null;
  updated_at: string;
}

export interface CookLogEntry {
  id: string;
  recipe_id: string;
  cooked_by_email: string;
  cooked_at: string;
}

export interface RecipeMetaSummary {
  averageRating: number | null;
  ratingCount: number;
  userStates: Record<string, RecipeUserState>;
  cookLogs: CookLogEntry[];
  lastCookedAt: string | null;
  cookCount: number;
}

export type RecipeSortOption = 'newest' | 'rating' | 'lastCooked' | 'title';
export type TriedFilterOption = 'all' | 'tried' | 'untried';
