import type { Department } from '../types/domain';

/** Lista editable. Los nombres visibles viven en los diccionarios i18n. */
export const DEPARTMENTS: readonly Department[] = [
  { id: 'it', labelKey: 'departments.it' },
  { id: 'marketing', labelKey: 'departments.marketing' },
  { id: 'sales', labelKey: 'departments.sales' },
  { id: 'finance', labelKey: 'departments.finance' },
  { id: 'hr', labelKey: 'departments.hr' },
  { id: 'operations', labelKey: 'departments.operations' },
  { id: 'management', labelKey: 'departments.management' },
];

export const DEPARTMENT_IDS: readonly string[] = DEPARTMENTS.map((department) => department.id);
