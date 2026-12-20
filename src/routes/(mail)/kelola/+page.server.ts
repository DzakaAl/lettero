import { loadAdminPage, adminActions } from '#lib/server/admin';

export const load = (event) => loadAdminPage(event);
export const actions = adminActions;
