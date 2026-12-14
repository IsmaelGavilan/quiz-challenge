export const QUALIFYING_PER_GROUP = 3;

export const QUALIFYING_GROUPS = [
  { slug: 'administracion-direccion', name: 'Administración y dirección' },
  { slug: 'unidades-estrategicas', name: 'Unidades estratégicas' },
  { slug: 'servicios-generales', name: 'Servicios generales' },
  { slug: 'investigacion', name: 'Investigación' },
  { slug: 'cultura-general-icmab', name: 'Cultura general del ICMAB' },
] as const;

/** Cultura general es un grupo de preguntas, no un departamento del registro. */
export const REGISTRATION_GROUPS = QUALIFYING_GROUPS.filter(
  (group) => group.slug !== 'cultura-general-icmab',
);

export const QUALIFYING_QUESTION_COUNT = QUALIFYING_GROUPS.length * QUALIFYING_PER_GROUP;
