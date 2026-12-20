<script lang="ts">
	import { page } from '$app/state';
	import { afterNavigate, invalidateAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import Logo from '#lib/components/Logo.svelte';
	import { fmtBytes } from '#lib/format';
	import { acct, ui } from '#lib/search.svelte';

	let { data, children } = $props();
	let drawer = $state(false);
	let rail = $state(false);
	let menu = $state(false);
	let spinning = $state(false);
	afterNavigate(() => {
		drawer = false;
		menu = false;
	});

	const folders = [
		{ key: 'inbox', label: 'Kotak Masuk', icon: 'inbox' },
		{ key: 'berbintang', label: 'Berbintang', icon: 'star' },
		{ key: 'terkirim', label: 'Terkirim', icon: 'terkirim' },
		{ key: 'draf', label: 'Draf', icon: 'draf' },
		{ key: 'spam', label: 'Spam', icon: 'spam' },
		{ key: 'sampah', label: 'Sampah', icon: 'sampah' }
	] as const;
	const path = $derived(page.url.pathname);
	const dpath = $derived.by(() => {
		try {
			return decodeURIComponent(page.url.pathname);
		} catch {
			return page.url.pathname;
		}
	});
	const current = $derived(page.params.nama ? `label/${encodeURIComponent(page.params.nama)}` : (page.params.folder ?? 'inbox'));
	const q = $derived(page.url.searchParams.get('q') ?? '');
	const onKelola = $derived(path.startsWith('/kelola'));
	const onSettings = $derived(path.startsWith('/pengaturan'));
	let query = $state('');
	$effect(() => {
		query = q;
	});
	$effect(() => {
		if (!onKelola) acct.q = '';
	});
	const initial = $derived(data.user.email[0].toUpperCase());
	const pct = $derived(data.quota && data.quota.quota > 0 ? Math.min(100, Math.round((data.quota.used / data.quota.quota) * 100)) : 0);
	const count = (k: string) => (k in data.counts ? (data.counts as Record<string, number>)[k] : 0);
	const badge = (n: number) => (n > 999 ? '999+' : String(n));

	async function refresh() {
		spinning = true;
		await invalidateAll();
		setTimeout(() => (spinning = false), 400);
	}
	// The server ends the session 2 hours after login; send the user to the login page at that moment.
	$effect(() => {
		const ms = data.expiresAt - Date.now();
		const t = setTimeout(() => (location.href = '/login?pesan=sesi'), Math.max(0, ms) + 1000);
		return () => clearTimeout(t);
	});
	let dark = $state(false);
	$effect(() => {
		dark = document.documentElement.classList.contains('dark');
	});
	function toggleTheme() {
		dark = !dark;
		document.documentElement.classList.toggle('dark', dark);
		document.documentElement.classList.toggle('light', !dark);
		document.cookie = `dm_theme=${dark ? 'dark' : 'light'}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
	}
	const itemBase = 'flex h-11 items-center md:h-8 rounded-full text-sm leading-none transition-colors';
</script>

<svelte:window onclick={() => (menu = false)} />

<div class="flex h-dvh w-screen flex-col overflow-hidden bg-side text-ink">
	<!-- Top bar, 64 px -->
	<header class="flex h-16 shrink-0 items-center gap-2 px-2 max-md:h-14 max-md:px-3 md:gap-3 md:px-3">
		<button type="button" class="grid size-10 shrink-0 place-items-center rounded-full bg-[#eaf1fb] hover:bg-zinc-200/70 md:hidden" aria-label="Menu" title="Menu" onclick={(e) => { e.stopPropagation(); if (window.innerWidth < 768) drawer = !drawer; else rail = !rail; }}>
			<Icon name="menu" class="size-6" />
		</button>
		<a href="/inbox" class="hidden shrink-0 items-center gap-2.5 md:flex md:w-48 md:pl-3">
			<Logo class="size-9" />
			<span class="hidden text-[22px] leading-none tracking-tight text-zinc-700 sm:block">Lettero</span>
		</a>
		<button type="button" onclick={() => (rail = !rail)} class="hidden size-9 shrink-0 place-items-center rounded-full text-zinc-600 hover:bg-zinc-200/70 md:grid" aria-label={rail ? 'Lebarkan sidebar' : 'Ciutkan sidebar'} title={rail ? 'Lebarkan sidebar' : 'Ciutkan sidebar'} aria-expanded={!rail}><Icon name={rail ? 'panelopen' : 'panelclose'} class="size-5" /></button>
		{#if onSettings}
			<div class="mx-auto min-w-0 flex-1"></div>
		{:else if onKelola}
			<form onsubmit={(e) => e.preventDefault()} class="mx-auto flex h-12 min-w-0 flex-1 items-center rounded-full bg-[#eaf1fb] px-2 max-md:h-10 transition focus-within:bg-white focus-within:shadow-[0_1px_3px_rgba(60,64,67,.3)] md:max-w-[720px]" role="search">
				<span class="grid size-10 shrink-0 place-items-center"><Icon name="search" /></span>
				<input bind:value={acct.q} type="text" placeholder="Cari akun" aria-label="Cari akun" autocomplete="off" class="h-full min-w-0 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-zinc-600" />
				{#if acct.q}<button type="button" onclick={() => (acct.q = '')} class="grid size-10 shrink-0 place-items-center rounded-full hover:bg-zinc-300/50" aria-label="Hapus pencarian" title="Hapus pencarian"><Icon name="x" /></button>{/if}
			</form>
		{:else}
		<form method="GET" action="/{current === 'tulis' ? 'inbox' : current}" class="mx-auto flex h-12 min-w-0 flex-1 items-center rounded-full bg-[#eaf1fb] px-2 max-md:h-10 transition focus-within:bg-white focus-within:shadow-[0_1px_3px_rgba(60,64,67,.3)] md:max-w-[720px]" role="search">
			<button type="submit" class="grid size-10 shrink-0 place-items-center rounded-full hover:bg-zinc-300/50" aria-label="Cari" title="Cari"><Icon name="search" /></button>
			<input name="q" bind:value={query} type="text" placeholder="Cari email" aria-label="Cari email" autocomplete="off" class="h-full min-w-0 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-zinc-600" />
			{#if query}
				<a href="/{current === 'tulis' ? 'inbox' : current}" class="grid size-10 shrink-0 place-items-center rounded-full hover:bg-zinc-300/50" aria-label="Hapus pencarian" title="Hapus pencarian"><Icon name="x" /></a>
			{/if}
		</form>
		{/if}
		<button type="button" onclick={toggleTheme} class="grid size-10 shrink-0 place-items-center rounded-full hover:bg-zinc-200/70 max-md:bg-[#eaf1fb] md:ml-0 md:size-11" aria-label={dark ? 'Mode terang' : 'Mode gelap'} title={dark ? 'Mode terang' : 'Mode gelap'}><Icon name={dark ? 'sun' : 'moon'} class="size-5" /></button>
	</header>

	<div class="relative flex min-h-0 flex-1">
		{#if drawer}
			<button type="button" class="fixed inset-0 z-30 bg-black/30 md:hidden" aria-label="Tutup menu" onclick={() => (drawer = false)}></button>
		{/if}

		<!-- Sidebar 256 px / rail 72 px -->
		<aside class="fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col bg-side pt-4 pb-3 transition-[width,transform] duration-200 md:static md:z-auto md:translate-x-0 md:pt-0 {rail ? 'md:w-[72px]' : 'md:w-64'} {drawer ? 'translate-x-0' : '-translate-x-full'}">
			<div class="flex flex-col px-3 {rail ? 'md:items-center' : ''}">
				<a href="/tulis" class="mb-4 flex h-11 items-center gap-3 rounded-2xl bg-[#c2e7ff] text-[14px] font-medium text-[#001d35] shadow-sm transition hover:shadow-md {rail ? 'md:size-11 md:justify-center md:px-0' : 'w-full pr-6 pl-5'}" title="Tulis">
					<Icon name="pencil" class="size-5 shrink-0" /> <span class={rail ? 'md:hidden' : ''}>Tulis</span>
				</a>
			</div>
			<div class="flex min-h-0 flex-1 flex-col overflow-y-auto pb-3">
			<nav class="flex flex-col gap-px px-3" aria-label="Pesan">
				<p class="px-4 pt-1 pb-1.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase {rail ? 'md:hidden' : ''}">Pesan</p>
				{#each folders.filter((x) => ['inbox', 'berbintang', 'terkirim', 'draf'].includes(x.key)) as f (f.key)}
					{@const active = path === `/${f.key}` || path.startsWith(`/${f.key}/`)}
					{@const n = count(f.key)}
					<a href="/{f.key}" title={f.label} class="{itemBase} {rail ? 'md:justify-center md:px-0' : 'gap-4 pr-4 pl-4'} {active ? 'bg-accent-soft font-semibold' : 'hover:bg-zinc-200/70'}">
						<Icon name={f.icon} class="size-5 shrink-0" filled={f.key === 'berbintang' && active} />
						<span class="flex-1 truncate {rail ? 'md:hidden' : ''}">{f.label}</span>
						{#if n > 0 && f.key !== 'sampah' && f.key !== 'draf'}<span class="text-xs font-semibold {rail ? 'md:hidden' : ''}">{badge(n)}</span>{/if}
					</a>
				{/each}
			</nav>
			<nav class="flex flex-col gap-px px-3 mt-4" aria-label="Disaring">
				<p class="px-4 pt-1 pb-1.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase {rail ? 'md:hidden' : ''}">Disaring</p>
				{#each folders.filter((x) => ['spam', 'sampah'].includes(x.key)) as f (f.key)}
					{@const active = path === `/${f.key}` || path.startsWith(`/${f.key}/`)}
					{@const n = count(f.key)}
					<a href="/{f.key}" title={f.label} class="{itemBase} {rail ? 'md:justify-center md:px-0' : 'gap-4 pr-4 pl-4'} {active ? 'bg-accent-soft font-semibold' : 'hover:bg-zinc-200/70'}">
						<Icon name={f.icon} class="size-5 shrink-0" filled={f.key === 'berbintang' && active} />
						<span class="flex-1 truncate {rail ? 'md:hidden' : ''}">{f.label}</span>
						{#if n > 0 && f.key !== 'sampah' && f.key !== 'draf'}<span class="text-xs font-semibold {rail ? 'md:hidden' : ''}">{badge(n)}</span>{/if}
					</a>
				{/each}
			</nav>
			{#if data.labelsOn}
				<nav class="mt-4 flex flex-col gap-px px-3" aria-label="Label">
					<div class="flex items-center justify-between pr-1 pl-4 {rail ? 'md:hidden' : ''}">
						<p class="pt-1 pb-1.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">Label</p>
						<a href="/pengaturan?tab=label&baru=1" class="grid size-8 place-items-center rounded-full text-zinc-600 hover:bg-zinc-200/70" aria-label="Buat label baru" title="Buat label baru"><Icon name="plus" class="size-4" /></a>
					</div>
					{#if !data.labels.length}<a href="/pengaturan?tab=label&baru=1" class="{itemBase} gap-4 pr-4 pl-4 text-zinc-500 hover:bg-zinc-200/70 {rail ? 'md:hidden' : ''}"><Icon name="label" class="size-5 shrink-0" /><span class="truncate">Buat label pertama</span></a>{/if}
					{#each data.labels as l (l.name)}
						{@const active = dpath === `/label/${l.name}` || dpath.startsWith(`/label/${l.name}/`)}
						<a href="/label/{encodeURIComponent(l.name)}" title={l.name} class="{itemBase} {rail ? 'md:justify-center md:px-0' : 'gap-4 pr-4 pl-4'} {active ? 'bg-accent-soft font-semibold' : 'hover:bg-zinc-200/70'}">
							<Icon name="label" class="size-5 shrink-0" />
							<span class="flex-1 truncate {rail ? 'md:hidden' : ''}">{l.name}</span>
							{#if l.unread > 0}<span class="text-xs font-semibold {rail ? 'md:hidden' : ''}">{badge(l.unread)}</span>{/if}
						</a>
					{/each}
				</nav>
			{/if}
			<div class="mt-4 flex flex-col gap-px px-3">
				<p class="px-4 pt-1 pb-1.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase {rail ? 'md:hidden' : ''}">Akun</p>
				<a href="/pengaturan" title="Pengaturan" class="{itemBase} {rail ? 'md:justify-center md:px-0' : 'gap-4 pr-4 pl-4'} {path.startsWith('/pengaturan') ? 'bg-accent-soft font-semibold' : 'hover:bg-zinc-200/70'}"><Icon name="gear" class="size-5 shrink-0" /> <span class={rail ? 'md:hidden' : ''}>Pengaturan</span></a>
				{#if data.user.isAdmin}
					<a href="/kelola" title="Kelola akun" class="{itemBase} {rail ? 'md:justify-center md:px-0' : 'gap-4 pr-4 pl-4'} {path.startsWith('/kelola') ? 'bg-accent-soft font-semibold' : 'hover:bg-zinc-200/70'}"><Icon name="users" class="size-5 shrink-0" /> <span class={rail ? 'md:hidden' : ''}>Kelola akun</span></a>
				{/if}
			</div>

			</div>

			<!-- Bottom of the sidebar: who is signed in, with sign-out as an icon on the same row -->
			<div class="border-t border-zinc-300/60 px-3 pt-3">
				<div class="flex items-center gap-3 rounded-full py-1 pr-1 pl-2 {rail ? 'md:flex-col md:px-0 md:pr-0' : ''}">
					<span class="relative grid size-8 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-white" title={data.user.email}>
						{initial}
						{#if data.user.isAdmin}<span class="absolute -right-0.5 -bottom-0.5 grid size-3.5 place-items-center rounded-full bg-[#ffd27a] text-[#5c3d00]" title="Admin"><Icon name="shield" class="size-2" /></span>{/if}
					</span>
					<div class="min-w-0 flex-1 {rail ? 'md:hidden' : ''}">
						<p class="truncate text-sm">{data.user.email}</p>
						{#if data.quota}<p class="text-xs text-zinc-500 tabular-nums">{fmtBytes(data.quota.used)}{data.quota.quota ? ` dari ${fmtBytes(data.quota.quota)}` : ' terpakai'}</p>{/if}
					</div>
					<form method="POST" action="/logout" data-sveltekit-reload>
						<button type="submit" class="grid size-9 place-items-center rounded-full text-zinc-600 hover:bg-red-50 hover:text-red-700" aria-label="Keluar" title="Keluar"><Icon name="logout" class="size-5" /></button>
					</form>
				</div>
				{#if data.quota && data.quota.quota > 0}
					<div class="mx-2 mt-2 h-1 overflow-hidden rounded-full bg-zinc-200 {rail ? 'md:hidden' : ''}"><div class="h-full rounded-full {pct >= 90 ? 'bg-red-600' : pct >= 70 ? 'bg-amber-500' : 'bg-accent'}" style="width: {Math.max(pct, 2)}%"></div></div>
				{/if}
			</div>
		</aside>

		<main class="mr-2 mb-2 min-w-0 flex-1 overflow-hidden rounded-2xl bg-white max-md:mr-0 max-md:mb-0 max-md:rounded-none">
			{@render children()}
		</main>
	</div>

	{#if !path.startsWith('/tulis') && !onKelola && !onSettings && !page.params.uid}
		<a href="/tulis" class="fixed right-4 bottom-4 z-20 flex h-12 items-center gap-2 rounded-2xl bg-[#c2e7ff] px-5 font-medium text-[#001d35] shadow-lg transition-all md:hidden" aria-label="Tulis"><Icon name="pencil" class="size-6 shrink-0" /><span class="overflow-hidden whitespace-nowrap transition-all {ui.fabCompact ? 'max-w-0' : 'max-w-20 pr-1'}">Tulis</span></a>
	{/if}
</div>
