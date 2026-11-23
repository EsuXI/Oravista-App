import catalog from './serviceCatalog';

export const BRANCHES = ["Gil Puyat, Pasay", "Sta. Ana", "Angeles"];

export const DENTISTS_BY_BRANCH = {
  "Gil Puyat, Pasay": [
    "Auto-assigned",
    "Queenie Balmedina DMD",
    "Therese Madrid DMD",
    "Vicente Epres II DMD",
    "Carl Adrian Usi DMD",
  ],
  "Sta. Ana": [
    "Auto-assigned",
    "Queenie Balmedina DMD",
    "Vicente Epres II DMD",
    "Carl Adrian Usi DMD",
  ],
  Angeles: [
    "Auto-assigned",
    "Paulette Malit DMD",
  ],
};

export const PRICING_NOTICE = catalog.pricingNotice;
export const SERVICE_CATEGORIES = Object.fromEntries(catalog.categories.map(category => [category.mobileName,
  category.services.map(service => ({...service, name:service.mobileName, duration:service.durationMinutes, price:service.priceLabel})),
]));
