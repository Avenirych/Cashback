import "./App.css";
import { lazy, Suspense } from "react";
import { PageLoading, RouteErrorBoundary } from "./components/RouteFeedback";
import ActivityRules from './pages/ActivityRules';
import { BrowserRouter, Routes, Route, useLocation } from "react-router";
import ProductOffers from "./pages/ProductOffers";
import { BonusesProvider } from "./context/BonusesContext";
import { AuthProvider } from "./context/AuthContext";
import {
  LanguageProvider,
  useLang,
} from "./context/LanguageContext";

import SiteSearch from "./components/SiteSearch";
import Header from "./components/Header";
import CookieConsent from "./components/CookieConsent";
import BonusGuard from "./components/BonusGuard";
import ProtectedGuard from "./components/ProtectedGuard";
import ForumGuard from "./components/ForumGuard";
import ForumRules from "./pages/ForumRules";

import FAQ from "./pages/FAQ";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import CookiePolicy from "./pages/CookiePolicy";
import Welcome from "./pages/Welcome";
import NotFound from "./pages/NotFound";
import AboutUs from "./pages/AboutUs";
import Services from "./pages/Services";
import Contacts from "./pages/Contacts";
import TermsAndConditions from "./pages/TermsAndConditions";
import Bonuses from "./pages/Bonuses";
import BonusAds from "./pages/BonusAds";
import BonusResearch from "./pages/BonusResearch";
import ResearchDirection from "./pages/ResearchDirection";
import ReviewEntry from "./pages/ReviewEntry";
import ModerationPolicy from "./pages/ModerationPolicy";
import FunctionalStagingGate,{functionalStagingBuild} from "./components/FunctionalStagingGate";
import Shop from "./pages/Shop";
import PartnerNotConnected from "./pages/PartnerNotConnected";

const ForumRegister = lazy(() => import("./pages/ForumRegister"));
const Profile = lazy(() => import("./pages/Profile"));
const MyActivity = lazy(() => import("./pages/MyActivity"));
const TopicsPage = lazy(() => import("./pages/TopicsPage"));
const Topic = lazy(() => import("./pages/Topic"));
const Login = lazy(() => import("./pages/Login"));
const PasswordRecovery = lazy(() => import("./pages/PasswordRecovery"));
const Register = lazy(() => import("./pages/Register"));
const VerifyEmail = lazy(() => import("./pages/VerifyEmail"));
const ModerationCenter = lazy(() => import("./pages/ModerationCenter"));
const StagingAdminShell = lazy(() => import("./components/admin/AdminShell").then(module => ({ default: module.StagingAdminShell })));
const ReviewHistory = lazy(() => import("./pages/ReviewHistory"));
const Dashboard = lazy(() => import("./pages/Dashboard"));

export function AppRoutes() {
  const { lang, setLang } = useLang();
  const location = useLocation();
  const L = lang.toUpperCase();

  return (
    <>
      <Header />
      <CookieConsent />

      <RouteErrorBoundary resetKey={location.key} lang={lang}>
      <Suspense fallback={<PageLoading lang={lang} />}>
      <Routes>
        <Route path="/forgot-password" element={<PasswordRecovery key="request" mode="request"/>}/>
        <Route path="/reset-password" element={<PasswordRecovery key="confirm" mode="confirm"/>}/>
        <Route path="/activity-limits" element={<ActivityRules/>}/>
        <Route path="/forum/reviews/new" element={<FunctionalStagingGate permission="publication"><ReviewEntry /></FunctionalStagingGate>} />
        <Route path="/forum/reviews/history" element={<ReviewHistory/>}/>
        <Route path="/forum/moderation" element={functionalStagingBuild?<FunctionalStagingGate permission="moderation"><ModerationCenter /></FunctionalStagingGate>:<ModerationPolicy />} />
        <Route path="/admin" element={functionalStagingBuild?<StagingAdminShell key={location.key}/>:<NotFound />} />
        <Route path="/" element={<Welcome lang={L} />} />
        <Route path="/welcome" element={<Welcome lang={L} />} />
        <Route path="/product-offers" element={<ProductOffers />} />

        <Route path="/about" element={<AboutUs lang={lang} />} />
        <Route path="/services" element={<Services lang={lang} />} />
        <Route path="/contacts" element={<Contacts lang={lang} />} />
        <Route path="/privacy" element={<PrivacyPolicy lang={L} />} />
        <Route path="/search" element={<SiteSearch resultsPage />} />
        <Route path="/faq" element={<FAQ lang={L} />} />
        <Route path="/cookies" element={<CookiePolicy />} />
        <Route path="/terms" element={<TermsAndConditions />} />
        <Route path="/forum/rules" element={<ForumRules />} />

        <Route
          path="/login"
          element={<Login lang={L} onLangChange={setLang} />}
        />
        <Route
          path="/register"
          element={<Register lang={L} onLangChange={setLang} />}
        />
        <Route
          path="/verify-email"
          element={<VerifyEmail lang={L} />}
        />

        {/* Открытый просмотр.
            Авторизация проверяется при целевом действии. */}
        <Route path="/shop" element={<Shop lang={L} />} />
        <Route path="/bonuses" element={<Bonuses />} />
        <Route path="/bonuses/ads" element={<BonusAds />} />
        <Route
          path="/bonuses/research"
          element={<BonusResearch />}
        />

        {/* Само участие в исследовании остаётся защищённым.
            BonusGuard сохраняет исходную проверку доступа. */}
        <Route
          path="/bonuses/research/:directionId"
          element={<BonusGuard />}
        >
          <Route index element={<ResearchDirection />} />
        </Route>

        {/* Авторизация и подтверждение почты */}
        <Route element={<ProtectedGuard />}>
          <Route path="/profile" element={<Profile />} />
          <Route path="/my-activity" element={<MyActivity />} />
          <Route
            path="/forum/register"
            element={<FunctionalStagingGate permission="forumRegistration"><ForumRegister /></FunctionalStagingGate>}
          />
          <Route
            path="/dashboard"
            element={<Dashboard lang={L} />}
          />
        </Route>

        {/* Форум: существующая защита без изменений */}
        <Route element={<ForumGuard readOnly />}>
          <Route path="/forum">
            <Route
              index
              element={
                <TopicsPage lang={L} onLangChange={setLang} />
              }
            />
            <Route
              path="topics"
              element={
                <TopicsPage lang={L} onLangChange={setLang} />
              }
            />
            <Route
              path="topics/:id"
              element={<Topic lang={L} onLangChange={setLang} />}
            />
            <Route
              path="topic/:id"
              element={<Topic lang={L} onLangChange={setLang} />}
            />
          </Route>

          <Route
            path="/topic/:id"
            element={<Topic lang={L} onLangChange={setLang} />}
          />
        </Route>

        <Route
          path="/partner-not-connected"
          element={<PartnerNotConnected />}
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
      </RouteErrorBoundary>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
        <AuthProvider>
          <BonusesProvider><AppRoutes /></BonusesProvider>
        </AuthProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}
