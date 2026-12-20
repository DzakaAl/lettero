<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import SettingsForms from '#lib/components/SettingsForms.svelte';
	import PasswordPair from '#lib/components/PasswordPair.svelte';
	import { fmtBytes } from '#lib/format';
	import { acct } from '#lib/search.svelte';

	let { data, form } = $props();
	type U = (typeof data.users)[number];

	let tab = $state<'akun' | 'alias'>('akun');
	let filter = $state<'semua' | 'aktif' | 'nonaktif'>('semua');
	let adding = $state(false);
	let addingAlias = $state(false);
	let editAlias = $state<string | null>(null);
	let openEmail = $state<string | null>(null);
	let section = $state<'profil' | 'keamanan' | 'penerusan' | 'balasan' | 'spam'>('profil');
	let menu = $state<string | null>(null);

	const shown = $derived(
		data.users.filter((u) => (filter === 'semua' || (filter === 'aktif') === u.active) && (!acct.q || `${u.name} ${u.email}`.toLowerCase().includes(acct.q.toLowerCase())))
	);
	const current = $derived<U | null>(data.users.find((u) => u.email === openEmail) ?? null);
	const pct = (u: U) => (u.quota ? Math.min(100, Math.round((u.used / u.quota) * 100)) : 0);
	const input = 'h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/25';
	const card = 'rounded-2xl border border-zinc-200 bg-white';
	const mine = (n: string) => (form && (form as { form?: string }).form === n && (form as { email?: string }).email === openEmail ? (form as { ok?: string; error?: string }) : null);
	const maxUsed = $derived(Math.max(1, ...data.users.map((u) => u.used)));
	$effect(() => {
		if (form?.ok && (form as { form?: string }).form === 'tambah-ok') adding = false;
	});
	$effect(() => {
		// close add dialogs after a successful create
		if (form && 'ok' in form && form.ok && !(form as { form?: string }).form) {
			adding = false;
			addingAlias = false;
			editAlias = null;
		}
	});
	const swal = (t: string) => typeof window !== 'undefined' && confirm(t);
	const allTabs = [
		['profil', 'Profil'],
		['keamanan', 'Keamanan'],
		['penerusan', 'Penerusan'],
		['balasan', 'Balasan otomatis'],
		['spam', 'Spam']
	] as const;
	// Stalwart has one global spam filter, so the per-account Spam tab and POP3 switch do not exist there.
	const stalwart = $derived(data.backend === 'stalwart');
	const tabs = $derived(allTabs.filter(([k]) => !(stalwart && k === 'spam')));
	const spamForm = $derived(form && (form as { form?: string }).form === 'spamGlobal' ? (form as { ok?: string; error?: string }) : null);
</script>

<svelte:head><title>Kelola akun - Lettero</title></svelte:head>
<svelte:window onclick={() => (menu = null)} onkeydown={(e) => { if (e.key === 'Escape') { openEmail = null; adding = false; } }} />

<div class="flex h-full min-h-0 flex-col overflow-y-auto bg-[#fafbfd]">
	<div class="flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-zinc-100 bg-white px-4 py-2 md:px-6">
		<h1 class="text-xl">Kelola akun</h1>
		<div class="order-3 flex w-full rounded-full bg-zinc-100 p-0.5 text-sm md:order-none md:ml-4 md:w-auto">
			<button type="button" onclick={() => (tab = 'akun')} class="h-8 flex-1 rounded-full px-4 md:flex-none {tab === 'akun' ? 'bg-white shadow-sm' : 'text-zinc-600'}">Akun</button>
			<button type="button" onclick={() => (tab = 'alias')} class="h-8 flex-1 rounded-full px-4 md:flex-none {tab === 'alias' ? 'bg-white shadow-sm' : 'text-zinc-600'}">Alias <span class="text-xs text-zinc-500">{data.aliases.length}</span></button>
		</div>
		{#if !data.unavailable}
			<button type="button" onclick={() => (tab === 'akun' ? (adding = true) : (addingAlias = true))} class="ml-auto flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-white hover:bg-[#0a4bb5]"><Icon name="plus" class="size-4" /> {tab === 'akun' ? 'Tambah email' : 'Tambah alias'}</button>
		{/if}
	</div>

	{#if data.unavailable}
		<div class="m-6 grid flex-1 place-items-center rounded-2xl bg-white text-zinc-600">Sedang tidak tersedia. Coba lagi nanti.</div>
	{:else}
		{#if form?.ok && !(form as { form?: string }).form}<p role="status" class="mx-4 mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 md:mx-6">{form.ok}</p>{/if}
		{#if form?.error && !(form as { form?: string }).form}<p role="alert" class="mx-4 mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 md:mx-6">{form.error}</p>{/if}

		<div class="grid grid-cols-2 gap-3 p-4 md:p-6 md:pb-3 xl:grid-cols-4">
			{#each [['Total akun', String(data.stats.total), 'users'], ['Aktif', String(data.stats.active), 'check'], ['Nonaktif', String(data.stats.disabled), 'shield'], ['Terpakai', fmtBytes(data.stats.used), 'drive']] as [label, value, icon] (label)}
				<div class="{card} flex items-center gap-4 px-5 py-4">
					<span class="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent"><Icon name={icon} class="size-5" /></span>
					<div class="min-w-0"><p class="truncate text-2xl leading-7">{value}</p><p class="truncate text-xs text-zinc-500">{label}</p></div>
				</div>
			{/each}
		</div>

		<div class="grid shrink-0 gap-3 p-4 pt-1 md:px-6 md:pb-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-stretch">
			<div class="flex min-w-0 flex-col gap-3">
			{#if tab === 'akun'}
				<section class="{card} flex min-w-0 flex-col overflow-hidden">
					<div class="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 p-3"><p class="px-1 text-sm font-medium">Semua akun</p>
						
						<div class="flex rounded-full bg-zinc-100 p-0.5 text-sm" role="group" aria-label="Filter status">
							{#each [['semua', 'Semua'], ['aktif', 'Aktif'], ['nonaktif', 'Nonaktif']] as [k, l] (k)}
								<button type="button" onclick={() => (filter = k as typeof filter)} class="h-9 rounded-full px-4 {filter === k ? 'bg-white shadow-sm' : 'text-zinc-600'}">{l}</button>
							{/each}
						</div>
					</div>
					<div class="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_96px_48px] items-center gap-4 border-b border-zinc-100 px-4 py-2 text-xs text-zinc-500 md:grid"><span>Akun</span><span>Penyimpanan</span><span>Status</span><span></span></div>
					<ul>
						{#each shown as u (u.email)}
							<li class="relative grid cursor-pointer grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 border-b border-zinc-100 px-4 py-2.5 hover:bg-[#f5f8fd] md:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_96px_48px] md:gap-x-4 {openEmail === u.email ? 'bg-accent-soft/40' : ''}">
								<button type="button" class="flex min-w-0 items-center gap-3 text-left" onclick={() => { openEmail = u.email; section = 'profil'; }} aria-label="Buka detail {u.email}">
									<span class="grid size-9 shrink-0 place-items-center rounded-full text-sm text-white {u.active ? 'bg-accent' : 'bg-zinc-400'}">{(u.name || u.email)[0].toUpperCase()}</span>
									<span class="min-w-0"><span class="flex items-center gap-1.5 text-sm font-medium"><span class="truncate">{u.name || u.email.split('@')[0]}</span>{#if u.isAdmin}<span class="rounded bg-accent-soft px-1.5 py-px text-[10px] font-medium text-accent">Admin</span>{/if}</span><span class="block truncate text-xs text-zinc-500">{u.email}</span></span>
								</button>
								<div class="col-span-3 col-start-1 row-start-2 mt-1 min-w-0 md:mt-0 md:col-span-1 md:col-start-2 md:row-start-1">
									<div class="h-1.5 overflow-hidden rounded-full bg-zinc-200"><div class="h-full rounded-full {pct(u) >= 90 ? 'bg-red-600' : 'bg-accent'}" style="width: {u.quota ? pct(u) : 3}%"></div></div>
									<p class="mt-1 truncate text-xs text-zinc-500">{fmtBytes(u.used)} {u.quota ? `dari ${fmtBytes(u.quota)} (${pct(u)}%)` : '- Tanpa batas'}</p>
								</div>
								<span class="col-start-2 row-start-1 justify-self-end rounded-full px-2.5 py-0.5 text-xs font-medium md:col-start-3 md:justify-self-start {u.active ? 'bg-emerald-50 text-emerald-800' : 'bg-zinc-100 text-zinc-600'}">{u.active ? 'Aktif' : 'Nonaktif'}</span>
								<div class="relative col-start-3 row-start-1 justify-self-end md:col-start-4">
									<button type="button" class="grid size-9 place-items-center rounded-full hover:bg-zinc-200/70" aria-label="Menu {u.email}" title="Menu" onclick={(e) => { e.stopPropagation(); menu = menu === u.email ? null : u.email; }}><Icon name="more" class="size-5" /></button>
									{#if menu === u.email}
										<div class="absolute top-9 right-0 z-30 w-48 rounded-lg bg-white py-1 shadow-[0_4px_16px_rgba(0,0,0,.2)]" role="menu" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
											<button type="button" class="flex h-9 w-full items-center px-4 text-sm hover:bg-zinc-100" onclick={() => { openEmail = u.email; section = 'profil'; menu = null; }}>Buka detail</button>
											{#if !u.isAdmin && u.email !== data.me}
												<button type="button" class="flex h-9 w-full items-center px-4 text-sm hover:bg-zinc-100" onclick={() => { openEmail = u.email; section = 'keamanan'; menu = null; }}>Reset password</button>
												{#if u.active}
													<form method="POST" action="?/nonaktifkan" use:enhance onsubmit={(e) => { if (!swal(`Nonaktifkan ${u.email}? Ia tidak bisa masuk, tapi email tetap diterima.`)) e.preventDefault(); }}><input type="hidden" name="email" value={u.email} /><button class="flex h-9 w-full items-center px-4 text-sm text-red-700 hover:bg-red-50">Nonaktifkan</button></form>
												{:else}
													<button type="button" class="flex h-9 w-full items-center px-4 text-sm text-accent hover:bg-zinc-100" onclick={() => { openEmail = u.email; section = 'keamanan'; menu = null; }}>Aktifkan lagi</button>
												{/if}
											{/if}
										</div>
									{/if}
								</div>
							</li>
						{:else}
							<li class="grid place-items-center gap-2 px-6 py-16 text-center text-zinc-500"><Icon name="users" class="size-12 text-zinc-300" /><span>Tidak ada akun yang cocok</span></li>
						{/each}
					</ul>
					<p class="shrink-0 border-t border-zinc-100 px-4 py-2 text-xs text-zinc-500">{shown.length} dari {data.users.length} akun</p>
				</section>
			{:else}
				<section class="{card} flex min-w-0 flex-col overflow-hidden">
					<div class="hidden grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_96px] items-center gap-4 border-b border-zinc-100 px-4 py-2 text-xs text-zinc-500 md:grid"><span>Alias</span><span>Diteruskan ke</span><span></span></div>
					<ul class="min-h-0 flex-1 overflow-y-auto">
						{#each data.aliases as a (a.email)}
							<li class="border-b border-zinc-100 px-4 py-2.5">
								<div class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 md:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_96px]">
									<span class="truncate text-sm font-medium">{a.email}</span>
									<span class="col-span-2 col-start-1 row-start-2 truncate text-sm text-zinc-600 md:col-span-1 md:col-start-2 md:row-start-1">{a.destination.join(', ')}{a.comment ? ` - ${a.comment}` : ''}</span>
									<span class="flex justify-end gap-0.5 md:col-start-3 md:row-start-1">
										<button type="button" class="grid size-9 place-items-center rounded-full hover:bg-zinc-100" aria-label="Ubah {a.email}" title="Ubah" onclick={() => (editAlias = editAlias === a.email ? null : a.email)}><Icon name="edit" class="size-4" /></button>
										<form method="POST" action="?/aliasHapus" use:enhance onsubmit={(e) => { if (!swal(`Hapus alias ${a.email}? Email yang sudah ada tidak ikut terhapus.`)) e.preventDefault(); }}><input type="hidden" name="email" value={a.email} /><button class="grid size-9 place-items-center rounded-full text-red-700 hover:bg-red-50" aria-label="Hapus {a.email}" title="Hapus"><Icon name="sampah" class="size-4" /></button></form>
									</span>
								</div>
								{#if editAlias === a.email}
									<form method="POST" action="?/aliasUbah" use:enhance class="mt-3 grid gap-3 rounded-xl bg-zinc-50 p-3 md:grid-cols-[1fr_1fr_auto]">
										<input type="hidden" name="email" value={a.email} />
										<input name="tujuan" value={a.destination.join(', ')} aria-label="Tujuan" class={input} />
										<input name="komentar" value={a.comment} placeholder="Catatan" aria-label="Catatan" class={input} />
										<button class="h-10 rounded-full bg-accent px-5 text-sm font-medium text-white">Simpan</button>
									</form>
								{/if}
							</li>
						{:else}
							<li class="grid place-items-center gap-2 px-6 py-16 text-center text-zinc-500"><Icon name="forwardmail" class="size-12 text-zinc-300" /><span>Belum ada alias</span></li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if tab === 'akun'}
				<section class="{card} p-5 xl:flex-1">
					<div class="mb-3 flex items-center justify-between gap-3">
						<h2 class="text-sm font-medium">Ringkasan alias</h2>
						<button type="button" onclick={() => (addingAlias = true)} class="flex h-9 items-center gap-1.5 rounded-full border border-zinc-300 px-4 text-sm hover:bg-zinc-50"><Icon name="plus" class="size-4" /> Tambah alias</button>
					</div>
					{#if data.aliases.length}
						<ul class="divide-y divide-zinc-100 text-sm">
							{#each data.aliases.slice(0, 5) as a (a.email)}<li class="flex items-center justify-between gap-4 py-2"><span class="truncate font-medium">{a.email}</span><span class="truncate text-zinc-600">&rarr; {a.destination.join(', ')}</span></li>{/each}
						</ul>
						{#if data.aliases.length > 5}<button type="button" class="mt-2 text-sm text-accent" onclick={() => (tab = 'alias')}>Lihat semua {data.aliases.length} alias</button>{/if}
					{:else}
						<p class="text-sm text-zinc-500">Belum ada alias. Alias meneruskan email dari alamat tambahan ke kotak surat yang sudah ada.</p>
					{/if}
				</section>
			{/if}
			</div>

			<aside class="flex min-w-0 flex-col gap-3">
				<section class="{card} p-5">
					<h2 class="mb-3 shrink-0 text-sm font-medium">Penyimpanan per akun</h2>
					<ul class="space-y-3">
						{#each [...data.users].sort((a, b) => b.used - a.used) as u (u.email)}
							<li>
								<div class="flex justify-between gap-2 text-xs"><span class="truncate">{u.email.split('@')[0]}</span><span class="shrink-0 text-zinc-500">{fmtBytes(u.used)}</span></div>
								<div class="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-200"><div class="h-full rounded-full bg-accent" style="width: {Math.max(2, (u.used / maxUsed) * 100)}%"></div></div>
							</li>
						{/each}
					</ul>
				</section>
				{#if stalwart && data.spamGlobal}
					<section class="{card} p-5">
						<h2 class="mb-3 text-sm font-medium">Filter spam</h2>
						<form method="POST" action="?/spamGlobal" use:enhance={() => async ({ update }) => { await update({ reset: false }); }} class="space-y-3">
							{#if spamForm?.ok}<p role="status" class="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{spamForm.ok}</p>{/if}
							{#if spamForm?.error}<p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{spamForm.error}</p>{/if}
							<label class="flex items-center gap-3 text-sm"><input type="checkbox" name="aktif" checked={data.spamGlobal.enabled} class="size-4 accent-accent" /> Aktifkan filter spam untuk semua akun</label>
							<label class="block text-sm"><span class="mb-1 block text-zinc-600">Ambang masuk Junk (skor)</span><input name="ambang" inputmode="decimal" value={String(data.spamGlobal.threshold)} class={input} /></label>
							<p class="text-xs text-zinc-500">Email dengan skor sama atau di atas ambang masuk folder Junk. Makin kecil makin ketat.</p>
							<button class="h-10 rounded-full bg-accent px-6 text-sm font-medium text-white">Simpan</button>
						</form>
					</section>
				{/if}
				<section class="{card} p-5 text-sm xl:flex-1 text-zinc-600">
					<h2 class="mb-2 text-sm font-medium text-ink">Catatan</h2>
					<ul class="list-disc space-y-1.5 pl-4 text-xs">
						<li>Akun nonaktif tidak bisa masuk, tetapi email yang datang tetap diterima.</li>
						<li>Akun admin tidak bisa diubah dari sini.</li>
						<li>Mematikan IMAP juga menutup akses ke aplikasi ini untuk akun itu.</li>
					</ul>
				</section>
			</aside>
		</div>
	{/if}
</div>

<!-- Add account dialog -->
{#if adding}
	<div class="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4" role="presentation" onclick={() => (adding = false)}>
		<form method="POST" action="?/tambah" use:enhance class="grid max-h-[90dvh] w-full max-w-xl gap-4 overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl sm:grid-cols-2" onclick={(e) => e.stopPropagation()}>
			<h2 class="text-lg sm:col-span-2">Tambah email</h2>
			{#if form?.form === 'tambah' && form.error}<p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 sm:col-span-2">{form.error}</p>{/if}
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Nama</span><input name="nama" value={form?.values?.nama ?? ''} class={input} /></label>
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Alamat email</span><span class="flex items-center gap-2"><input name="alamat" required value={form?.values?.alamat ?? ''} autocapitalize="none" placeholder="budi" class={input} /><span class="shrink-0 text-zinc-500">@{data.domain}</span></span></label>
			<PasswordPair {input} />
			<label class="block text-sm sm:col-span-2"><span class="mb-1 block text-zinc-600">Kuota penyimpanan (GB, 0 = tanpa batas)</span><input name="kuota" inputmode="decimal" value={form?.values?.kuota ?? '5'} class={input} /></label>
			<label class="flex items-start gap-3 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900 sm:col-span-2"><input name="admin" type="checkbox" class="mt-0.5 size-4 accent-[#0b57d0]" /><span><span class="font-medium">Jadikan admin</span><span class="block text-xs">Admin bisa menambah, mengubah dan menonaktifkan email lain. Berikan hanya ke orang yang Anda percaya.</span></span></label>
			<div class="flex justify-end gap-2 sm:col-span-2"><button type="button" onclick={() => (adding = false)} class="h-10 rounded-full px-5 text-sm hover:bg-zinc-100">Batal</button><button class="h-10 rounded-full bg-accent px-6 text-sm font-medium text-white">Tambah email</button></div>
		</form>
	</div>
{/if}

<!-- Add alias dialog -->
{#if addingAlias}
	<div class="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4" role="presentation" onclick={() => (addingAlias = false)}>
		<form method="POST" action="?/aliasTambah" use:enhance class="grid w-full max-w-lg gap-4 rounded-2xl bg-white p-6 shadow-2xl" onclick={(e) => e.stopPropagation()}>
			<h2 class="text-lg">Tambah alias</h2>
			<p class="text-xs text-zinc-500">Alias meneruskan email ke alamat lain. Tidak membuat kotak surat baru.</p>
			{#if form?.form === 'alias' && form.error}<p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{form.error}</p>{/if}
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Alamat alias</span><span class="flex items-center gap-2"><input name="alamat" required placeholder="info" autocapitalize="none" class={input} /><span class="shrink-0 text-zinc-500">@{data.domain}</span></span></label>
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Diteruskan ke (pisahkan dengan koma)</span><input name="tujuan" required class={input} /></label>
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Catatan</span><input name="komentar" class={input} /></label>
			<div class="flex justify-end gap-2"><button type="button" onclick={() => (addingAlias = false)} class="h-10 rounded-full px-5 text-sm hover:bg-zinc-100">Batal</button><button class="h-10 rounded-full bg-accent px-6 text-sm font-medium text-white">Tambah alias</button></div>
		</form>
	</div>
{/if}

<!-- Account detail drawer -->
{#if current}
	{@const u = current}
	{@const locked = u.isAdmin || u.email === data.me}
	<div class="fixed inset-0 z-40 bg-black/20" role="presentation" onclick={() => (openEmail = null)}></div>
	<aside class="fixed inset-y-0 right-0 z-50 flex w-full flex-col bg-white shadow-[-8px_0_32px_rgba(0,0,0,.18)] sm:w-[480px]" aria-label="Detail akun {u.email}">
		<header class="flex items-center gap-3 border-b border-zinc-100 px-5 py-4">
			<span class="grid size-11 shrink-0 place-items-center rounded-full text-lg text-white {u.active ? 'bg-accent' : 'bg-zinc-400'}">{(u.name || u.email)[0].toUpperCase()}</span>
			<div class="min-w-0 flex-1"><p class="truncate font-medium">{u.name || u.email.split('@')[0]}</p><p class="truncate text-xs text-zinc-500">{u.email}</p></div>
			<span class="rounded-full px-2.5 py-0.5 text-xs font-medium {u.active ? 'bg-emerald-50 text-emerald-800' : 'bg-zinc-100 text-zinc-600'}">{u.active ? 'Aktif' : 'Nonaktif'}</span>
			<button type="button" class="grid size-10 place-items-center rounded-full hover:bg-zinc-100" onclick={() => (openEmail = null)} aria-label="Tutup" title="Tutup"><Icon name="x" /></button>
		</header>
		<div class="relative border-b border-zinc-100"><nav class="flex gap-1 overflow-x-auto px-3 [scrollbar-width:none]" aria-label="Bagian">
			{#each tabs as [k, l] (k)}
				<button type="button" onclick={() => (section = k)} class="h-11 shrink-0 border-b-2 px-3 text-sm {section === k ? 'border-accent font-medium text-accent' : 'border-transparent text-zinc-600 hover:text-ink'}">{l}</button>
			{/each}
		</nav><div class="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white to-transparent sm:hidden"></div></div>
		<div class="min-h-0 flex-1 overflow-y-auto p-5">
			{#if locked}
				<p class="mb-4 rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-600">Akun admin tidak bisa diubah dari sini. Admin mengatur akunnya sendiri di Pengaturan.</p>
			{/if}
			{#key u.email}
			<fieldset disabled={locked} class="space-y-4 disabled:opacity-60">
				{#if section === 'profil'}
					<form method="POST" action="?/profil" use:enhance={() => async ({ update }) => { await update({ reset: false }); }} class="space-y-4">
						<input type="hidden" name="email" value={u.email} />
						{#if mine('profil')?.ok}<p role="status" class="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{mine('profil')?.ok}</p>{/if}
						{#if mine('profil')?.error}<p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{mine('profil')?.error}</p>{/if}
						<label class="block text-sm"><span class="mb-1 block text-zinc-600">Nama</span><input name="nama" value={u.name} class={input} /></label>
						<label class="block text-sm"><span class="mb-1 block text-zinc-600">Catatan</span><input name="komentar" value={u.comment} class={input} /></label>
						<label class="block text-sm"><span class="mb-1 block text-zinc-600">Kuota penyimpanan (GB, 0 = tanpa batas)</span><input name="kuota" inputmode="decimal" value={u.quota ? (u.quota / 1024 ** 3).toFixed(2).replace(/\.?0+$/, '') : '0'} class={input} /></label>
						<p class="text-xs text-zinc-500">Terpakai {fmtBytes(u.used)}{u.quota ? ` dari ${fmtBytes(u.quota)}` : ' (Tanpa batas)'}</p>
						<button class="h-10 rounded-full bg-accent px-6 text-sm font-medium text-white">Simpan</button>
					</form>
				{:else if section === 'keamanan'}
					<form method="POST" action="?/keamanan" use:enhance={() => async ({ update }) => { await update({ reset: false }); }} class="space-y-3">
						<input type="hidden" name="email" value={u.email} />
						{#if mine('keamanan')?.ok}<p role="status" class="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{mine('keamanan')?.ok}</p>{/if}
						{#if mine('keamanan')?.error}<p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{mine('keamanan')?.error}</p>{/if}
						<label class="flex items-start gap-3 text-sm"><input type="checkbox" name="wajib" checked={u.mustChange} class="mt-0.5 size-4 accent-accent" /><span>Wajib ganti password saat masuk berikutnya</span></label>
						<label class="flex items-start gap-3 text-sm"><input type="checkbox" name="imap" checked={u.imap} class="mt-0.5 size-4 accent-accent" /><span>Izinkan IMAP<span class="block text-xs text-amber-700">Jika dimatikan, akun ini juga tidak bisa masuk ke aplikasi ini.</span></span></label>
						{#if !stalwart}<label class="flex items-start gap-3 text-sm"><input type="checkbox" name="pop" checked={u.pop} class="mt-0.5 size-4 accent-accent" /><span>Izinkan POP3</span></label>{/if}
						<button class="h-10 rounded-full bg-accent px-6 text-sm font-medium text-white">Simpan</button>
					</form>
					<hr class="border-zinc-100" />
					<form method="POST" action="?/{u.active ? 'reset' : 'aktifkan'}" use:enhance={() => async ({ update }) => { await update({ reset: true }); }} class="space-y-3">
						<input type="hidden" name="email" value={u.email} />
						<h3 class="text-sm font-medium">{u.active ? 'Reset password' : 'Aktifkan lagi'}</h3>
						{#if !u.active}<p class="text-xs text-zinc-500">Isi password baru untuk mengaktifkan lagi akun ini.</p>{/if}
						{#if mine('reset')?.ok || mine('status')?.ok}<p role="status" class="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{mine('reset')?.ok ?? mine('status')?.ok}</p>{/if}
						{#if mine(u.active ? 'reset' : 'aktifkan')?.error}<p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{mine(u.active ? 'reset' : 'aktifkan')?.error}</p>{/if}
						<PasswordPair {input} labels={false} />
						<button class="h-10 rounded-full bg-accent px-6 text-sm font-medium text-white">{u.active ? 'Reset password' : 'Aktifkan lagi'}</button>
					</form>
					{#if u.active && !locked}
						<hr class="border-zinc-100" />
						<form method="POST" action="?/jadikanAdmin" use:enhance={() => async ({ update }) => { await update({ reset: true }); }} class="space-y-3 rounded-xl bg-amber-50 p-4">
							<input type="hidden" name="email" value={u.email} />
							<h3 class="text-sm font-medium text-amber-950">Jadikan admin</h3>
							<p class="text-xs text-amber-900">Admin bisa menambah, mengubah dan menonaktifkan email lain. Hak admin tidak bisa dicabut dari sini. Ketik <span class="font-mono">{u.email}</span> untuk konfirmasi.</p>
							{#if mine('jadikanAdmin')?.error}<p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{mine('jadikanAdmin')?.error}</p>{/if}
							<input name="yakin" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder={u.email} class={input} />
							<button class="h-10 rounded-full border border-amber-400 bg-white px-6 text-sm text-amber-950 hover:bg-amber-100">Jadikan admin</button>
						</form>
					{/if}
					{#if u.active && !locked}
						<hr class="border-zinc-100" />
						<form method="POST" action="?/nonaktifkan" use:enhance onsubmit={(e) => { if (!swal(`Nonaktifkan ${u.email}? Ia tidak bisa masuk, tapi email tetap diterima.`)) e.preventDefault(); }}>
							<input type="hidden" name="email" value={u.email} />
							<button class="h-10 rounded-full border border-red-300 px-6 text-sm text-red-700 hover:bg-red-50">Nonaktifkan</button>
						</form>
					{/if}
				{:else if section === 'penerusan'}
					<SettingsForms s={u} section="penerusan" email={u.email} res={form} />
				{:else if section === 'balasan'}
					<SettingsForms s={u} section="balasan" email={u.email} res={form} />
				{:else if section === 'spam'}
					<form method="POST" action="?/spam" use:enhance={() => async ({ update }) => { await update({ reset: false }); }} class="space-y-4">
						<input type="hidden" name="email" value={u.email} />
						{#if mine('spam')?.ok}<p role="status" class="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{mine('spam')?.ok}</p>{/if}
						{#if mine('spam')?.error}<p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{mine('spam')?.error}</p>{/if}
						<label class="flex items-center gap-3 text-sm"><input type="checkbox" name="aktif" checked={u.spamOn} class="size-4 accent-accent" /> Aktifkan filter spam</label>
						<label class="flex items-center gap-3 text-sm"><input type="checkbox" name="baca" checked={u.spamRead} class="size-4 accent-accent" /> Tandai spam sebagai sudah dibaca</label>
						<label class="block text-sm"><span class="mb-2 block text-zinc-600">Tingkat penyaringan</span>
							<input type="range" name="tingkat" min="10" max="100" step="5" value={u.spamThreshold} class="w-full accent-accent" />
							<span class="mt-1 flex justify-between text-xs text-zinc-500"><span>Ketat</span><span>Longgar</span></span>
							<span class="mt-1 block text-xs text-zinc-500">Batas sekarang {u.spamThreshold}%. Makin kecil makin banyak email dianggap spam.</span>
						</label>
						<button class="h-10 rounded-full bg-accent px-6 text-sm font-medium text-white">Simpan</button>
					</form>
				{/if}
			</fieldset>
			{/key}
		</div>
	</aside>
{/if}
