<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from './Icon.svelte';
	import { fmtBytes } from '#lib/format';

	type Pre = { to: string; cc: string; subject: string; body: string; inReplyTo?: string; references?: string[]; fwd?: string };
	let { pre, keyId, draftUid = null, fwdNames = [], action = '/tulis', onDiscard, compact = false }: { pre: Pre; keyId: string; draftUid?: number | null; fwdNames?: string[]; action?: string; onDiscard: () => void; compact?: boolean } = $props();

	let busy = $state(false);
	let error = $state('');
	let showCc = $state(!!pre.cc);
	let showBcc = $state(false);
	let files = $state<FileList | null>(null);
	const total = $derived(files ? [...files].reduce((n, f) => n + f.size, 0) : 0);
	const field = 'h-10 min-w-0 flex-1 bg-transparent text-sm outline-none';
	const row = 'flex items-center gap-2 border-b border-zinc-100 px-4';
</script>

<form
	method="POST"
	enctype="multipart/form-data"
	action="{action}?/kirim"
	class="flex h-full min-h-0 flex-col bg-white"
	use:enhance={() => {
		busy = true;
		error = '';
		return async ({ result, update }) => {
			busy = false;
			if (result.type === 'failure') error = String((result.data as { error?: string })?.error ?? 'Terjadi kesalahan. Coba lagi.');
			else await update({ reset: false });
		};
	}}
>
	<input type="hidden" name="key" value={keyId} />
	<input type="hidden" name="draftUid" value={draftUid ?? ''} />
	<input type="hidden" name="inReplyTo" value={pre.inReplyTo ?? ''} />
	<input type="hidden" name="references" value={(pre.references ?? []).join(' ')} />
	<input type="hidden" name="fwd" value={pre.fwd ?? ''} />

	<div class="min-h-0 flex-1 overflow-y-auto">
		{#if error}<p role="alert" class="m-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>{/if}
		<label class={row}>
			<span class="w-14 shrink-0 text-sm text-zinc-500">Kepada</span>
			<input name="to" value={pre.to} autocomplete="off" aria-label="Kepada" class={field} />
			{#if !showCc || !showBcc}
				<span class="flex shrink-0 gap-2 text-xs text-zinc-500">
					{#if !showCc}<button type="button" class="hover:underline" onclick={() => (showCc = true)}>Cc</button>{/if}
					{#if !showBcc}<button type="button" class="hover:underline" onclick={() => (showBcc = true)}>Bcc</button>{/if}
				</span>
			{/if}
		</label>
		{#if showCc}<label class={row}><span class="w-14 shrink-0 text-sm text-zinc-500">Cc</span><input name="cc" value={pre.cc} autocomplete="off" aria-label="Cc" class={field} /></label>{/if}
		{#if showBcc}<label class={row}><span class="w-14 shrink-0 text-sm text-zinc-500">Bcc</span><input name="bcc" autocomplete="off" aria-label="Bcc" class={field} /></label>{/if}
		<label class={row}><span class="w-14 shrink-0 text-sm text-zinc-500">Subjek</span><input name="subject" value={pre.subject} aria-label="Subjek" class={field} /></label>
		<textarea name="body" aria-label="Isi pesan" class="block w-full resize-none bg-transparent px-4 py-3 text-sm leading-relaxed outline-none {compact ? 'min-h-40' : 'min-h-[16rem]'}">{pre.body}</textarea>

		{#if fwdNames.length}<p class="px-4 pb-2 text-xs text-zinc-500">Lampiran yang ikut diteruskan: {fwdNames.join(', ')}</p>{/if}
		{#if files && files.length}
			<ul class="flex flex-wrap gap-2 px-4 pb-3">
				{#each [...files] as f (f.name + f.size)}
					<li class="flex max-w-full items-center gap-2 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs"><Icon name="file" class="size-4 shrink-0" /><span class="truncate">{f.name}</span><span class="shrink-0 text-zinc-500">{fmtBytes(f.size)}</span></li>
				{/each}
			</ul>
			{#if total > 25 * 1024 * 1024}<p class="px-4 pb-2 text-xs text-red-700">Lampiran terlalu besar (maks. 25 MB)</p>{/if}
		{/if}
	</div>

	<div class="flex h-14 shrink-0 items-center gap-1 border-t border-zinc-100 px-3">
		<button type="submit" disabled={busy} class="h-10 rounded-full bg-accent px-6 text-sm font-medium text-white hover:bg-[#0a4bb5] disabled:opacity-60">{busy ? 'Mengirim...' : 'Kirim'}</button>
		<label class="grid size-10 cursor-pointer place-items-center rounded-full hover:bg-zinc-100" title="Lampirkan berkas" aria-label="Lampirkan berkas">
			<Icon name="clip" class="size-5" />
			<input type="file" name="files" multiple bind:files class="sr-only" />
		</label>
		<button type="submit" formaction="{action}?/simpan" disabled={busy} class="h-10 rounded-full px-3 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-60">Simpan draf</button>
		<button type="button" onclick={onDiscard} class="ml-auto grid size-10 place-items-center rounded-full hover:bg-zinc-100" title="Buang" aria-label="Buang"><Icon name="sampah" class="size-5" /></button>
	</div>
</form>
