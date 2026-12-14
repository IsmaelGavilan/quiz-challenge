import { DEMO_QUESTIONS } from '../data/demoQuestions';
import { createLocaleRepository } from './localeRepository';
import { createQuestionRepository } from './questionRepository';
import { createResultRepository } from './resultRepository';
import { createSessionRepository } from './sessionRepository';
import { createBrowserStore } from './storage';

const store = createBrowserStore();

export const sessionRepository = createSessionRepository(store);
export const questionRepository = createQuestionRepository(store, DEMO_QUESTIONS);
export const localeRepository = createLocaleRepository(store);
export const resultRepository = createResultRepository(store);
