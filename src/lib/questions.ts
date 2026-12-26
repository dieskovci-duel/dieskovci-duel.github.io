import slovak from '../data/questions.json';
import opentdb from '../data/opentdb.json';
import type { Question } from './engine.ts';

/** Otázky, ktoré sú súčasťou hry. */
export const bank = [...slovak, ...opentdb] as Question[];
export const bankCategories = [...new Set(bank.map((q) => q.cat))];
