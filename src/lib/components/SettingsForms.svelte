<script lang="ts">
	import { enhance } from '$app/forms';

	type S = { fwdOn: boolean; fwdTo: string; fwdKeep: boolean; replyOn: boolean; replySubject: string; replyBody: string; replyStart: string; replyEnd: string };
	type Res = { ok?: string; error?: string; form?: string; email?: string } | null | undefined;
	let { s, section, email = null, res, base = '' }: { s: S; section: 'penerusan' | 'balasan'; email?: string | null; res: Res; base?: string } = $props();
	const mine = $derived(res && res.form === section && (email === null || res.email === email) ? res : null);
	const input = 'w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/25';
	let busy = $state(false);
	// svelte-ignore state_referenced_locally
	let fwdOn = $state(s.fwdOn);
	// svelte-ignore state_referenced_locally
	let replyOn = $state(s.replyOn);
</script>

<form method="POST" action="{base}?/{section}" use:enhance={() => { busy = true; return async ({ update }) => { await update({ reset: false }); busy = false; }; }} class="space-y-4">
	{#if email}<input type="hidden" name="email" value={email} />{/if}
	{#if mine?.ok}<p role="status" class="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{mine.ok}</p>{/if}
	{#if mine?.error}<p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{mine.error}</p>{/if}

	{#if section === 'penerusan'}
		<label class="flex items-center gap-3 text-sm"><input type="checkbox" name="aktif" bind:checked={fwdOn} class="size-4 accent-accent" /> Teruskan email masuk ke alamat lain</label>
		<label class="block text-sm"><span class="mb-1 block text-zinc-600">Alamat tujuan (pisahkan dengan koma)</span><input name="tujuan" value={s.fwdTo} disabled={!fwdOn} placeholder="nama@contoh.com" class="{input} disabled:bg-zinc-50 disabled:text-zinc-400" /></label>
		<label class="flex items-center gap-3 text-sm"><input type="checkbox" name="simpan" checked={s.fwdKeep} class="size-4 accent-accent" /> Simpan juga salinan di kotak masuk ini</label>
	{:else}
		<label class="flex items-center gap-3 text-sm"><input type="checkbox" name="aktif" bind:checked={replyOn} class="size-4 accent-accent" /> Kirim balasan otomatis</label>
		<label class="block text-sm"><span class="mb-1 block text-zinc-600">Subjek</span><input name="subjek" value={s.replySubject} class={input} /></label>
		<label class="block text-sm"><span class="mb-1 block text-zinc-600">Pesan</span><textarea name="isi" rows="4" class={input}>{s.replyBody}</textarea></label>
		<div class="grid grid-cols-2 gap-3">
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Mulai</span><input type="date" name="mulai" value={s.replyStart} class={input} /></label>
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Selesai</span><input type="date" name="selesai" value={s.replyEnd} class={input} /></label>
		</div>
	{/if}
	<button disabled={busy} class="h-10 rounded-full bg-accent px-6 text-sm font-medium text-white hover:bg-[#0a4bb5] disabled:opacity-60">Simpan</button>
</form>
