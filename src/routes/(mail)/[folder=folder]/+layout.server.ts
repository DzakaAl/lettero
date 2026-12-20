import { loadList } from '#lib/server/listing';
import type { ViewKey } from '#lib/server/imap';

export const load = async (event) => ({ list: await loadList(event, event.params.folder as ViewKey) });
