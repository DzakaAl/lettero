import { changeOwnPassword, loadSelf, saveOwnForward, saveOwnReply } from '#lib/server/admin-self';

export const load = (event) => loadSelf(event);
export const actions = { sandi: changeOwnPassword, penerusan: saveOwnForward, balasan: saveOwnReply };
