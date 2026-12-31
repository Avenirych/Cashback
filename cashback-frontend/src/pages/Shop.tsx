import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { productIdentity } from '../authReturn';
import { useAuth } from "../context/AuthContext";
import "./Shop.css";
import { CatalogProvider, ComputedOffer as ComputedProduct, SortMode, CATEGORY_OPTIONS, DEMO_BONUS_BALANCE as USER_BONUS_BALANCE, computeOffer, filterCatalog, sortCatalog, round2 } from "../catalog";
import { useCatalog } from "../useCatalog";
import { catalogCategory, catalogTitle, getCatalogMessages } from "../catalogMessages";
import CatalogFeedback from "../components/CatalogFeedback";

type BonusSource = "ads" | "research";

function ShopDialog({title, closeLabel, close, children, wide = false}: {title: string; closeLabel: string; close: () => void; children: React.ReactNode; wide?: boolean}) {
  const dialog = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close); closeRef.current = close;
  useLayoutEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = dialog.current!;
    const focusable = () => Array.from(node.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]'));
    focusable()[0]?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeRef.current(); }
      if (event.key === 'Tab') {
        const controls = focusable(), first = controls[0], last = controls[controls.length - 1];
        if (!first) { event.preventDefault(); node.focus(); }
        else if (event.shiftKey && (document.activeElement === first || !node.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || !node.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
      }
    };
    const focus = (event: FocusEvent) => { if (!node.contains(event.target as Node)) (focusable()[0] || node).focus(); };
    document.addEventListener('keydown', key); document.addEventListener('focusin', focus);
    return () => {
      document.removeEventListener('keydown', key); document.removeEventListener('focusin', focus);
      if (opener?.isConnected) opener.focus();
      else document.querySelector<HTMLElement>('.shop-page h1')?.focus();
    };
  }, []);
  return <div className="shop-modal-overlay" onClick={event=>{if(event.target===event.currentTarget)close();}}>
    <div className={'shop-modal' + (wide ? ' bonus-modal-wide' : '')} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={dialog}>
      <h2>{title}</h2><button type="button" onClick={close}>{closeLabel}</button>{children}
    </div>
  </div>;
}

interface BonusPosition {
  id: string;
  source: BonusSource;
  confirmedAmount: number;
  expiresAt: string;
  used: boolean;
}

interface ShopProps {
  lang: string;
  provider?: CatalogProvider;
}

function percentileRank(sortedAsc: number[], value: number): number {
  if (sortedAsc.length <= 1) return 100;

  let index = 0;
  while (index < sortedAsc.length && sortedAsc[index] <= value) {
    index += 1;
  }

  const rank = index - 1;

  return Math.max(
    0,
    Math.min(100, (rank / (sortedAsc.length - 1)) * 100)
  );
}

function parseDate(s: string): Date {
  const [dd, mm, yyyy] = s.split(".").map(Number);
  return new Date(yyyy, mm - 1, dd);
}

function isExpired(s: string): boolean {
  const d = parseDate(s);
  const today = new Date();

  const t = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  ).getTime();

  const x = new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate()
  ).getTime();

  return x < t;
}

function buildBonusPool(): BonusPosition[] {
  // Демо-данные: не являются реальным балансом аккаунта.
  return [
    {
      id: "AD-1001",
      source: "ads",
      confirmedAmount: 18,
      expiresAt: "29.10.2026",
      used: false,
    },
    {
      id: "AD-1002",
      source: "ads",
      confirmedAmount: 25,
      expiresAt: "22.10.2026",
      used: false,
    },
    {
      id: "AD-1003",
      source: "ads",
      confirmedAmount: 12,
      expiresAt: "10.10.2026",
      used: false,
    },
    {
      id: "AD-1004",
      source: "ads",
      confirmedAmount: 20,
      expiresAt: "05.10.2026",
      used: true,
    },
    {
      id: "RS-2001",
      source: "research",
      confirmedAmount: 30,
      expiresAt: "31.10.2026",
      used: false,
    },
    {
      id: "RS-2002",
      source: "research",
      confirmedAmount: 16,
      expiresAt: "19.10.2026",
      used: false,
    },
    {
      id: "RS-2003",
      source: "research",
      confirmedAmount: 14,
      expiresAt: "02.10.2026",
      used: true,
    },
    {
      id: "RS-2004",
      source: "research",
      confirmedAmount: 28,
      expiresAt: "26.10.2026",
      used: false,
    },
  ];
}

export default function Shop({ lang, provider }: ShopProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, token, loading: authLoading } = useAuth();

  const { items: products, status, retry } = useCatalog(provider);

  const [bonusPool] = useState<BonusPosition[]>(
    () => buildBonusPool()
  );

  const [selectedCategory, setSelectedCategory] =
    useState<string>("All categories");

  const [query, setQuery] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("bestDeal");
  const [infoOpen, setInfoOpen] = useState(false);

  const [selectedBonusIds, setSelectedBonusIds] =
    useState<string[]>([]);

  const [bonusModalOpen, setBonusModalOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const t = getCatalogMessages(lang);
  const restorationCopy = {
    ru: {invalid: 'Некорректная ссылка на товар.', missing: 'Запрошенный товар не найден.', ambiguous: 'Идентификатор товара неоднозначен.', restored: 'Выбранный товар открыт.'},
    en: {invalid: 'Invalid product link.', missing: 'Requested product was not found.', ambiguous: 'Product identity is ambiguous.', restored: 'Selected product opened.'},
    de: {invalid: 'Ungültiger Produktlink.', missing: 'Das angeforderte Produkt wurde nicht gefunden.', ambiguous: 'Die Produktkennung ist nicht eindeutig.', restored: 'Ausgewähltes Produkt geöffnet.'},
    fr: {invalid: 'Lien de produit invalide.', missing: 'Le produit demandé est introuvable.', ambiguous: 'L’identifiant du produit est ambigu.', restored: 'Produit sélectionné ouvert.'},
  };
  const restoredText = restorationCopy[lang.toLowerCase() as keyof typeof restorationCopy] || restorationCopy.en;
  const [restore, setRestore] = useState<'invalid' | 'missing' | 'ambiguous' | 'restored' | null>(null);
  const [focusProduct, setFocusProduct] = useState<number | null>(null);
  const restoredQuery = useRef<string | null>(null);
  useEffect(() => {
    if (location.pathname !== '/shop') return;
    if (!location.search) { restoredQuery.current = null; return; }
    const key = location.key + location.search;
    if (restoredQuery.current === key) return;
    const id = productIdentity(location.search);
    if (id === null) {
      restoredQuery.current = key; setRestore('invalid'); setFocusProduct(null);
      navigate({pathname: location.pathname, search: '', hash: location.hash}, {replace: true}); return;
    }
    if (status !== 'ready') return;
    restoredQuery.current = key;
    const matches = products.filter(item => item.id === id);
    if (matches.length !== 1) { setRestore(matches.length ? 'ambiguous' : 'missing'); setExpandedId(null); setFocusProduct(null); }
    else {
      setSelectedCategory('All categories'); setQuery(''); setExpandedId(id); setFocusProduct(id); setRestore('restored');
    }
    navigate({pathname: location.pathname, search: '', hash: location.hash}, {replace: true});
  }, [location.search, location.key, location.pathname, location.hash, navigate, products, status]);
  useLayoutEffect(() => {
    if (focusProduct === null) return;
    const destination = document.getElementById('shop-product-' + focusProduct);
    if (destination) { destination.focus(); setFocusProduct(null); }
  }, [focusProduct]);

  const onBuyClick = (item: ComputedProduct) => {
    if (authLoading) return;

    if (!user || !token || !user.email_verified) {
      const returnPath = `/shop?product=${item.id}`;

      navigate(
        `/register?next=${encodeURIComponent(returnPath)}`
      );
      return;
    }

    // Сохраняем прежнее поведение магазина.
    // Эта страница пока не создаёт заказ и не списывает бонусы.
    navigate("/partner-not-connected");
  };

  const availableBonusRows = useMemo(() => {
    return bonusPool
      .filter((b) => !b.used)
      .filter((b) => !isExpired(b.expiresAt))
      .sort(
        (a, b) =>
          parseDate(a.expiresAt).getTime() -
          parseDate(b.expiresAt).getTime()
      );
  }, [bonusPool]);

  const selectedBonusSumRaw = useMemo(() => {
    const set = new Set(selectedBonusIds);

    return round2(
      availableBonusRows
        .filter((b) => set.has(b.id))
        .reduce((acc, b) => acc + b.confirmedAmount, 0)
    );
  }, [availableBonusRows, selectedBonusIds]);

  const filteredBase = useMemo(() => filterCatalog(products,
    selectedCategory === "All categories" ? null : selectedCategory, query,
    item => `${catalogTitle(item, lang)} ${catalogCategory(item.category, lang)} ${item.title} ${item.category} ${item.seller}`),
    [products, selectedCategory, query, lang]);

  const computed = useMemo(() => filteredBase.map(item => computeOffer(item, selectedBonusSumRaw)), [filteredBase, selectedBonusSumRaw]);

  const averages = useMemo(() => {
    if (computed.length === 0) {
      return { price: 0, discount: 0, cashback: 0, deal: 0 };
    }

    const sum = computed.reduce(
      (acc, p) => {
        acc.price += p.effectivePrice;
        acc.discount += p.discountPercent;
        acc.cashback += p.cashbackPercent;
        acc.deal += p.dealScore;
        return acc;
      },
      { price: 0, discount: 0, cashback: 0, deal: 0 }
    );

    return {
      price: sum.price / computed.length,
      discount: sum.discount / computed.length,
      cashback: sum.cashback / computed.length,
      deal: sum.deal / computed.length,
    };
  }, [computed]);

  const sorted = useMemo(() => sortCatalog(computed, sortMode), [computed, sortMode]);

  const distributions = useMemo(() => {
    const prices = computed
      .map((x) => x.effectivePrice)
      .sort((a, b) => a - b);

    const discounts = computed
      .map((x) => x.discountPercent)
      .sort((a, b) => a - b);

    const cashbacks = computed
      .map((x) => x.cashbackPercent)
      .sort((a, b) => a - b);

    const deals = computed
      .map((x) => x.dealScore)
      .sort((a, b) => a - b);

    return { prices, discounts, cashbacks, deals };
  }, [computed]);

  const levelsFor = (item: ComputedProduct) => {
    const price = Math.round(
      100 -
        percentileRank(distributions.prices, item.effectivePrice)
    );

    const discount = Math.round(
      percentileRank(
        distributions.discounts,
        item.discountPercent
      )
    );

    const cashback = Math.round(
      percentileRank(
        distributions.cashbacks,
        item.cashbackPercent
      )
    );

    const deal = Math.round(
      100 - percentileRank(distributions.deals, item.dealScore)
    );

    return { price, discount, cashback, deal };
  };

  const selectedMetricKey =
    sortMode === "bestPrice"
      ? "price"
      : sortMode === "bestDiscount"
      ? "discount"
      : sortMode === "bestCashback"
      ? "cashback"
      : "deal";

  const selectedMetricLabel =
    sortMode === "bestPrice"
      ? t.sortBestPrice
      : sortMode === "bestDiscount"
      ? t.sortBestDiscount
      : sortMode === "bestCashback"
      ? t.sortBestCashback
      : t.sortBestDeal;

  const toggleBonus = (id: string, on: boolean) => {
    setSelectedBonusIds((prev) => {
      const set = new Set(prev);

      if (on) set.add(id);
      else set.delete(id);

      return Array.from(set);
    });
  };

  return (
    <main className="shop-page">
      <section className="shop-container">
        <header className="shop-header">
          <div className="shop-title-wrap">
            <h1 tabIndex={-1}>{t.title}</h1>

            <div className="shop-balance-line">
              {t.balance}: <strong>{USER_BONUS_BALANCE}</strong>
            </div>
          </div>

          <button
            type="button"
            className="shop-bonus-btn"
            onClick={() => {setBonusModalOpen(false); setInfoOpen(true);}}
          >
            {t.spendBtn}
          </button>
        </header>

        <p>{t.demo}</p>
        {restore && <p role="status">{restoredText[restore]}</p>}

        {infoOpen && (
          <ShopDialog title={t.spendInfoTitle} closeLabel={t.close} close={() => setInfoOpen(false)}>
              <p>{t.spendInfoText}</p>
          </ShopDialog>
        )}

        <section className="shop-toolbar">
          <div className="shop-control">
            <label>{t.categories}</label>

            <select
              aria-label={t.categories}
              value={selectedCategory}
              onChange={(e) =>
                setSelectedCategory(e.target.value)
              }
            >
              <option value="All categories">
                {t.allCategories}
              </option>

              {CATEGORY_OPTIONS.map((cat) => (
                <option key={cat} value={cat}>
                  {catalogCategory(cat, lang)}
                </option>
              ))}
            </select>
          </div>

          <div className="shop-control">
            <label>{t.applyBonus}</label>

            <button
              type="button"
              className="bonus-input-like"
              onClick={() => {setInfoOpen(false); setBonusModalOpen(true);}}
              title={t.modalTitle}
            >
              {selectedBonusSumRaw} GBP
            </button>
          </div>

          <div className="shop-control shop-search">
            <label>{t.search}</label>

            <input
              type="text"
              aria-label={t.search}
              placeholder={t.searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="shop-control">
            <label>{t.sortLabel}</label>

            <select
              aria-label={t.sortLabel}
              value={sortMode}
              onChange={(e) =>
                setSortMode(e.target.value as SortMode)
              }
            >
              <option value="bestPrice">{t.sortBestPrice}</option>
              <option value="bestDiscount">
                {t.sortBestDiscount}
              </option>
              <option value="bestCashback">
                {t.sortBestCashback}
              </option>
              <option value="bestDeal">{t.sortBestDeal}</option>
            </select>
          </div>
        </section>

        {bonusModalOpen && (
          <ShopDialog wide title={t.modalTitle} closeLabel={t.close} close={() => setBonusModalOpen(false)}>

              {availableBonusRows.length === 0 ? (
                <p>{t.emptyBonus}</p>
              ) : (
                <div className="bonus-table-wrap">
                  <table className="bonus-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>{t.source}</th>
                        <th>{t.amount}</th>
                        <th>{t.expiry}</th>
                        <th>{t.actions}</th>
                      </tr>
                    </thead>

                    <tbody>
                      {availableBonusRows.map((row) => {
                        const selected =
                          selectedBonusIds.includes(row.id);

                        return (
                          <tr key={row.id}>
                            <td>{row.id}</td>
                            <td>
                              {row.source === "ads"
                                ? t.ads
                                : t.research}
                            </td>
                            <td>{row.confirmedAmount} GBP</td>
                            <td>{row.expiresAt}</td>

                            <td className="bonus-actions-cell">
                              <button
                                type="button"
                                className="mini-btn apply"
                                onClick={() =>
                                  toggleBonus(row.id, true)
                                }
                                disabled={selected}
                              >
                                {t.apply}
                              </button>

                              <button
                                type="button"
                                className="mini-btn cancel"
                                onClick={() =>
                                  toggleBonus(row.id, false)
                                }
                                disabled={!selected}
                              >
                                {t.cancel}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="bonus-modal-footer">
                <div>
                  {t.selectedSum}:{" "}
                  <strong>{selectedBonusSumRaw} GBP</strong>
                </div>

              </div>
          </ShopDialog>
        )}

        <CatalogFeedback status={status} empty={products.length === 0} lang={lang} retry={retry} />
        {status === "ready" && products.length > 0 && (sorted.length === 0 ? (
          <p className="shop-empty">{t.noResults}</p>
        ) : (
          <section className="shop-grid">
            {sorted.map((item) => {
              const lvl = levelsFor(item);

              const selectedValue =
                selectedMetricKey === "price"
                  ? lvl.price
                  : selectedMetricKey === "discount"
                  ? lvl.discount
                  : selectedMetricKey === "cashback"
                  ? lvl.cashback
                  : lvl.deal;

              const isAboveAvg =
                selectedMetricKey === "price"
                  ? item.effectivePrice <= averages.price
                  : selectedMetricKey === "discount"
                  ? item.discountPercent >= averages.discount
                  : selectedMetricKey === "cashback"
                  ? item.cashbackPercent >= averages.cashback
                  : item.dealScore <= averages.deal;

              const isExpanded = expandedId === item.id;

              return (
                <article
                  className="shop-card compact"
                  key={item.id}
                  id={'shop-product-' + item.id}
                  tabIndex={-1}
                  aria-label={catalogTitle(item, lang)}
                >
                  <div className="shop-card-image-wrap compact">
                    <span className="seller-badge">
                      {t.seller} {item.seller}
                    </span>
                    <img src={item.image} alt={catalogTitle(item, lang)} />
                  </div>

                  <div className="shop-card-main compact">
                    <h3>{catalogTitle(item, lang)}</h3>
                    <p className="shop-category">{catalogCategory(item.category, lang)}</p>

                    <div className="shop-stats compact">
                      <div>
                        {t.basePrice}:{" "}
                        <strong>{item.basePrice}</strong>
                      </div>
                      <div>
                        {t.discount}:{" "}
                        <strong>{item.discountPercent}%</strong>
                      </div>
                      <div>
                        {t.cashback}:{" "}
                        <strong>{item.cashbackPercent}%</strong>
                      </div>
                    </div>

                    <div className="shop-metrics compact">
                      <div className="metric-box">
                        <span>{t.applyBonus}</span>
                        <strong>{item.appliedBonus}</strong>
                      </div>

                      <div className="metric-box">
                        <span>{t.actualCashback}</span>
                        <strong>{item.cashbackAmount}</strong>
                      </div>

                      <div className="metric-box">
                        <span>{t.finalAfterReturn}</span>
                        <strong>{item.effectivePrice}</strong>
                      </div>
                    </div>

                    <div className="selected-bar-row">
                      <div className="selected-bar-title">
                        <span>
                          {selectedMetricLabel}: {selectedValue}% (
                          {t.level})
                        </span>

                        <small
                          className={
                            isAboveAvg ? "tag-good" : "tag-bad"
                          }
                        >
                          {isAboveAvg ? t.better : t.worse}
                        </small>
                      </div>

                      <div
                        className={`bar-track ${
                          selectedMetricKey === "deal"
                            ? "bar-track-deal"
                            : ""
                        }`}
                      >
                        <div
                          className={`bar-fill ${
                            selectedMetricKey === "deal"
                              ? "bar-deal-red"
                              : selectedMetricKey === "price"
                              ? "bar-1"
                              : selectedMetricKey === "discount"
                              ? "bar-2"
                              : "bar-3"
                          }`}
                          style={{
                            width: `${Math.max(12, selectedValue)}%`,
                            background:
                              selectedMetricKey === "deal"
                                ? "linear-gradient(90deg, #e1062c, #ff3b5f)"
                                : undefined,
                          }}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      className="details-toggle"
                      aria-expanded={isExpanded}
                      aria-controls={isExpanded ? 'shop-details-' + item.id : undefined}
                      onClick={() =>
                        setExpandedId(
                          isExpanded ? null : item.id
                        )
                      }
                    >
                      {isExpanded
                        ? t.detailsClose
                        : t.detailsOpen}
                    </button>

                    {isExpanded && (
                      <div className="details-tray" id={'shop-details-' + item.id} role="region" aria-label={catalogTitle(item, lang)}>
                        {selectedMetricKey !== "price" && (
                          <div className="bar-row compact-row">
                            <span>
                              {t.sortBestPrice}: {lvl.price}%
                            </span>
                            <div className="bar-track">
                              <div
                                className="bar-fill bar-1"
                                style={{
                                  width: `${Math.max(8, lvl.price)}%`,
                                }}
                              />
                            </div>
                          </div>
                        )}

                        {selectedMetricKey !== "discount" && (
                          <div className="bar-row compact-row">
                            <span>
                              {t.sortBestDiscount}: {lvl.discount}%
                            </span>
                            <div className="bar-track">
                              <div
                                className="bar-fill bar-2"
                                style={{
                                  width: `${Math.max(8, lvl.discount)}%`,
                                }}
                              />
                            </div>
                          </div>
                        )}

                        {selectedMetricKey !== "cashback" && (
                          <div className="bar-row compact-row">
                            <span>
                              {t.sortBestCashback}: {lvl.cashback}%
                            </span>
                            <div className="bar-track">
                              <div
                                className="bar-fill bar-3"
                                style={{
                                  width: `${Math.max(8, lvl.cashback)}%`,
                                }}
                              />
                            </div>
                          </div>
                        )}

                        {selectedMetricKey !== "deal" && (
                          <div className="bar-row compact-row">
                            <span>
                              {t.sortBestDeal}: {lvl.deal}%
                            </span>
                            <div className="bar-track bar-track-deal">
                              <div
                                className="bar-fill bar-deal-red"
                                style={{
                                  width: `${Math.max(12, lvl.deal)}%`,
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      className="shop-buy-btn"
                      onClick={() => onBuyClick(item)}
                      disabled={authLoading}
                      aria-busy={authLoading}
                    >
                      {authLoading ? t.waiting : t.buy}
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
        ))}
      </section>
    </main>
  );
}
