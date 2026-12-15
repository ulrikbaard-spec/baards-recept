import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/AppShell';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { PreferencesProvider } from '@/hooks/usePreferences';
import { GroceryPage } from '@/pages/GroceryPage';
import { ImportPage } from '@/pages/ImportPage';
import { LoginPage } from '@/pages/LoginPage';
import { MorePage } from '@/pages/MorePage';
import { RecipesPage } from '@/pages/RecipesPage';

function ProtectedApp({ children }: { children: React.ReactNode }) {
  const { member, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-[var(--muted)]">
        Laddar Baards recept...
      </div>
    );
  }

  if (!member) {
    return <Navigate to="/logga-in" replace />;
  }

  return <AppShell>{children}</AppShell>;
}

export function App() {
  return (
    <PreferencesProvider>
      <AuthProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL}>
          <Routes>
            <Route path="/logga-in" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <ProtectedApp>
                  <RecipesPage />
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
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </PreferencesProvider>
  );
}

export default App;
