import { createLocaleRepository } from './localeRepository';
import { createBrowserStore } from './storage';

export const localeRepository = createLocaleRepository(createBrowserStore());
