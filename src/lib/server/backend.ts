/**
 * Picks the account backend from config (MAIL_BACKEND=mailu|stalwart). Everything outside this file
 * imports from here, never from mailu.ts / stalwart.ts directly.
 */
import { getConfig } from './config';
import * as mailu from './mailu';
import * as stalwart from './stalwart';

export { MailuUnavailable } from './mailu';
export { MailuUnavailable as BackendUnavailable } from './mailu';
export type { MailuUser, MailuAlias } from './mailu';
export type { MailuUser as MailUser, MailuAlias as MailAlias } from './mailu';
export type { SpamGlobal } from './stalwart';
export type { LabelMeta } from './store';

const impl = () => (getConfig().backend === 'stalwart' ? stalwart : mailu);
export const isStalwart = () => getConfig().backend === 'stalwart';

export const getUser = (email: string) => impl().getUser(email);
export const listUsers = () => impl().listUsers();
export const createUser: typeof mailu.createUser = (i) => impl().createUser(i);
export const setPassword = (email: string, password: string) => impl().setPassword(email, password);
export const setActive = (email: string, active: boolean, newPassword?: string) => impl().setActive(email, active, newPassword);
export const deleteUser = (email: string) => impl().deleteUser(email);
export const updateUser = (email: string, patch: Record<string, unknown>) => impl().updateUser(email, patch);
export const listAliases = () => impl().listAliases();
export const getAlias = (email: string) => impl().getAlias(email);
export const createAlias: typeof mailu.createAlias = (a) => impl().createAlias(a);
export const updateAlias: typeof mailu.updateAlias = (email, a) => impl().updateAlias(email, a);
export const deleteAlias = (email: string) => impl().deleteAlias(email);

/** Global spam filter (Stalwart only). Null for Mailu, which keeps per-account settings. */
export const getSpamGlobal = () => (isStalwart() ? stalwart.getSpamGlobal() : Promise.resolve(null));
export const setSpamGlobal = (v: stalwart.SpamGlobal) => stalwart.setSpamGlobal(v);

/** Labels (Stalwart only, they need Sieve). Empty list for Mailu. */
export const getLabels = (email: string) => (isStalwart() ? stalwart.getLabels(email) : Promise.resolve([]));
export const setLabels = (email: string, labels: import('./store').LabelMeta[]) => stalwart.setLabels(email, labels);
