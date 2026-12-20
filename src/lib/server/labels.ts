import { UserError } from './errors';
import { getLabels, setLabels, isStalwart } from './backend';
import { createLabelMailbox, renameLabelMailbox, deleteLabelMailbox, listMailboxPaths, fileInboxInto, type Creds } from './imap';
import { validateLabel, ruleMatches, sameName, MAX_LABELS, type LabelInput } from './label-rules';
import type { LabelMeta } from './store';

/** One change at a time per account: every change reads, edits and rewrites the whole label list. */
const chains = new Map<string, Promise<unknown>>();
function serial<T>(email: string, fn: () => Promise<T>): Promise<T> {
	const prev = chains.get(email) ?? Promise.resolve();
	const run = prev.then(fn, fn);
	const tail = run.catch(() => {});
	chains.set(email, tail);
	void tail.then(() => {
		if (chains.get(email) === tail) chains.delete(email);
	});
	return run;
}

function need() {
	if (!isStalwart()) throw new UserError('Label belum tersedia di server email ini.');
}

const taken = (paths: string[], name: string) => paths.some((p) => sameName(p, name));

export async function addLabel(creds: Creds, input: LabelInput, applyToInbox: boolean): Promise<{ moved: number }> {
	need();
	return serial(creds.email, async () => {
		const labels = await getLabels(creds.email);
		if (labels.length >= MAX_LABELS) throw new UserError(`Maksimal ${MAX_LABELS} label`);
		const v = validateLabel(input, labels);
		if (!v.ok) throw new UserError(v.error);
		if (taken(await listMailboxPaths(creds), v.value.name)) throw new UserError('Sudah ada folder dengan nama itu. Pilih nama lain.');
		await createLabelMailbox(creds, v.value.name);
		try {
			await setLabels(creds.email, [...labels, v.value]);
		} catch (e) {
			await deleteLabelMailbox(creds, v.value.name, false).catch(() => {});
			throw e;
		}
		return { moved: applyToInbox ? await fileInboxInto(creds, v.value.name, (f, s) => ruleMatches(v.value, f, s)) : 0 };
	});
}

export async function editLabel(creds: Creds, oldName: string, input: LabelInput, applyToInbox: boolean): Promise<{ moved: number }> {
	need();
	return serial(creds.email, async () => {
		const labels = await getLabels(creds.email);
		const at = labels.findIndex((l) => l.name === oldName);
		if (at < 0) throw new UserError('Label tidak ditemukan. Mungkin sudah dihapus.');
		const v = validateLabel(input, labels.filter((_, i) => i !== at));
		if (!v.ok) throw new UserError(v.error);
		const next = labels.map((l, i) => (i === at ? v.value : l));
		const paths = await listMailboxPaths(creds);
		const had = paths.includes(oldName);
		const renamed = v.value.name !== oldName;
		if (renamed && taken(paths.filter((p) => p !== oldName), v.value.name)) throw new UserError('Sudah ada folder dengan nama itu. Pilih nama lain.');
		// A label whose folder vanished (deleted in another app) gets a fresh folder instead of failing.
		if (!had) await createLabelMailbox(creds, v.value.name);
		else if (renamed) await renameLabelMailbox(creds, oldName, v.value.name);
		try {
			await setLabels(creds.email, next);
		} catch (e) {
			if (!had) await deleteLabelMailbox(creds, v.value.name, false).catch(() => {});
			else if (renamed) await renameLabelMailbox(creds, v.value.name, oldName).catch(() => {});
			throw e;
		}
		return { moved: applyToInbox ? await fileInboxInto(creds, v.value.name, (f, s) => ruleMatches(v.value, f, s)) : 0 };
	});
}

export async function removeLabel(creds: Creds, name: string, moveBack: boolean): Promise<void> {
	need();
	await serial(creds.email, async () => {
		const labels = await getLabels(creds.email);
		if (!labels.some((l) => l.name === name)) throw new UserError('Label sudah tidak ada.');
		// Rules first, so no new mail lands in a folder that is about to disappear.
		await setLabels(creds.email, labels.filter((l) => l.name !== name));
		await deleteLabelMailbox(creds, name, moveBack);
	});
}

export type { LabelMeta };
