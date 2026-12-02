import React from "react";

const messages = {
  en: {
    loading: "Loading page...",
    error: "Unable to load the page",
    description: "Check your internet connection. You can reload the page or continue navigating the site.",
    reload: "Reload page",
  },
  ru: {
    loading: "Загрузка страницы...",
    error: "Не удалось загрузить страницу",
    description: "Проверьте подключение к интернету. Вы можете обновить страницу или продолжить навигацию по сайту.",
    reload: "Обновить страницу",
  },
  de: {
    loading: "Seite wird geladen...",
    error: "Die Seite konnte nicht geladen werden",
    description: "Prüfen Sie Ihre Internetverbindung. Sie können die Seite neu laden oder auf der Website weiter navigieren.",
    reload: "Seite neu laden",
  },
  fr: {
    loading: "Chargement de la page...",
    error: "Impossible de charger la page",
    description: "Vérifiez votre connexion Internet. Vous pouvez recharger la page ou poursuivre votre navigation.",
    reload: "Recharger la page",
  },
};

function getMessages(lang: string) {
  const normalized = lang.toLowerCase();
  switch (normalized) {
    case "ru": return messages.ru;
    case "de": return messages.de;
    case "fr": return messages.fr;
    default: return messages.en;
  }
}

const panelStyle: React.CSSProperties = {
  minHeight: 120,
  padding: "32px 20px",
  textAlign: "center",
  color: "#2c3e50",
  boxSizing: "border-box",
};

export function PageLoading({ lang }: { lang: string }) {
  return (
    <div role="status" aria-busy="true" style={panelStyle}>
      {getMessages(lang).loading}
    </div>
  );
}

interface BoundaryProps {
  resetKey?: string;
  lang: string;
  children: React.ReactNode;
}

interface BoundaryState {
  failed: boolean;
}

export class RouteErrorBoundary extends React.Component<
  BoundaryProps,
  BoundaryState
> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidUpdate(previousProps: BoundaryProps) {
    if (
      this.state.failed &&
      previousProps.resetKey !== this.props.resetKey
    ) {
      this.setState({ failed: false });
    }
  }

  render() {
    if (!this.state.failed) {
      return this.props.children;
    }

    const text = getMessages(this.props.lang);

    return (
      <section role="alert" style={panelStyle}>
        <h2>{text.error}</h2>
        <p>{text.description}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            background: "#0078ff",
            color: "#fff",
            border: 0,
            borderRadius: 8,
            padding: "12px 20px",
            fontSize: 16,
            cursor: "pointer",
          }}
        >
          {text.reload}
        </button>
      </section>
    );
  }
}
