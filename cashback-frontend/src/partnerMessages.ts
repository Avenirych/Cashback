const en = {
  title: "Partner information", partner: "Partner", seller: "Seller",
  explanation: "Purchases are unavailable because commercial partners are not connected. Catalog products and calculations are demonstrations, not offers to buy or promises of cashback. No order, payment or bonus debit is created here.",
  home: "Back to demo catalog", notice: "This directory contains synthetic demonstration identities only. A directory status does not authorize purchases or cashback payments.",
  loading: "Loading partner information…", error: "Partner information could not be loaded. Please try again.", retry: "Retry", empty: "No partner information is available.",
  demo: "Demonstration", disconnected: "Not connected", active: "Active record — purchases remain unavailable",
};
type Copy = typeof en;
const copies: Record<string, Copy> = {
  en,
  ru: {
    title: "Информация о партнёрах", partner: "Партнёр", seller: "Продавец",
    explanation: "Покупки недоступны: коммерческие партнёры не подключены. Товары и расчёты каталога демонстрационные — это не предложение покупки и не обещание кэшбэка. Здесь не создаются заказы, платежи или списания бонусов.",
    home: "Вернуться в демонстрационный каталог", notice: "В справочнике только синтетические демонстрационные записи. Статус записи не разрешает покупки или выплаты кэшбэка.",
    loading: "Загружаем информацию о партнёрах…", error: "Не удалось загрузить информацию о партнёрах. Попробуйте ещё раз.", retry: "Повторить", empty: "Информация о партнёрах отсутствует.",
    demo: "Демонстрация", disconnected: "Не подключён", active: "Активная запись — покупки по-прежнему недоступны",
  },
  de: {
    title: "Partnerinformationen", partner: "Partner", seller: "Verkäufer",
    explanation: "Käufe sind nicht verfügbar, da keine kommerziellen Partner angebunden sind. Katalogprodukte und Berechnungen dienen der Demonstration und sind keine Kaufangebote oder Cashback-Zusagen. Hier werden keine Bestellungen, Zahlungen oder Bonusabbuchungen erstellt.",
    home: "Zurück zum Demo-Katalog", notice: "Dieses Verzeichnis enthält ausschließlich synthetische Demo-Einträge. Ein Verzeichnisstatus erlaubt keine Käufe oder Cashback-Auszahlungen.",
    loading: "Partnerinformationen werden geladen…", error: "Partnerinformationen konnten nicht geladen werden. Bitte versuchen Sie es erneut.", retry: "Erneut versuchen", empty: "Keine Partnerinformationen verfügbar.",
    demo: "Demonstration", disconnected: "Nicht angebunden", active: "Aktiver Eintrag — Käufe bleiben nicht verfügbar",
  },
  fr: {
    title: "Informations sur les partenaires", partner: "Partenaire", seller: "Vendeur",
    explanation: "Les achats sont indisponibles car aucun partenaire commercial n’est connecté. Les produits et calculs du catalogue sont des démonstrations, sans offre d’achat ni promesse de cashback. Aucune commande, aucun paiement ni débit de bonus n’est créé ici.",
    home: "Retour au catalogue de démonstration", notice: "Cet annuaire contient uniquement des identités de démonstration synthétiques. Un statut dans l’annuaire n’autorise ni achats ni versements de cashback.",
    loading: "Chargement des informations sur les partenaires…", error: "Impossible de charger les informations sur les partenaires. Veuillez réessayer.", retry: "Réessayer", empty: "Aucune information sur les partenaires n’est disponible.",
    demo: "Démonstration", disconnected: "Non connecté", active: "Entrée active — les achats restent indisponibles",
  },
};
export const getPartnerMessages = (lang: string): Copy => copies[lang.toLowerCase()] || en;
