import React, { useMemo } from "react";
import { CatalogProvider, PRODUCT_IMAGE, computeOffer, round2 } from "../catalog";
import { useCatalog } from "../useCatalog";
import { useLang } from "../context/LanguageContext";
import { catalogTitle, getCatalogMessages } from "../catalogMessages";
import CatalogFeedback from "../components/CatalogFeedback";
import { SyntheticStorefront } from './Shop';
import type { StorefrontSource } from '../partnerIntegration/storefrontProvider';

export default function ProductOffers({provider,source}:{provider?:CatalogProvider;source?:StorefrontSource}={}) {
  const {lang}=useLang();
  return source&&source.kind!=='demo'?<SyntheticStorefront source={source} lang={lang} offers/>:<DemoProductOffers provider={source?.kind==='demo'?(source.provider??provider):provider}/>;
}
function DemoProductOffers({ provider }: { provider?: CatalogProvider }) {
  const { lang } = useLang();
  const t = getCatalogMessages(lang);
  const { items, status, retry } = useCatalog(provider);
  const offers = useMemo(() => items.map(item => computeOffer(item)), [items]);

  const sellerStats = useMemo(() => {
    return Array.from(new Set(offers.map(offer => offer.seller))).map((seller) => {
      const sellerOffers = offers.filter((o) => o.seller === seller);
      const avgEffective =
        sellerOffers.reduce((sum, o) => sum + o.effectivePrice, 0) /
        Math.max(1, sellerOffers.length);

      return {
        seller,
        count: sellerOffers.length,
        avgEffective: round2(avgEffective),
      };
    });
  }, [offers]);

  return (
    <main
      style={{
        minHeight: "calc(100vh - 72px)",
        padding: "24px 16px 32px",
        background: "linear-gradient(to bottom, #f5e8d3, #e3d2b8)",
        color: "#173a33",
        fontFamily: "Segoe UI, system-ui, sans-serif",
      }}
    >
      <section style={{ maxWidth: 1180, margin: "0 auto" }}>
        <h1 style={{ margin: "0 0 10px", fontSize: 34 }}>{t.offersTitle}</h1>
        <p style={{ margin: "0 0 18px", lineHeight: 1.6 }}>
          {t.demo}
        </p>
        <CatalogFeedback status={status} empty={offers.length === 0} lang={lang} retry={retry} />
        {status === "ready" && offers.length > 0 && <>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 18,
            alignItems: "start",
            marginBottom: 20,
          }}
        >
          <div
            style={{
              flex: "0 1 220px",
              minWidth: 0,
              background: "rgba(255,255,255,0.88)",
              borderRadius: 14,
              padding: 12,
              boxShadow: "0 6px 18px rgba(0,0,0,0.08)",
            }}
          >
            <img
              src={PRODUCT_IMAGE}
              alt={t.sampleProduct}
              style={{
                width: "100%",
                maxHeight: 260,
                objectFit: "contain",
                display: "block",
                borderRadius: 10,
                background: "#fff",
              }}
            />
          </div>

          <div
            style={{
              flex: "1 1 260px",
              minWidth: 0,
              background: "rgba(255,255,255,0.88)",
              borderRadius: 14,
              padding: 14,
              boxShadow: "0 6px 18px rgba(0,0,0,0.08)",
            }}
          >
            <h2 style={{ marginTop: 0, marginBottom: 10, fontSize: 22 }}>
              {t.summary}
            </h2>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {sellerStats.map((s) => (
                <div
                  key={s.seller}
                  style={{
                    minWidth: 150,
                    background: "#fff",
                    border: "1px solid rgba(0,0,0,0.08)",
                    borderRadius: 10,
                    padding: "10px 12px",
                  }}
                >
                  <strong>{t.seller} {s.seller}</strong>
                  <div>{t.offerCount}: {s.count}</div>
                  <div>{t.average}: {s.avgEffective} GBP</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div
          style={{
            overflowX: "auto",
            background: "rgba(255,255,255,0.92)",
            borderRadius: 14,
            boxShadow: "0 6px 18px rgba(0,0,0,0.08)",
          }}
        >
          <table
            aria-label={t.offersTitle}
            style={{
              width: "100%",
              borderCollapse: "collapse",
              minWidth: 980,
              fontSize: 14,
            }}
          >
            <thead>
              <tr style={{ background: "#eef6ff" }}>
                <th style={thStyle}>#</th>
                <th style={thStyle}>{t.image}</th>
                <th style={thStyle}>{t.product}</th>
                <th style={thStyle}>{t.seller}</th>
                <th style={thStyle}>{t.basePrice}</th>
                <th style={thStyle}>{t.discount}</th>
                <th style={thStyle}>{t.cashback}</th>
                <th style={thStyle}>{t.discounted}</th>
                <th style={thStyle}>{t.actualCashback}</th>
                <th style={thStyle}>{t.effective}</th>
              </tr>
            </thead>

            <tbody>
              {offers.map((offer) => (
                <tr key={offer.id}>
                  <td style={tdStyle}>{offer.id}</td>
                  <td style={tdStyle}>
                    <img
                      src={offer.image}
                      alt=""
                      style={{
                        width: 48,
                        height: 48,
                        objectFit: "contain",
                        display: "block",
                        margin: "0 auto",
                      }}
                    />
                  </td>
                  <td style={tdStyle}>{catalogTitle(offer, lang)}</td>
                  <td style={tdStyle}>{t.seller} {offer.seller}</td>
                  <td style={tdStyle}>{offer.basePrice}</td>
                  <td style={tdStyle}>{offer.discountPercent}%</td>
                  <td style={tdStyle}>{offer.cashbackPercent}%</td>
                  <td style={tdStyle}>{offer.discounted}</td>
                  <td style={tdStyle}>{offer.cashbackAmount}</td>
                  <td style={{ ...tdStyle, fontWeight: 700, color: "#0f4f42" }}>
                    {offer.effectivePrice}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>}
      </section>
    </main>
  );
}

const thStyle: React.CSSProperties = {
  borderBottom: "1px solid #d9e3f0",
  padding: "10px 8px",
  textAlign: "center",
  fontWeight: 700,
  whiteSpace: "nowrap",
};

const tdStyle: React.CSSProperties = {
  borderBottom: "1px solid #eef1f4",
  padding: "9px 8px",
  textAlign: "center",
};
