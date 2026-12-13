import { CatalogOffer, CATEGORY_OPTIONS } from "./catalog";

const en = {
  title: "Shop (Demo)", balance: "Demo bonus balance", spendBtn: "I want to spend bonuses on purchase",
  spendInfoTitle: "Bonus usage rule", spendInfoText: "A buyer can apply only such bonus amount that together with cashback does not exceed product price.",
  categories: "Categories", allCategories: "All categories", search: "Search", searchPlaceholder: "Search product...", sortLabel: "Sort by",
  sortBestPrice: "Best price", sortBestDiscount: "Best discount", sortBestCashback: "Best cashback", sortBestDeal: "Best overall deal",
  basePrice: "Base price", discount: "Discount", cashback: "Cashback", applyBonus: "Bonuses to apply", actualCashback: "Cashback amount", finalAfterReturn: "After return",
  buy: "Buy", waiting: "Please wait...", noResults: "No results", better: "above average", worse: "below average", level: "level", seller: "Seller",
  detailsOpen: "Show details", detailsClose: "Hide details", modalTitle: "Demo confirmed bonuses (ads + research)",
  source: "Source", amount: "Amount", expiry: "Expires at", actions: "Actions", apply: "Apply", cancel: "Cancel", ads: "Ads", research: "Research",
  emptyBonus: "No available demo bonuses", selectedSum: "Selected demo bonus sum", close: "Close",
  demo: "Demonstration only: products, sellers, prices, discounts, cashback, bonuses and calculations are synthetic. No purchase, cashback payment or bonus debit is available. Partners are not connected.",
  loading: "Loading demo catalog…", error: "The catalog could not be loaded. Please try again.", retry: "Retry", empty: "No offers are available yet.",
  offersTitle: "Demo product offers", sampleProduct: "Sample Product", summary: "Seller comparison", offerCount: "Offers", average: "Average effective price",
  image: "Image", product: "Product", discounted: "Price after discount", effective: "Effective price",
};
type Copy = typeof en;
const ru: Copy = {
  title: "Магазин (Демо)", balance: "Демонстрационный баланс бонусов", spendBtn: "Хочу потратить на покупку бонусов",
  spendInfoTitle: "Правило применения бонусов", spendInfoText: "Покупатель может добавить такое количество бонусов, чтобы их количество вместе с кэшбэком не превышало стоимость товара.",
  categories: "Категории", allCategories: "Все категории", search: "Поиск", searchPlaceholder: "Поиск товара...", sortLabel: "Сортировать",
  sortBestPrice: "Лучшая цена", sortBestDiscount: "Лучшая скидка", sortBestCashback: "Лучший кэшбэк", sortBestDeal: "Самая выгодная покупка",
  basePrice: "Базовая цена", discount: "Скидка", cashback: "Кэшбэк", applyBonus: "Бонусы к применению", actualCashback: "Сумма кэшбэка", finalAfterReturn: "После возврата",
  buy: "Купить", waiting: "Подождите...", noResults: "Ничего не найдено", better: "лучше среднего", worse: "хуже среднего", level: "уровень", seller: "Продавец",
  detailsOpen: "Показать детали", detailsClose: "Скрыть детали", modalTitle: "Демонстрационные подтверждённые бонусы (реклама + исследования)",
  source: "Источник", amount: "Количество", expiry: "Действует до", actions: "Действия", apply: "Применить", cancel: "Отменить", ads: "Реклама", research: "Исследования",
  emptyBonus: "Нет доступных демонстрационных бонусов", selectedSum: "Выбрано демонстрационных бонусов", close: "Закрыть",
  demo: "Только демонстрация: товары, продавцы, цены, скидки, кэшбэк, бонусы и расчёты синтетические. Покупки, выплаты кэшбэка и списания бонусов недоступны. Партнёры не подключены.",
  loading: "Загружаем демонстрационный каталог…", error: "Не удалось загрузить каталог. Попробуйте ещё раз.", retry: "Повторить", empty: "Предложений пока нет.",
  offersTitle: "Демонстрационные предложения товаров", sampleProduct: "Образец продукта", summary: "Сравнение продавцов", offerCount: "Предложений", average: "Средняя итоговая цена",
  image: "Изображение", product: "Товар", discounted: "Цена после скидки", effective: "Итоговая цена",
};
const de: Copy = {
  title: "Shop (Demo)", balance: "Demo-Bonusguthaben", spendBtn: "Boni für einen Einkauf verwenden",
  spendInfoTitle: "Regel zur Bonusverwendung", spendInfoText: "Boni und Cashback dürfen zusammen den Produktpreis nicht überschreiten.",
  categories: "Kategorien", allCategories: "Alle Kategorien", search: "Suche", searchPlaceholder: "Produkt suchen...", sortLabel: "Sortieren nach",
  sortBestPrice: "Bester Preis", sortBestDiscount: "Bester Rabatt", sortBestCashback: "Bestes Cashback", sortBestDeal: "Bestes Gesamtangebot",
  basePrice: "Grundpreis", discount: "Rabatt", cashback: "Cashback", applyBonus: "Anzuwendende Boni", actualCashback: "Cashback-Betrag", finalAfterReturn: "Nach Rückvergütung",
  buy: "Kaufen", waiting: "Bitte warten...", noResults: "Keine Ergebnisse", better: "über dem Durchschnitt", worse: "unter dem Durchschnitt", level: "Stufe", seller: "Verkäufer",
  detailsOpen: "Details anzeigen", detailsClose: "Details ausblenden", modalTitle: "Bestätigte Demo-Boni (Werbung + Studien)",
  source: "Quelle", amount: "Betrag", expiry: "Gültig bis", actions: "Aktionen", apply: "Anwenden", cancel: "Abbrechen", ads: "Werbung", research: "Studien",
  emptyBonus: "Keine verfügbaren Demo-Boni", selectedSum: "Ausgewählte Demo-Boni", close: "Schließen",
  demo: "Nur zur Demonstration: Produkte, Verkäufer, Preise, Rabatte, Cashback, Boni und Berechnungen sind synthetisch. Käufe, Cashback-Auszahlungen und Bonusabbuchungen sind nicht verfügbar. Partner sind nicht angebunden.",
  loading: "Demo-Katalog wird geladen…", error: "Der Katalog konnte nicht geladen werden. Bitte versuchen Sie es erneut.", retry: "Erneut versuchen", empty: "Noch keine Angebote verfügbar.",
  offersTitle: "Demo-Produktangebote", sampleProduct: "Beispielprodukt", summary: "Verkäufervergleich", offerCount: "Angebote", average: "Durchschnittlicher Endpreis",
  image: "Bild", product: "Produkt", discounted: "Preis nach Rabatt", effective: "Endpreis",
};
const fr: Copy = {
  title: "Boutique (Démo)", balance: "Solde de bonus de démonstration", spendBtn: "Utiliser des bonus pour un achat",
  spendInfoTitle: "Règle d’utilisation des bonus", spendInfoText: "Le total des bonus et du cashback ne doit pas dépasser le prix du produit.",
  categories: "Catégories", allCategories: "Toutes les catégories", search: "Recherche", searchPlaceholder: "Rechercher un produit...", sortLabel: "Trier par",
  sortBestPrice: "Meilleur prix", sortBestDiscount: "Meilleure remise", sortBestCashback: "Meilleur cashback", sortBestDeal: "Meilleure offre globale",
  basePrice: "Prix de base", discount: "Remise", cashback: "Cashback", applyBonus: "Bonus à appliquer", actualCashback: "Montant du cashback", finalAfterReturn: "Après remboursement",
  buy: "Acheter", waiting: "Veuillez patienter...", noResults: "Aucun résultat", better: "au-dessus de la moyenne", worse: "en dessous de la moyenne", level: "niveau", seller: "Vendeur",
  detailsOpen: "Afficher les détails", detailsClose: "Masquer les détails", modalTitle: "Bonus de démonstration confirmés (publicité + études)",
  source: "Source", amount: "Montant", expiry: "Valable jusqu’au", actions: "Actions", apply: "Appliquer", cancel: "Annuler", ads: "Publicité", research: "Études",
  emptyBonus: "Aucun bonus de démonstration disponible", selectedSum: "Bonus de démonstration sélectionnés", close: "Fermer",
  demo: "Démonstration uniquement : produits, vendeurs, prix, remises, cashback, bonus et calculs sont synthétiques. Aucun achat, versement de cashback ou débit de bonus n’est disponible. Les partenaires ne sont pas connectés.",
  loading: "Chargement du catalogue de démonstration…", error: "Impossible de charger le catalogue. Veuillez réessayer.", retry: "Réessayer", empty: "Aucune offre disponible pour le moment.",
  offersTitle: "Offres de produits de démonstration", sampleProduct: "Exemple de produit", summary: "Comparaison des vendeurs", offerCount: "Offres", average: "Prix final moyen",
  image: "Image", product: "Produit", discounted: "Prix après remise", effective: "Prix final",
};
const copies: Record<string, Copy> = { en, ru, de, fr };
export const getCatalogMessages = (lang: string): Copy => copies[lang.toLowerCase()] || en;
const categories: Record<string, readonly string[]> = {
  en: CATEGORY_OPTIONS,
  ru: ["Книги", "Фильмы, ТВ, музыка и игры", "Электроника и компьютеры", "Дом, сад и ремонт", "Игрушки и товары для детей", "Одежда, обувь и часы", "Спорт и отдых", "Продукты питания", "Красота и здоровье", "Авто и мото", "Бизнес, промышленность и наука"],
  de: ["Bücher", "Filme, TV, Musik und Spiele", "Elektronik und Computer", "Haus, Garten und Heimwerken", "Spielzeug, Kinder und Baby", "Kleidung, Schuhe und Uhren", "Sport und Outdoor", "Lebensmittel", "Gesundheit und Schönheit", "Auto und Motorrad", "Wirtschaft, Industrie und Wissenschaft"],
  fr: ["Livres", "Films, TV, musique et jeux", "Électronique et informatique", "Maison, jardin et bricolage", "Jouets, enfants et bébé", "Vêtements, chaussures et montres", "Sports et plein air", "Alimentation", "Santé et beauté", "Auto et moto", "Commerce, industrie et sciences"],
};
export function catalogCategory(category: string, lang: string) {
  const index = CATEGORY_OPTIONS.indexOf(category as typeof CATEGORY_OPTIONS[number]);
  return index < 0 ? category : (categories[lang.toLowerCase()] || categories.en)[index];
}
export function catalogTitle(item: CatalogOffer, lang: string) {
  return item.title === `Sample Product #${item.id}` ? `${getCatalogMessages(lang).sampleProduct} #${item.id}` : item.title;
}
