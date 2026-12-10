/**
 * The sections of the landing page, in order. The top bar, the scroll rail and the sections themselves
 * all read from this list so they cannot disagree.
 */
export const SECTIONS = [
  { id: 'top', label: 'Start' },
  { id: 'how', label: 'How it works' },
  { id: 'delivery', label: 'Ways to deliver' },
  { id: 'roles', label: 'Roles' },
  { id: 'lifecycle', label: 'Lifecycle' },
  { id: 'organization', label: 'Organization' },
  { id: 'security', label: 'Security' },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'];

export const REPO_URL = 'https://github.com/Exohubb/KeyRelay';
