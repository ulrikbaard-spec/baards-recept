import { DEFAULT_PANTRY_STAPLES, isPantryStaple } from '@/lib/pantry';
import type { Recipe } from '@/types/recipe';

export interface FridgeRecipeMatch {
  recipe: Recipe;
  matchedItems: string[];
  missingItems: string[];
  matchScore: number;
}

export function parseFridgeInput(raw: string): string[] {
  const tokens = raw
    .split(/[,;\n]+/)
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);
  return [...new Set(tokens)];
}

function ingredientMatchesToken(ingredientName: string, token: string): boolean {
  const ing = ingredientName.toLowerCase();
  const needle = token.toLowerCase();
  if (ing.includes(needle) || needle.includes(ing)) return true;
  // Enkel svensk ordstamsmatchning (t.ex. "morot" <-> "morötter", "tomat" <-> "tomater")
  if (needle.length >= 4 && ing.includes(needle.slice(0, needle.length - 1))) {
    return true;
  }
  return false;
}

export function matchRecipesByFridge(
  recipes: Recipe[],
  fridgeItems: string[],
  pantryStaples: readonly string[] = DEFAULT_PANTRY_STAPLES
): FridgeRecipeMatch[] {
  const normalizedTokens = fridgeItems
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  if (normalizedTokens.length === 0) return [];

  const matches: FridgeRecipeMatch[] = [];

  for (const recipe of recipes) {
    const matchedTokens = new Set<string>();
    const missingItems: string[] = [];

    for (const ing of recipe.ingredients) {
      const hitToken = normalizedTokens.find((token) =>
        ingredientMatchesToken(ing.item, token)
      );
      if (hitToken) {
        matchedTokens.add(hitToken);
      } else if (!isPantryStaple(ing.item, pantryStaples)) {
        missingItems.push(ing.item);
      }
    }

    if (matchedTokens.size > 0) {
      matches.push({
        recipe,
        matchedItems: [...matchedTokens],
        missingItems,
        matchScore: matchedTokens.size / Math.max(1, recipe.ingredients.length),
      });
    }
  }

  return matches.sort((a, b) => {
    if (b.matchedItems.length !== a.matchedItems.length) {
      return b.matchedItems.length - a.matchedItems.length;
    }
    if (a.missingItems.length !== b.missingItems.length) {
      return a.missingItems.length - b.missingItems.length;
    }
    return b.matchScore - a.matchScore;
  });
}
