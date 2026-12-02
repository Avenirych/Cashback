import React, { lazy, Suspense } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { PageLoading, RouteErrorBoundary } from "./RouteFeedback";

const languages = [
  ["en", "Loading page...", "Unable to load the page", "Reload page"],
  ["ru", "Загрузка страницы...", "Не удалось загрузить страницу", "Обновить страницу"],
  ["de", "Seite wird geladen...", "Die Seite konnte nicht geladen werden", "Seite neu laden"],
  ["fr", "Chargement de la page...", "Impossible de charger la page", "Recharger la page"],
  ["unknown", "Loading page...", "Unable to load the page", "Reload page"],
];

function BrokenPage(): React.ReactElement {
  throw new Error("Synthetic rendering failure");
}

function expectSyntheticError() {
  const original = console.error;
  return jest.spyOn(console, "error").mockImplementation((...args) => {
    const text = args.map(String).join(" ");
    if (
      text.includes("Synthetic rendering failure") ||
      text.includes("Synthetic chunk failure")
    ) {
      return;
    }
    original(...args);
  });
}

test.each(languages)("loading message: %s", (lang, loading) => {
  render(<PageLoading lang={lang} />);
  const status = screen.getByRole("status");
  expect(status).toHaveTextContent(loading);
  expect(status).toHaveAttribute("aria-busy", "true");
});

test.each(languages)("localized error message: %s", (lang, loading, error, reload) => {
  const spy = expectSyntheticError();
  try {
    render(
      <RouteErrorBoundary lang={lang}>
        <BrokenPage />
      </RouteErrorBoundary>
    );
    expect(screen.getByRole("alert")).toHaveTextContent(error);
    expect(screen.getByRole("button", { name: reload })).toBeEnabled();
    expect(screen.queryByText(loading)).not.toBeInTheDocument();
  } finally {
    spy.mockRestore();
  }
});

test("healthy content renders without an error", () => {
  render(
    <RouteErrorBoundary lang="en">
      <div>Healthy page</div>
    </RouteErrorBoundary>
  );
  expect(screen.getByText("Healthy page")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("navigation remains available after a page error", () => {
  const spy = expectSyntheticError();
  try {
    function TestNavigation() {
      const [failedRoute, setFailedRoute] = React.useState(true);

      return (
        <>
          <header>
            <button onClick={() => setFailedRoute(false)}>
              Open healthy route
            </button>
          </header>
          <RouteErrorBoundary
            resetKey={failedRoute ? "broken" : "healthy"}
            lang="en"
          >
            {failedRoute ? <BrokenPage /> : <div>Healthy route</div>}
          </RouteErrorBoundary>
        </>
      );
    }

    render(<TestNavigation />);

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("banner")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", {
      name: "Open healthy route",
    }));

    expect(screen.getByText("Healthy route")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  } finally {
    spy.mockRestore();
  }
});

test("pending lazy page displays loading and then its content", async () => {
  let resolvePage!: (value: {
    default: React.ComponentType;
  }) => void;

  const LazyPage = lazy(() => new Promise<{ default: React.ComponentType }>(resolve => {
    resolvePage = resolve;
  }));

  render(
    <RouteErrorBoundary lang="en">
      <Suspense fallback={<PageLoading lang="en" />}>
        <LazyPage />
      </Suspense>
    </RouteErrorBoundary>
  );

  expect(screen.getByRole("status")).toBeInTheDocument();

  await act(async () => {
    resolvePage({ default: () => <div>Loaded page</div> });
  });

  expect(screen.getByText("Loaded page")).toBeInTheDocument();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("rejected lazy import displays recovery controls", async () => {
  const spy = expectSyntheticError();

  try {
    let rejectPage!: (reason: Error) => void;

    const LazyPage = lazy(() => new Promise<{
      default: React.ComponentType;
    }>((resolve, reject) => {
      rejectPage = reject;
    }));

    render(
      <RouteErrorBoundary lang="en">
        <Suspense fallback={<PageLoading lang="en" />}>
          <LazyPage />
        </Suspense>
      </RouteErrorBoundary>
    );

    expect(screen.getByRole("status")).toBeInTheDocument();

    await act(async () => {
      rejectPage(new Error("Synthetic chunk failure"));
    });

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", {
      name: "Reload page",
    })).toBeEnabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  } finally {
    spy.mockRestore();
  }
});

test("healthy page preserves local state when navigation key changes", () => {
  function StatefulPage() {
    const [count, setCount] = React.useState(0);

    return (
      <button onClick={() => setCount(value => value + 1)}>
        Count: {count}
      </button>
    );
  }

  const { rerender } = render(
    <RouteErrorBoundary lang="en" resetKey="first">
      <StatefulPage />
    </RouteErrorBoundary>
  );

  fireEvent.click(screen.getByRole("button", { name: "Count: 0" }));

  rerender(
    <RouteErrorBoundary lang="en" resetKey="second">
      <StatefulPage />
    </RouteErrorBoundary>
  );

  expect(screen.getByRole("button", { name: "Count: 1" }))
    .toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
