import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from '@/components/AppShell';
import { ForcePasswordChangeScreen } from '@/components/ForcePasswordChangeScreen';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { CollectionsProvider } from '@/hooks/useCollections';
import { HouseholdsProvider } from '@/hooks/useHouseholds';
import { MealPlanProvider } from '@/hooks/useMealPlan';
import { PreferencesProvider } from '@/hooks/usePreferences';
import { RecipesProvider } from '@/hooks/useRecipes';
import { ShoppingListProvider } from '@/hooks/useShoppingList';
import { RETURN_TO_STORAGE_KEY, sanitizeReturnTo } from '@/lib/navigation';
import { AcceptInvitePage } from '@/pages/AcceptInvitePage';
import { AdminPage } from '@/pages/AdminPage';
import { GlobalRecipePage } from '@/pages/GlobalRecipePage';
import { GroceryPage } from '@/pages/GroceryPage';
import { ImportPage } from '@/pages/ImportPage';
import { LoginPage } from '@/pages/LoginPage';
import { MealPlanPage } from '@/pages/MealPlanPage';
import { MorePage } from '@/pages/MorePage';
import { RecipeDetailPage } from '@/pages/RecipeDetailPage';
import { RecipeEditPage } from '@/pages/RecipeEditPage';
import { RecipesPage } from '@/pages/RecipesPage';
import { ResetPasswordPage } from '@/pages/ResetPasswordPage';
import { SharedRecipePage } from '@/pages/SharedRecipePage';

function ProtectedApp({ children }: { children: React.ReactNode }) {
  const { member, loading, isLiveSupabase, mustChangePassword } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-[var(--muted)]">
        Laddar Baards recept...
      </div>
    );
  }

  if (!member) {
    const requested = sanitizeReturnTo(
      `${location.pathname}${location.search}${location.hash}`
    );
    if (requested !== '/') {
      try {
        window.sessionStorage.setItem(RETURN_TO_STORAGE_KEY, requested);
      } catch {
        // Ignorera lagringsfel
      }
      return (
        <Navigate
          to={`/logga-in?returnTo=${encodeURIComponent(requested)}`}
          replace
        />
      );
    }
    return <Navigate to="/logga-in" replace />;
  }

  if (isLiveSupabase && mustChangePassword) {
    return <ForcePasswordChangeScreen />;
  }

  return <AppShell>{children}</AppShell>;
}

export function App() {
  return (
    <PreferencesProvider>
      <AuthProvider>
        <HouseholdsProvider>
          <RecipesProvider>
            <CollectionsProvider>
              <ShoppingListProvider>
              <MealPlanProvider>
                <BrowserRouter basename={import.meta.env.BASE_URL}>
            <Routes>
              <Route path="/logga-in" element={<LoginPage />} />
              <Route path="/bjud-in/:token" element={<AcceptInvitePage />} />
              <Route path="/delat/:token" element={<SharedRecipePage />} />
              <Route path="/aterstall-losenord" element={<ResetPasswordPage />} />
              <Route
                path="/"
                element={
                  <ProtectedApp>
                    <RecipesPage />
                  </ProtectedApp>
                }
              />
              <Route
                path="/recept/nytt"
                element={
                  <ProtectedApp>
                    <RecipeEditPage />
                  </ProtectedApp>
                }
              />
              <Route
                path="/recept/:id/redigera"
                element={
                  <ProtectedApp>
                    <RecipeEditPage />
                  </ProtectedApp>
                }
              />
              <Route
                path="/recept/:id"
                element={
                  <ProtectedApp>
                    <RecipeDetailPage />
                  </ProtectedApp>
                }
              />
              <Route
                path="/globalt/:id"
                element={
                  <ProtectedApp>
                    <GlobalRecipePage />
                  </ProtectedApp>
                }
              />
              <Route
                path="/importera/granska"
                element={
                  <ProtectedApp>
                    <RecipeEditPage />
                  </ProtectedApp>
                }
              />
              <Route
                path="/importera"
                element={
                  <ProtectedApp>
                    <ImportPage />
                  </ProtectedApp>
                }
              />
              <Route
                path="/veckomeny"
                element={
                  <ProtectedApp>
                    <MealPlanPage />
                  </ProtectedApp>
                }
              />
              <Route
                path="/inkopslista"
                element={
                  <ProtectedApp>
                    <GroceryPage />
                  </ProtectedApp>
                }
              />
              <Route
                path="/mer"
                element={
                  <ProtectedApp>
                    <MorePage />
                  </ProtectedApp>
                }
              />
              <Route
                path="/admin"
                element={
                  <ProtectedApp>
                    <AdminPage />
                  </ProtectedApp>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
              </MealPlanProvider>
            </ShoppingListProvider>
            </CollectionsProvider>
          </RecipesProvider>
        </HouseholdsProvider>
      </AuthProvider>
    </PreferencesProvider>
  );
}

export default App;
