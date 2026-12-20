<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import { fmtBytes } from '#lib/format';
	let { data, form } = $props();
	const s = $derived(data.settings);
	const res = $derived(form as { ok?: string; error?: string; form?: string } | null);
	const mine = (n: 'penerusan' | 'balasan') => (res && res.form === n ? res : null);
	const pwRes = $derived(res && res.form !== 'penerusan' && res.form !== 'balasan' ? res : null);

	const tabs = $derived(
		data.wajib
			? ([['akun', 'Akun dan keamanan']] as const)
			: ([['umum', 'Umum'], ['akun', 'Akun dan keamanan'], ['penerusan', 'Penerusan'], ['balasan', 'Balasan otomatis']] as const)
	);
	// svelte-ignore state_referenced_locally
	let tab = $state<'umum' | 'akun' | 'penerusan' | 'balasan'>(data.wajib ? 'akun' : 'umum');
	let dirty = $state(false);
	let busy = $state(false);
	// svelte-ignore state_referenced_locally
	let fwdOn = $state(s?.fwdOn ?? false);
	// svelte-ignore state_referenced_locally
	let replyOn = $state(s?.replyOn ?? false);
	const pick = (k: typeof tab) => {
		tab = k;
		dirty = false;
	};
	const input = 'w-full max-w-2xl rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/25 disabled:bg-zinc-50 disabled:text-zinc-400';
	const row = 'grid gap-2 border-b border-zinc-200/70 py-5 md:grid-cols-[220px_minmax(0,1fr)] md:gap-8';
	const lab = 'text-sm font-medium';
	const help = 'mt-0.5 text-xs font-normal text-zinc-500';
	const enh = () => {
		busy = true;
		return async ({ update, result }: { update: (o?: { reset?: boolean }) => Promise<void>; result: { type: string } }) => {
			await update({ reset: false });
			busy = false;
			if (result.type === 'success') dirty = false;
		};
	};
</script>

<svelte:head><title>Setelan - Lettero</title></svelte:head>

<div class="flex h-full flex-col overflow-y-auto bg-white">
	<div class="flex h-16 shrink-0 items-center px-4 md:px-8"><h1 class="text-[22px]">Setelan</h1></div>
	<nav class="flex shrink-0 gap-1 overflow-x-auto border-b border-zinc-200 px-2 [scrollbar-width:none] md:px-6" aria-label="Setelan">
		{#each tabs as [k, l] (k)}
			<button type="button" onclick={() => pick(k)} aria-current={tab === k} class="h-12 shrink-0 border-b-[3px] px-3 text-sm md:px-4 {tab === k ? 'border-accent font-medium text-accent' : 'border-transparent text-zinc-600 hover:bg-zinc-50'}">{#if l === 'Balasan otomatis'}<span class="md:hidden">Balasan</span><span class="max-md:hidden">{l}</span>{:else if l === 'Akun dan keamanan'}<span class="md:hidden">Akun</span><span class="max-md:hidden">{l}</span>{:else}{l}{/if}</button>
		{/each}
	</nav>

	{#if data.wajib}
		<p role="alert" class="mx-4 mt-4 flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 md:mx-8"><Icon name="key" class="size-5 shrink-0" /> Admin meminta Anda mengganti password sebelum memakai email.</p>
	{/if}

	<div class="flex-1 px-4 pb-8 md:px-8">
		{#if tab === 'umum'}
			<div class={row}>
				<div class={lab}>Alamat email<p class={help}>Alamat yang Anda pakai untuk masuk</p></div>
				<div class="text-sm">{data.user.email}{#if data.user.isAdmin} <span class="ml-2 rounded bg-accent-soft px-1.5 py-px text-[10px] font-medium text-accent">Admin</span>{/if}</div>
			</div>
			<div class={row}>
				<div class={lab}>Nama tampilan<p class={help}>Hanya admin yang bisa mengubahnya</p></div>
				<div class="text-sm">{s?.name || data.user.email.split('@')[0]}</div>
			</div>
			<div class={row}>
				<div class={lab}>Penyimpanan<p class={help}>Ruang yang terpakai oleh semua folder</p></div>
				{#if s}
					<div class="max-w-2xl">
						<div class="h-2 overflow-hidden rounded-full bg-zinc-200"><div class="h-full rounded-full {s.quota && s.used / s.quota >= 0.9 ? 'bg-red-600' : 'bg-accent'}" style="width: {s.quota ? Math.min(100, (s.used / s.quota) * 100) : 3}%"></div></div>
						<p class="mt-2 text-sm text-zinc-600">{fmtBytes(s.used)} {s.quota ? `dari ${fmtBytes(s.quota)}` : 'terpakai (Tanpa batas)'}</p>
					</div>
				{:else}<div class="text-sm text-zinc-500">Tidak tersedia</div>{/if}
			</div>
		{:else if tab === 'akun'}
			<form method="POST" action="?/sandi" use:enhance={enh} oninput={() => (dirty = true)}>
				{#if pwRes?.ok}<p role="status" class="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{pwRes.ok}</p>{/if}
				{#if pwRes?.error}<p role="alert" class="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{pwRes.error}</p>{/if}
				<div class={row}><label for="p0" class={lab}>Password sekarang<p class={help}>Untuk memastikan ini memang Anda</p></label><div><input id="p0" name="sekarang" type="password" autocomplete="current-password" required class={input} /></div></div>
				<div class={row}><label for="p1" class={lab}>Password baru<p class={help}>Minimal 10 karakter</p></label><div><input id="p1" name="password" type="password" autocomplete="new-password" required class={input} /></div></div>
				<div class={row}><label for="p2" class={lab}>Ulangi password baru</label><div><input id="p2" name="konfirmasi" type="password" autocomplete="new-password" required class={input} /></div></div>
				{@render buttons()}
			</form>
		{:else if tab === 'penerusan' && s}
			<form method="POST" action="?/penerusan" use:enhance={enh} oninput={() => (dirty = true)} onreset={() => { fwdOn = s.fwdOn; dirty = false; }}>
				{#if mine('penerusan')?.ok}<p role="status" class="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{mine('penerusan')?.ok}</p>{/if}
				{#if mine('penerusan')?.error}<p role="alert" class="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{mine('penerusan')?.error}</p>{/if}
				<div class={row}>
					<div class={lab}>Penerusan<p class={help}>Salinan email masuk dikirim ke alamat lain</p></div>
					<div class="space-y-3 text-sm">
						<label class="flex items-center gap-3"><input type="checkbox" name="aktif" bind:checked={fwdOn} class="size-4 accent-accent" /> Teruskan email masuk</label>
						<textarea name="tujuan" rows="3" disabled={!fwdOn} placeholder="nama@contoh.com, satu lagi@contoh.com" class={input}>{s.fwdTo}</textarea>
					</div>
				</div>
				<div class={row}>
					<div class={lab}>Salinan<p class={help}>Tetap simpan email di sini setelah diteruskan</p></div>
					<label class="flex items-center gap-3 text-sm"><input type="checkbox" name="simpan" checked={s.fwdKeep} class="size-4 accent-accent" /> Simpan salinan di Kotak Masuk</label>
				</div>
				{@render buttons()}
			</form>
		{:else if tab === 'balasan' && s}
			<form method="POST" action="?/balasan" use:enhance={enh} oninput={() => (dirty = true)} onreset={() => { replyOn = s.replyOn; dirty = false; }}>
				{#if mine('balasan')?.ok}<p role="status" class="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{mine('balasan')?.ok}</p>{/if}
				{#if mine('balasan')?.error}<p role="alert" class="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{mine('balasan')?.error}</p>{/if}
				<div class={row}>
					<div class={lab}>Balasan otomatis<p class={help}>Dikirim ke orang yang menulis kepada Anda</p></div>
					<div class="space-y-2 text-sm">
						<label class="flex items-center gap-3"><input type="radio" name="aktif" value="off" checked={!replyOn} onchange={() => (replyOn = false)} class="size-4 accent-accent" /> Balasan otomatis mati</label>
						<label class="flex items-center gap-3"><input type="radio" name="aktif" value="on" checked={replyOn} onchange={() => (replyOn = true)} class="size-4 accent-accent" /> Balasan otomatis aktif</label>
					</div>
				</div>
				<div class={row}>
					<div class={lab}>Tanggal<p class={help}>Kosongkan agar berlaku terus</p></div>
					<div class="flex flex-wrap items-center gap-3 text-sm">
						<input type="date" name="mulai" value={s.replyStart} aria-label="Mulai" class="h-10 w-44 rounded-lg border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/25" /> <span class="text-zinc-500">sampai</span> <input type="date" name="selesai" value={s.replyEnd} aria-label="Selesai" class="h-10 w-44 rounded-lg border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/25" />
					</div>
				</div>
				<div class={row}><label for="b1" class={lab}>Subjek</label><div><input id="b1" name="subjek" value={s.replySubject} class={input} /></div></div>
				<div class={row}><label for="b2" class={lab}>Pesan</label><div><textarea id="b2" name="isi" rows="6" class={input}>{s.replyBody}</textarea></div></div>
				{@render buttons()}
			</form>
		{:else}
			<p class="py-10 text-sm text-zinc-500">{data.unavailable ? 'Bagian ini sedang tidak tersedia. Coba lagi nanti.' : 'Tidak tersedia.'}</p>
		{/if}
	</div>
</div>

{#snippet buttons()}
	<div class="flex gap-3 py-5">
		<button disabled={!dirty || busy} class="h-10 rounded-full bg-accent px-6 text-sm font-medium text-white hover:bg-[#0a4bb5] disabled:opacity-50">Simpan perubahan</button>
		<button type="reset" disabled={!dirty || busy} class="h-10 rounded-full border border-zinc-300 px-6 text-sm hover:bg-zinc-50 disabled:opacity-50">Batal</button>
	</div>
{/snippet}
