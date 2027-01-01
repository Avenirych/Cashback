import { BACKEND_URL, backendFetch } from "../backend";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../context/AuthContext";
import { useLang } from "../context/LanguageContext";
import {
  WiseForm,
  validateWiseForm,
  useOnboarding,
  saveCredentials,
  enrollInProgram,
  validUserId,
  getOnboardingMessages,
} from "../onboarding";
import MarketingPreferencesPanel from "../components/MarketingPreferencesPanel";
import PasswordRecovery from "./PasswordRecovery";
import WiseAccountNotice from "../components/WiseAccountNotice";
import { validateEmail } from "../utils/emailValidator";
import "./Profile.css";
import profileContent from "../content/profilePresentation.json";
import ProfileEditor, {SyntheticProfileProvider} from "../components/ProfileEditor";

const PROFILE_URL = `${BACKEND_URL}/auth/profile`;

type ProfileLang = "en" | "ru" | "de" | "fr";

interface ProfileMessages {
  title: string;
  loading: string;
  guestTitle: string;
  guestText: string;
  login: string;
  register: string;
  name: string;
  email: string;
  balance: string;
  notSpecified: string;
  demoNotice: string;
  home: string;
  shop: string;
  avatarAlt: string;
  wiseCredentials: string;
  fullName: string;
  currency: string;
  accountType: string;
  wiseEmail: string;
  selectOption: string;
  personal: string;
  business: string;
  saveCredentials: string;
  enroll: string;
  credentialsSaved: string;
  enrolled: string;
  enrollmentDate: string;
  required: string;
  invalidEmail: string;
  storageError: string;
  wiseNotice: string;
}

export const messages: Record<ProfileLang, ProfileMessages> = {
  en: {
    title: "User profile",
    loading: "Loading profile...",
    guestTitle: "You are not logged in",
    guestText: "Log in or register to see your profile.",
    login: "Log in",
    register: "Register",
    name: "Name",
    email: "Email",
    balance: "Balance",
    notSpecified: "Not specified",
    demoNotice:
      "Demo mode: the balance is shown for development and testing only. No real payments or partner payouts are made.",
    home: "Home",
    shop: "Shop",
    avatarAlt: "User avatar",
    wiseCredentials: "Wise Business credentials",
    fullName: "Full Name",
    currency: "Currency",
    accountType: "Account Type",
    wiseEmail: "Wise Account Email",
    selectOption: "Select an option",
    personal: "Personal",
    business: "Business",
    saveCredentials: "Save Credentials",
    enroll: "Enroll in Program",
    credentialsSaved: "Credentials saved",
    enrolled: "You are enrolled",
    enrollmentDate: "Enrollment date",
    required: "All fields required",
    invalidEmail: "Invalid email format",
    storageError: "Unable to save in this browser. Please try again.",
    wiseNotice:
      "Development mode: partner services and real payments are not connected. Wise credentials are stored only in this browser and are not sent to any service.",
  },
  ru: {
    title: "Профиль пользователя",
    loading: "Загрузка профиля...",
    guestTitle: "Вы не вошли в систему",
    guestText: "Войдите или зарегистрируйтесь, чтобы увидеть свой профиль.",
    login: "Войти",
    register: "Зарегистрироваться",
    name: "Имя",
    email: "Email",
    balance: "Баланс",
    notSpecified: "Не указано",
    demoNotice:
      "Демо-режим: баланс показан только для разработки и тестирования. Реальные платежи и выплаты партнёров не выполняются.",
    home: "Главная",
    shop: "Магазин",
    avatarAlt: "Аватар пользователя",
    wiseCredentials: "Реквизиты Wise Business",
    fullName: "ФИО",
    currency: "Валюта",
    accountType: "Тип аккаунта",
    wiseEmail: "Email аккаунта Wise",
    selectOption: "Выберите вариант",
    personal: "Личный",
    business: "Бизнес",
    saveCredentials: "Сохранить реквизиты",
    enroll: "Присоединиться к программе",
    credentialsSaved: "Реквизиты сохранены",
    enrolled: "Вы участник программы",
    enrollmentDate: "Дата присоединения",
    required: "Все поля обязательны",
    invalidEmail: "Неверный формат email",
    storageError: "Не удалось сохранить данные в браузере. Попробуйте ещё раз.",
    wiseNotice:
      "Режим разработки: партнёрские сервисы и реальные платежи не подключены. Реквизиты Wise хранятся только в этом браузере и не отправляются ни в один сервис.",
  },
  de: {
    title: "Benutzerprofil",
    loading: "Profil wird geladen...",
    guestTitle: "Sie sind nicht angemeldet",
    guestText: "Melden Sie sich an oder registrieren Sie sich, um Ihr Profil zu sehen.",
    login: "Anmelden",
    register: "Registrieren",
    name: "Name",
    email: "E-Mail",
    balance: "Guthaben",
    notSpecified: "Nicht angegeben",
    demoNotice:
      "Demo-Modus: Das Guthaben wird nur zu Entwicklungs- und Testzwecken angezeigt. Es erfolgen keine echten Zahlungen oder Partnerauszahlungen.",
    home: "Startseite",
    shop: "Shop",
    avatarAlt: "Benutzeravatar",
    wiseCredentials: "Wise-Business-Kontodaten",
    fullName: "Vollständiger Name",
    currency: "Währung",
    accountType: "Kontotyp",
    wiseEmail: "E-Mail des Wise-Kontos",
    selectOption: "Option auswählen",
    personal: "Privat",
    business: "Geschäftlich",
    saveCredentials: "Kontodaten speichern",
    enroll: "Am Programm teilnehmen",
    credentialsSaved: "Kontodaten gespeichert",
    enrolled: "Sie nehmen am Programm teil",
    enrollmentDate: "Teilnahmedatum",
    required: "Alle Felder sind erforderlich",
    invalidEmail: "Ungültiges E-Mail-Format",
    storageError:
      "Speichern im Browser nicht möglich. Bitte versuchen Sie es erneut.",
    wiseNotice:
      "Entwicklungsmodus: Partnerdienste und echte Zahlungen sind nicht verbunden. Wise-Kontodaten werden nur in diesem Browser gespeichert und an keinen Dienst gesendet.",
  },
  fr: {
    title: "Profil utilisateur",
    loading: "Chargement du profil...",
    guestTitle: "Vous n'êtes pas connecté",
    guestText: "Connectez-vous ou inscrivez-vous pour voir votre profil.",
    login: "Se connecter",
    register: "S'inscrire",
    name: "Nom",
    email: "E-mail",
    balance: "Solde",
    notSpecified: "Non renseigné",
    demoNotice:
      "Mode démo : le solde est affiché uniquement pour le développement et les tests. Aucun paiement réel ni versement de partenaire n'est effectué.",
    home: "Accueil",
    shop: "Boutique",
    avatarAlt: "Avatar de l'utilisateur",
    wiseCredentials: "Coordonnées Wise Business",
    fullName: "Nom complet",
    currency: "Devise",
    accountType: "Type de compte",
    wiseEmail: "E-mail du compte Wise",
    selectOption: "Sélectionnez une option",
    personal: "Personnel",
    business: "Professionnel",
    saveCredentials: "Enregistrer les coordonnées",
    enroll: "Rejoindre le programme",
    credentialsSaved: "Coordonnées enregistrées",
    enrolled: "Vous êtes inscrit",
    enrollmentDate: "Date d'inscription",
    required: "Tous les champs sont obligatoires",
    invalidEmail: "Format d'e-mail invalide",
    storageError:
      "Impossible d'enregistrer dans ce navigateur. Veuillez réessayer.",
    wiseNotice:
      "Mode développement : les services partenaires et les paiements réels ne sont pas connectés. Les coordonnées Wise sont conservées uniquement dans ce navigateur et ne sont envoyées à aucun service.",
  },
};

export function getMessages(lang: string | undefined): ProfileMessages {
  const key = (lang || "en").toLowerCase() as ProfileLang;
  return messages[key] || messages.en;
}

export function formatBalance(value: unknown): string {
  const num =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
      ? Number(value)
      : 0;

  return (Number.isFinite(num) ? num : 0).toFixed(2);
}

interface ProfileData {
  email?: string;
  name?: string;
  firstName?: string | null;
  lastName?: string | null;
  phone_e164?: string | null;
  avatar_url?: string | null;
  balance?: unknown;
}

type WiseErrors = Partial<
  Record<keyof WiseForm, "required" | "invalidEmail">
>;

function getWiseErrors(form: WiseForm): WiseErrors {
  const errors: WiseErrors = { ...validateWiseForm(form) };

  for (const field of ["email", "wiseEmail"] as const) {
    if (!form[field].trim()) {
      errors[field] = "required";
    } else if (!validateEmail(form[field]).valid) {
      errors[field] = "invalidEmail";
    }
  }

  return errors;
}

function WiseEnrollment({
  userId,
  lang,
}: {
  userId: number;
  lang: string;
}) {
  const t = getMessages(lang);
  const {
    form,
    credentialsSaved: isFormFilled,
    enrolledAt,
  } = useOnboarding();

  const savedForm = JSON.stringify(form);
  const [formData, setFormData] = useState<WiseForm>(form);
  const [showErrors, setShowErrors] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);

  useEffect(() => {
    setFormData(JSON.parse(savedForm) as WiseForm);
    setShowErrors(false);
    setStorageFailed(false);
  }, [savedForm]);

  const errors = getWiseErrors(formData);
  const isFormValid = Object.keys(errors).length === 0;
  const readonly = isFormFilled;

  function handleSaveCredentials(event: React.FormEvent) {
    event.preventDefault();
    setShowErrors(true);

    const currentErrors = getWiseErrors(formData);

    if (
      readonly ||
      !validUserId(userId) ||
      Object.keys(currentErrors).length > 0
    ) {
      return;
    }

    try {
      saveCredentials(userId, formData);
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  }

  function handleEnroll() {
    const savedErrors = getWiseErrors(form);

    if (
      !validUserId(userId) ||
      !isFormFilled ||
      Object.keys(savedErrors).length > 0 ||
      enrolledAt
    ) {
      return;
    }

    try {
      enrollInProgram(userId);
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  }

  function updateField(field: keyof WiseForm, value: string) {
    setFormData((previous) => ({
      ...previous,
      [field]: value,
    }));
    setShowErrors(true);
    setStorageFailed(false);
  }

  function fieldError(field: keyof WiseForm) {
    const error = showErrors && !readonly ? errors[field] : undefined;

    if (!error) return null;

    return (
      <p
        id={`wise-${field}-error`}
        role="alert"
        style={{
          color: "#b42318",
          fontSize: "13px",
          margin: "6px 0 12px",
        }}
      >
        {t[error]}
      </p>
    );
  }

  function fieldProps(field: keyof WiseForm) {
    const invalid: boolean = Boolean(
      showErrors && !readonly && errors[field]
    );

    return {
      id: `wise-${field}`,
      name: field,
      value: formData[field],
      required: true,
      "aria-invalid": invalid,
      "aria-describedby": invalid
        ? `wise-${field}-error`
        : undefined,
      onBlur: () => setShowErrors(true),
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
      ) => updateField(field, event.target.value),
    };
  }

  const canEnroll =
    validUserId(userId) &&
    isFormFilled &&
    Object.keys(getWiseErrors(form)).length === 0;

  return (
    <section aria-label={t.wiseCredentials}>
      <form onSubmit={handleSaveCredentials} noValidate aria-label={t.wiseCredentials}>
        <fieldset>
          <legend>{t.wiseCredentials}</legend>

          {(["fullName", "email", "wiseEmail"] as const).map((field) => (
            <div key={field}>
              <label htmlFor={`wise-${field}`}>{t[field]}</label>

              <input
                {...fieldProps(field)}
                type={field === "fullName" ? "text" : "email"}
                readOnly={readonly}
              />

              {fieldError(field)}
            </div>
          ))}

          <div>
            <label htmlFor="wise-currency">{t.currency}</label>

            <select {...fieldProps("currency")} disabled={readonly}>
              <option value="">{t.selectOption}</option>

              {["EUR", "GBP", "USD"].map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </select>

            {fieldError("currency")}
          </div>

          <div>
            <label htmlFor="wise-accountType">{t.accountType}</label>

            <select {...fieldProps("accountType")} disabled={readonly}>
              <option value="">{t.selectOption}</option>
              <option value="Personal">{t.personal}</option>
              <option value="Business">{t.business}</option>
            </select>

            {fieldError("accountType")}
          </div>
        </fieldset>

        {!readonly && (
          <button
            type="submit"
            disabled={!isFormValid || !validUserId(userId)}
          >
            {t.saveCredentials}
          </button>
        )}
      </form>

      {storageFailed && <p role="alert">{t.storageError}</p>}

      {enrolledAt ? (
        <p role="status">
          {t.enrolled}. {t.enrollmentDate}:{" "}
          <time dateTime={enrolledAt}>
            {new Date(enrolledAt).toLocaleDateString(
              getMessages(lang) === messages.en ? "en" : lang
            )}
          </time>
        </p>
      ) : (
        <>
          {isFormFilled && (
            <p role="status">{t.credentialsSaved}</p>
          )}

          <button
            type="button"
            onClick={handleEnroll}
            disabled={!canEnroll}
          >
            {t.enroll}
          </button>
        </>
      )}

      <p>{t.wiseNotice}</p>
    </section>
  );
}

export default function Profile({editorProvider}: {editorProvider?: SyntheticProfileProvider} = {}) {
  const { user, loading, token, forumUser } = useAuth();
  const { lang } = useLang();
  const t = getMessages(lang);

  const userId = user?.id;
  const identity = useRef({userId, token});
  identity.current = {userId, token};
  type ReadState = { token: string; userId: number; status: "loading" | "success" | "error"; data: ProfileData | null };
  const [read, setRead] = useState<ReadState | null>(null);
  const active = useRef<AbortController | null>(null);
  const requestProfile = useCallback(() => {
    if (!token || userId === undefined || loading || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setRead(previous => ({token, userId, status: "loading", data: previous?.token === token && previous.userId === userId ? previous.data : null}));
    void backendFetch(PROFILE_URL, {
      headers: { Authorization: "Bearer " + token },
      signal: controller.signal,
    })
      .then(async response => {
        if (!response.ok) throw new Error("PROFILE_UNAVAILABLE");
        const data: unknown = await response.json();
        if (!data || typeof data !== "object" || (data as {id?: unknown}).id !== userId) throw new Error("PROFILE_UNAVAILABLE");
        if (!controller.signal.aborted && active.current === controller) setRead({token, userId, status: "success", data: data as ProfileData});
      })
      .catch(() => {
        if (!controller.signal.aborted && active.current === controller) setRead(previous => ({token, userId, status: "error", data: previous?.token === token && previous.userId === userId ? previous.data : null}));
      }).finally(() => { if (active.current === controller) active.current = null; });
  }, [token, userId, loading]);
  useEffect(() => {
    requestProfile();
    return () => { active.current?.abort(); active.current = null; };
  }, [requestProfile]);
  const currentRead = read && read.token === token && read.userId === userId ? read : null;
  const freshProfile = currentRead?.data || null;
  const readStatus = currentRead?.status || (token ? "loading" : "idle");
  const reliabilityCopy = {
    en: {loading: "Updating your profile…", error: "We could not update your profile. Please try again.", stale: "Saved profile data is shown and may be out of date.", retry: "Retry"},
    ru: {loading: "Обновляем данные профиля…", error: "Не удалось обновить профиль. Попробуйте ещё раз.", stale: "Показаны сохранённые данные профиля: они могут быть устаревшими.", retry: "Повторить"},
    de: {loading: "Profil wird aktualisiert…", error: "Das Profil konnte nicht aktualisiert werden. Bitte versuchen Sie es erneut.", stale: "Gespeicherte Profildaten werden angezeigt und sind möglicherweise veraltet.", retry: "Erneut versuchen"},
    fr: {loading: "Actualisation du profil…", error: "Impossible d’actualiser le profil. Veuillez réessayer.", stale: "Les données enregistrées du profil sont affichées et peuvent être obsolètes.", retry: "Réessayer"},
  };
  const reliability = reliabilityCopy[lang.toLowerCase() as ProfileLang] || reliabilityCopy.en;

  if (loading) {
    return (
      <main className="profile-container">
        <p role="status" aria-live="polite">
          {t.loading}
        </p>
      </main>
    );
  }

  if (!user) {
    return (
      <main
        className="profile-container"
        aria-labelledby="profile-guest-title"
      >
        <h1 id="profile-guest-title">{t.guestTitle}</h1>
        <p>{t.guestText}</p>

        <nav className="profile-links" aria-label={t.title}>
          <Link to="/login">{t.login}</Link>
          <Link to="/register">{t.register}</Link>
        </nav>
      </main>
    );
  }

  const profile: ProfileData = {
    ...user,
    ...(freshProfile || {}),
  };

  const copy = profileContent[lang.toLowerCase() as keyof typeof profileContent] || profileContent.en;
  const paragraphs = (items: string[]) => items.map(text => <p key={text}>{text}</p>);
  const hasBalance = (typeof profile.balance === "number" || (typeof profile.balance === "string" && profile.balance.trim() !== "")) && Number.isFinite(Number(profile.balance));
  const demoEnabled = process.env.REACT_APP_DEMO_ONLY === "true";

  return (
    <main className="profile-container" aria-labelledby="profile-title">
      <header className="profile-intro">
        <h1 id="profile-title">{t.title}</h1>
        {paragraphs(copy.upper)}
      </header>

      <div aria-busy={readStatus === "loading"}>
        {readStatus === "loading" && <p role="status">{reliability.loading}</p>}
        {readStatus === "error" && <p role="alert">{reliability.error}</p>}
        {readStatus !== "success" && <p>{reliability.stale}</p>}
        {readStatus !== "success" && <button type="button" onClick={requestProfile} disabled={readStatus === "loading" || !token}>{reliability.retry}</button>}
      </div>

      <section className="profile-section" id="profile-personal" aria-labelledby="profile-personal-title">
        <h2 id="profile-personal-title">{copy.personal}</h2>
        <div className="profile-card">
          <dl className="profile-details">
            <div className="profile-row"><dt>{t.name}</dt><dd data-testid="profile-name">{profile.firstName || profile.name || t.notSpecified}</dd></div>
            <div className="profile-row"><dt>{copy.surname}</dt><dd>{profile.lastName || t.notSpecified}</dd></div>
            <div className="profile-row"><dt>{copy.phone}</dt><dd>{profile.phone_e164 || t.notSpecified}</dd></div>
            <div className="profile-row"><dt>{t.email}</dt><dd data-testid="profile-email">{profile.email || t.notSpecified}</dd></div>
          </dl>
        </div>
        <ProfileEditor userId={user.id} token={token} name={profile.name || ""} lang={lang}
          avatar={forumUser?.user_id === user.id ? forumUser.avatar_url || profile.avatar_url : profile.avatar_url}
          provider={editorProvider} onNameSaved={name => {
            if (identity.current.userId !== userId || identity.current.token !== token) return;
            active.current?.abort(); active.current = null;
            setRead(previous => ({token, userId, status: previous?.status === "success" ? "success" : "error",
              data: {...(previous?.token === token && previous.userId === userId ? previous.data : {}), name}}));
          }}/>
      </section>

      <section className="profile-section" id="profile-security" aria-labelledby="profile-security-title">
        <h2 id="profile-security-title">{copy.security}</h2>
        <p data-testid="login-history-unavailable">{copy.historyUnavailable}</p>
        <p>{copy.securityText}</p>
        <PasswordRecovery key={user?.id} mode="change"/>
        <a href="mailto:support@cashbackplus.uk">{copy.support}</a>
      </section>

      <section className="profile-section" id="profile-marketing" aria-labelledby="profile-marketing-title">
        <h2 id="profile-marketing-title">{copy.marketing}</h2>
        {paragraphs(copy.marketingText)}
        <MarketingPreferencesPanel key={user.id} lang={lang} embedded hasPhone={Boolean(freshProfile?.phone_e164 || user.phone_e164)} />
      </section>

      <section className="profile-section" id="profile-partners" aria-labelledby="profile-partners-title">
        <h2 id="profile-partners-title">{copy.partner}</h2>
        {paragraphs(copy.partnerText)}<p>{copy.partnerNote}</p>
        <div className="profile-links"><Link to="/privacy#privacySection6">{copy.privacy}</Link><a href="#profile-marketing">{copy.manageMarketing}</a></div>
      </section>

      <section className="profile-section" id="profile-rewards" aria-labelledby="profile-rewards-title">
        <h2 id="profile-rewards-title">{copy.rewards}</h2>
        <p className="profile-reward-amount"><span>{t.balance}</span>: <strong data-testid="profile-balance">{hasBalance ? formatBalance(profile.balance) : copy.balanceUnavailable}</strong></p>
        <p>{copy.rewardNote}</p>
        <details className="profile-program">
          <summary>{copy.program}</summary>
          <p>{getOnboardingMessages(lang).explanation}</p>
          <WiseAccountNotice lang={lang} />
          <WiseEnrollment key={user.id} userId={user.id} lang={lang} />
        </details>
      </section>

      <section className="profile-section" id="profile-tax" aria-labelledby="profile-tax-title">
        <h2 id="profile-tax-title">{copy.tax}</h2>
        {paragraphs(copy.taxText)}<p>{copy.taxUnavailable}</p>
      </section>

      <section className="profile-section" id="profile-deletion" aria-labelledby="profile-deletion-title">
        <h2 id="profile-deletion-title">{copy.deletion}</h2>
        <p>{copy.deleteText}</p><p>{copy.deleteHelp}</p>
        <div className="profile-links"><a href="mailto:privacy@cashbackplus.uk">{copy.deleteRequest}</a><Link to="/privacy">{copy.privacy}</Link></div>
      </section>

      {demoEnabled && <section className="profile-section profile-demo-notice" id="profile-demo" aria-labelledby="profile-demo-title">
        <h2 id="profile-demo-title">{copy.demo}</h2>
        <div role="note">{paragraphs(copy.demoText)}</div>
      </section>}

      <nav className="profile-links" aria-label={t.title}><Link to="/">{t.home}</Link><Link to="/shop">{t.shop}</Link></nav>
    </main>
  );
}
