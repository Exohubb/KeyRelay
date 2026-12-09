/**
 * Escapes user text so it can be used safely inside a MongoDB regular expression.
 */
export const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
