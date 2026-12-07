import { Navigate, Outlet } from "react-router";
import { useAuth } from "../context/AuthContext";
import { useOnboarding } from "../onboarding";

export default function BonusGuard() {
  const { user, loading, isEmailVerificationPending } = useAuth();
  const { eligible } = useOnboarding();

  if (loading) return null;

  // Не авторизован → на регистрацию
  if (!user) return <Navigate to="/register" replace />;

  // Email не подтверждён → на страницу подтверждения
  if (isEmailVerificationPending || !user.email_verified) {
    return <Navigate to="/verify-email" replace />;
  }

  // Не прошёл onboarding → на профиль
  if (!eligible) {
    return <Navigate to="/profile" replace state={{ bonusOnboardingRequired: true }} />;
  }

  return <Outlet />;
}