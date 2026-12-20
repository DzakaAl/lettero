<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	let { data, form } = $props();
	const s = $derived(data.settings);
	const res = $derived(form as { ok?: string; error?: string; form?: string } | null);
	const mine = (n: 'penerusan' | 'balasan' | 'label') => (res && res.form === n ? res : null);
	const pwRes = $derived(res && res.form !== 'penerusan' && res.form !== 'balasan' && res.form !== 'label' ? res : null);

	type Tab = 'akun' | 'label' | 'penerusan' | 'balasan';
	const tabs = $derived.by((): [Tab, string][] => {
		if (data.wajib) return [['akun', 'Akun dan keamanan']];
		const t: [Tab, string][] = [['akun', 'Akun dan keamanan']];
		if (data.labelsOn) t.push(['label', 'Label']);
		t.push(['penerusan', 'Penerusan'], ['balasan', 'Balasan otomatis']);
		return t;
	});
	// ?tab=label&baru=1 (from the sidebar) opens the Label tab and its "new" modal.
	const wantTab = page.url.searchParams.get('tab');
	let tab = $state<Tab>(wantTab === 'label' || wantTab === 'penerusan' || wantTab === 'balasan' ? wantTab : 'akun');

	// One modal per label action: create, edit, delete.
	type LabelModal = { mode: 'baru' } | { mode: 'ubah'; name: string; from: string; subject: string } | { mode: 'hapus'; name: string };
	let lm = $state<LabelModal | null>(page.url.searchParams.get('baru') === '1' ? { mode: 'baru' } : null);
	$effect(() => {
		// Sidebar "+" while already on this page: follow the new query.
		const sp = page.url.searchParams;
		if (sp.get('tab') === 'label') tab = 'label';
		if (sp.get('baru') === '1') lm = { mode: 'baru' };
	});
	let lbusy = $state(false);
	const labelEnh = () => {
		lbusy = true;
		return async ({ update, result }: { update: (o?: { reset?: boolean }) => Promise<void>; result: { type: string } }) => {
			await update({ reset: false });
			lbusy = false;
			if (result.type === 'success') lm = null;
		};
	};
	const rule = (l: { from: string[]; subject: string[] }) => [l.from.length ? `Dari ${l.from.join(', ')}` : '', l.subject.length ? `Subjek: ${l.subject.join(', ')}` : ''].filter(Boolean).join('  \u00b7  ');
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
		{#if tab === 'akun'}
			<div class={row}>
				<div class={lab}>Nama tampilan<p class={help}>Hanya admin yang bisa mengubahnya</p></div>
				<div class="text-sm">{s?.name || data.user.email.split('@')[0]}{#if data.user.isAdmin} <span class="ml-2 rounded bg-accent-soft px-1.5 py-px text-[10px] font-medium text-accent">Admin</span>{/if}</div>
			</div>
			<form method="POST" action="?/sandi" use:enhance={enh} oninput={() => (dirty = true)}>
				{#if pwRes?.ok}<p role="status" class="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{pwRes.ok}</p>{/if}
				{#if pwRes?.error}<p role="alert" class="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{pwRes.error}</p>{/if}
				<div class={row}><label for="p0" class={lab}>Password sekarang<p class={help}>Untuk memastikan ini memang Anda</p></label><div><input id="p0" name="sekarang" type="password" autocomplete="current-password" required class={input} /></div></div>
				<div class={row}><label for="p1" class={lab}>Password baru<p class={help}>Minimal 10 karakter</p></label><div><input id="p1" name="password" type="password" autocomplete="new-password" required class={input} /></div></div>
				<div class={row}><label for="p2" class={lab}>Ulangi password baru</label><div><input id="p2" name="konfirmasi" type="password" autocomplete="new-password" required class={input} /></div></div>
				{@render buttons()}
			</form>
		{:else if tab === 'label' && data.labelsOn}
			<div class="flex max-w-3xl flex-wrap items-center justify-between gap-3 py-5">
				<p class="max-w-xl text-sm text-zinc-600">Email yang cocok dengan aturan masuk ke label, bukan ke Kotak Masuk.</p>
				<button type="button" onclick={() => (lm = { mode: 'baru' })} class="flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-white hover:bg-[#0a4bb5]"><Icon name="plus" class="size-4" /> Label baru</button>
			</div>
			{#if mine('label')?.ok}<p role="status" class="mb-4 max-w-3xl rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{mine('label')?.ok}</p>{/if}
			{#if mine('label')?.error && !lm}<p role="alert" class="mb-4 max-w-3xl rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{mine('label')?.error}</p>{/if}
			{#if data.labels.length}
				<ul class="max-w-3xl divide-y divide-zinc-200/70 border-y border-zinc-200/70">
					{#each data.labels as l (l.name)}
						<li class="flex items-center gap-3 py-3">
							<span class="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent"><Icon name="label" class="size-5" /></span>
							<div class="min-w-0 flex-1">
								<p class="truncate text-sm font-medium">{l.name}</p>
								<p class="truncate text-xs text-zinc-500">{rule(l)}</p>
							</div>
							<button type="button" class="grid size-10 shrink-0 place-items-center rounded-full text-zinc-600 hover:bg-zinc-100" aria-label="Ubah label {l.name}" title="Ubah" onclick={() => (lm = { mode: 'ubah', name: l.name, from: l.from.join(', '), subject: l.subject.join(', ') })}><Icon name="edit" class="size-4" /></button>
							<button type="button" class="grid size-10 shrink-0 place-items-center rounded-full text-red-700 hover:bg-red-500/15" aria-label="Hapus label {l.name}" title="Hapus" onclick={() => (lm = { mode: 'hapus', name: l.name })}><Icon name="sampah" class="size-4" /></button>
						</li>
					{/each}
				</ul>
			{:else}
				<div class="grid max-w-3xl place-items-center gap-2 rounded-2xl border border-dashed border-zinc-300 px-6 py-14 text-center text-zinc-500">
					<Icon name="label" class="size-12 text-zinc-300" />
					<p class="text-sm">Belum ada label.</p>
				</div>
			{/if}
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

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') lm = null; }} />

{#if lm && lm.mode !== 'hapus'}
	<div class="fixed inset-0 z-50 grid place-items-end bg-black/40 backdrop-blur-[2px] sm:place-items-center sm:p-4" role="presentation" onclick={() => (lm = null)}>
		<form method="POST" action={lm.mode === 'baru' ? '?/labelBaru' : '?/labelUbah'} use:enhance={labelEnh} class="flex max-h-[92dvh] w-full flex-col overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:max-w-md sm:rounded-3xl" onclick={(e) => e.stopPropagation()}>
			{#if lm.mode === 'ubah'}<input type="hidden" name="lama" value={lm.name} />{/if}
			<header class="flex items-start gap-4 px-6 pt-6">
				<span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/15 text-accent"><Icon name="label" class="size-5" /></span>
				<div class="min-w-0 flex-1"><h2 class="text-lg leading-tight font-medium">{lm.mode === 'baru' ? 'Label baru' : 'Ubah label'}</h2><p class="mt-1 truncate text-sm text-zinc-500">Isi nama dan minimal satu aturan.</p></div>
				<button type="button" onclick={() => (lm = null)} class="-mt-1 -mr-2 grid size-9 shrink-0 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100" aria-label="Tutup"><Icon name="x" class="size-5" /></button>
			</header>
			<div class="space-y-4 px-6 py-5">
			{#if mine('label')?.error}<p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{mine('label')?.error}</p>{/if}
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Nama label</span><input name="nama" required maxlength="40" autocomplete="off" value={lm.mode === 'ubah' ? lm.name : ''} placeholder="Promo" class="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/25" /></label>
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Email dari</span><input name="dari" autocomplete="off" autocapitalize="none" spellcheck="false" value={lm.mode === 'ubah' ? lm.from : ''} placeholder="promo@toko.com, @tokopedia.com" class="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/25" /><span class="mt-1 block text-xs text-zinc-500">Alamat email, atau domain diawali @. Pisahkan dengan koma.</span></label>
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Subjek mengandung</span><input name="subjek" autocomplete="off" value={lm.mode === 'ubah' ? lm.subject : ''} placeholder="diskon, voucher" class="h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/25" /><span class="mt-1 block text-xs text-zinc-500">Kata atau frasa. Pisahkan dengan koma.</span></label>
			<label class="flex items-start gap-3 text-sm"><input type="checkbox" name="terapkan" class="mt-0.5 size-4 accent-accent" /><span>Pindahkan juga email yang sudah ada di Kotak Masuk</span></label>
			</div>
			<footer class="mt-auto flex flex-col-reverse gap-2 border-t border-zinc-100 bg-zinc-50/80 px-6 py-4 sm:flex-row sm:justify-end">
				<button type="button" onclick={() => (lm = null)} class="h-11 rounded-full px-5 text-sm font-medium text-zinc-700 hover:bg-zinc-200/70 sm:h-10">Batal</button>
				<button disabled={lbusy} class="h-11 rounded-full bg-accent px-6 text-sm font-medium text-white hover:brightness-110 disabled:opacity-60 sm:h-10">{lbusy ? 'Menyimpan...' : 'Simpan'}</button>
			</footer>
		</form>
	</div>
{/if}

{#if lm && lm.mode === 'hapus'}
	<div class="fixed inset-0 z-50 grid place-items-end bg-black/40 backdrop-blur-[2px] sm:place-items-center sm:p-4" role="presentation" onclick={() => (lm = null)}>
		<form method="POST" action="?/labelHapus" use:enhance={labelEnh} class="flex max-h-[92dvh] w-full flex-col overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:max-w-md sm:rounded-3xl" onclick={(e) => e.stopPropagation()}>
			<input type="hidden" name="lama" value={lm.name} />
			<header class="flex items-start gap-4 px-6 pt-6">
				<span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-red-500/15 text-red-600"><Icon name="sampah" class="size-5" /></span>
				<div class="min-w-0 flex-1"><h2 class="text-lg leading-tight font-medium">Hapus label</h2><p class="mt-1 truncate text-sm text-zinc-500">{lm.name}</p></div>
				<button type="button" onclick={() => (lm = null)} class="-mt-1 -mr-2 grid size-9 shrink-0 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100" aria-label="Tutup"><Icon name="x" class="size-5" /></button>
			</header>
			<div class="space-y-4 px-6 py-5">
			<p class="text-sm text-zinc-600">Email baru akan masuk ke Kotak Masuk lagi.</p>
			<label class="flex items-start gap-3 text-sm"><input type="checkbox" name="pindah" checked class="mt-0.5 size-4 accent-accent" /><span>Pindahkan email di label ini ke Kotak Masuk<span class="block text-xs text-zinc-500">Jika tidak dicentang, email di label ikut terhapus.</span></span></label>
			{#if mine('label')?.error}<p role="alert" class="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-700">{mine('label')?.error}</p>{/if}
			</div>
			<footer class="mt-auto flex flex-col-reverse gap-2 border-t border-zinc-100 bg-zinc-50/80 px-6 py-4 sm:flex-row sm:justify-end">
				<button type="button" onclick={() => (lm = null)} class="h-11 rounded-full px-5 text-sm font-medium text-zinc-700 hover:bg-zinc-200/70 sm:h-10">Batal</button>
				<button disabled={lbusy} class="h-11 rounded-full bg-red-600 px-6 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60 sm:h-10">{lbusy ? 'Menghapus...' : 'Hapus label'}</button>
			</footer>
		</form>
	</div>
{/if}
