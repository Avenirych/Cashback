const en = {
 title: 'Administration', sections: ['Dashboard', 'Moderation', 'Users', 'Catalog', 'Partners', 'Audit'],
 loading: 'Loading…', error: 'Information could not be loaded.', retry: 'Retry', empty: 'No records.',
 denied: 'Access has not been confirmed.', unavailable: 'Not available. No administrative data source is connected.',
 notice: 'Read-only demonstration data. No purchases, commercial activation or cashback promises.',
 offers: 'Demo offers', source: 'Source', received: 'Received', unknown: 'User and audit statistics: unavailable.',
 boundary: 'Interface capabilities do not grant server permissions.',
};
type Messages = typeof en;
const messages: Record<string, Messages> = {
 en,
 ru: { title:'Администрирование', sections:['Обзор','Модерация','Пользователи','Каталог','Партнёры','Аудит'], loading:'Загрузка…',error:'Не удалось загрузить информацию.',retry:'Повторить',empty:'Нет записей.',denied:'Доступ не подтверждён.',unavailable:'Недоступно. Источник административных данных не подключён.',notice:'Демонстрационные данные, только просмотр. Без покупок, коммерческой активации и обещаний кешбэка.',offers:'Демо-предложения',source:'Источник',received:'Получено',unknown:'Статистика пользователей и аудита: недоступна.',boundary:'Возможности интерфейса не предоставляют серверных прав.' },
 de: { title:'Verwaltung',sections:['Übersicht','Moderation','Benutzer','Katalog','Partner','Audit'],loading:'Wird geladen…',error:'Informationen konnten nicht geladen werden.',retry:'Erneut versuchen',empty:'Keine Einträge.',denied:'Zugriff nicht bestätigt.',unavailable:'Nicht verfügbar. Keine Verwaltungsdatenquelle verbunden.',notice:'Demodaten, nur lesend. Keine Käufe, kommerzielle Aktivierung oder Cashback-Zusagen.',offers:'Demoangebote',source:'Quelle',received:'Empfangen',unknown:'Benutzer- und Auditstatistiken: nicht verfügbar.',boundary:'Oberflächenfunktionen vergeben keine Serverberechtigungen.' },
 fr: { title:'Administration',sections:['Tableau de bord','Modération','Utilisateurs','Catalogue','Partenaires','Audit'],loading:'Chargement…',error:'Impossible de charger les informations.',retry:'Réessayer',empty:'Aucun enregistrement.',denied:'Accès non confirmé.',unavailable:'Indisponible. Aucune source de données administratives connectée.',notice:'Données de démonstration en lecture seule. Aucun achat, activation commerciale ou promesse de cashback.',offers:'Offres de démonstration',source:'Source',received:'Reçu',unknown:'Statistiques utilisateurs et audit : indisponibles.',boundary:'Les capacités de l’interface ne confèrent aucun droit serveur.' },
};
export const adminMessages = (lang: string): Messages => messages[lang.toLowerCase()] || en;
