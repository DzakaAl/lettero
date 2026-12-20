import { loadLabelList } from '#lib/server/listing';

export const load = async (event) => ({ list: await loadLabelList(event, event.params.nama) });
