<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import SettingsForms from '#lib/components/SettingsForms.svelte';
	import PasswordPair from '#lib/components/PasswordPair.svelte';
	import QuotaSlider from '#lib/components/QuotaSlider.svelte';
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

	const shown = $derived(
		data.users.filter((u) => (filter === 'semua' || (filter === 'aktif') === u.active) && (!acct.q || `${u.name} ${u.email}`.toLowerCase().includes(acct.q.toLowerCase())))
	);
	const current = $derived<U | null>(data.users.find((u) => u.email === openEmail) ?? null);
	const pct = (u: U) => (u.quota ? Math.min(100, Math.round((u.used / u.quota) * 100)) : 0);
	const input = 'h-10 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/25';
	const card = 'rounded-2xl border border-zinc-200 bg-white';
	const mine = (n: string) => (form && (form as { form?: string }).form === n && (form as { email?: string }).email === openEmail ? (form as { ok?: string; error?: string }) : null);
	type Invite = { email: string; name: string; password: string; link: string };
	let invite = $state<Invite | null>(null);
	let copied = $state(false);
	$effect(() => {
		const inv = (form as { invite?: Invite } | null)?.invite;
		if (form?.ok && inv) {
			adding = false;
			invite = inv;
			copied = false;
		}
	});
	const inviteText = (i: Invite) =>
		`Halo${i.name ? ' ' + i.name : ''}, akun email kamu sudah dibuat.\n\n` +
		`Link: ${i.link}\nEmail: ${i.email}\nPassword: ${i.password}\n\n` +
		`Cara masuk:\n1. Buka link di atas. Pertama kali akan muncul panduan sesuai perangkatmu.\n` +
		`2. Ikuti panduannya: pasang aplikasi Tailscale lalu masuk dengan email dan password di atas.\n` +
		`3. Buka link di atas lagi, lalu masuk ke Lettero dengan email dan password yang sama.\n\n` +
		`Setelah masuk, ganti password di menu Pengaturan.`;
	async function copyInvite() {
		if (!invite) return;
		try {
			await navigator.clipboard.writeText(inviteText(invite));
			copied = true;
		} catch {
			copied = false;
		}
	}
	async function shareInvite() {
		if (!invite) return;
		try {
			await navigator.share({ text: inviteText(invite) });
		} catch {
			/* cancelled */
		}
	}
	type Kind = 'reset' | 'nonaktifkan' | 'aktifkan' | 'hapus';
	let action = $state<{ kind: Kind; email: string } | null>(null);
	let busy = $state(false);
	const openAction = (kind: Kind, u: U) => (action = { kind, email: u.email });
	// Error from the server for the open modal (server tags errors with form + email).
	const actionError = $derived.by(() => {
		const f = form as { error?: string; form?: string; email?: string } | null;
		if (!action || !f?.error) return null;
		const tag = { reset: 'reset', nonaktifkan: 'status', aktifkan: 'aktifkan', hapus: 'hapus' }[action.kind];
		return f.email === action.email && (f.form === tag || !f.form) ? f.error : null;
	});
	const actionInfo: Record<Kind, { title: string; button: string; tone: string; icon: string; badge: string }> = {
		reset: { title: 'Reset password', button: 'Simpan', tone: 'bg-accent text-white hover:brightness-110', icon: 'key', badge: 'bg-accent/15 text-accent' },
		nonaktifkan: { title: 'Nonaktifkan akun', button: 'Nonaktifkan', tone: 'bg-amber-600 text-white hover:bg-amber-700', icon: 'shield', badge: 'bg-amber-500/15 text-amber-700' },
		aktifkan: { title: 'Aktifkan akun', button: 'Aktifkan', tone: 'bg-emerald-600 text-white hover:bg-emerald-700', icon: 'check', badge: 'bg-emerald-500/15 text-emerald-700' },
		hapus: { title: 'Hapus akun', button: 'Hapus permanen', tone: 'bg-red-600 text-white hover:bg-red-700', icon: 'sampah', badge: 'bg-red-500/15 text-red-600' }
	};
	const info = $derived(action ? actionInfo[action.kind] : actionInfo.reset);
	const modalCard = 'flex max-h-[92dvh] w-full flex-col overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:max-w-md sm:rounded-3xl';
	const modalFoot = 'mt-auto flex flex-col-reverse gap-2 border-t border-zinc-100 bg-zinc-50/80 px-6 py-4 sm:flex-row sm:justify-end';
	const canShare = typeof navigator !== 'undefined' && 'share' in navigator;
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
<svelte:window onkeydown={(e) => { if (e.key === 'Escape') { openEmail = null; adding = false; invite = null; action = null; } }} />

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

		<div class="grid shrink-0 gap-3 p-4 md:p-6 {stalwart && data.spamGlobal ? 'xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start' : ''}">
			<div class="flex min-w-0 flex-col gap-3">
			{#if tab === 'akun'}
				<section class="{card} flex min-w-0 flex-col overflow-hidden">
					<div class="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 p-3"><p class="px-1 text-sm font-medium">Semua akun</p>
						
						<div class="flex rounded-full bg-zinc-100 p-0.5 text-sm" role="group" aria-label="Filter status">
							{#each [['semua', 'Semua', data.stats.total], ['aktif', 'Aktif', data.stats.active], ['nonaktif', 'Nonaktif', data.stats.disabled]] as [k, l, n] (k)}
								<button type="button" onclick={() => (filter = k as typeof filter)} class="h-9 rounded-full px-4 {filter === k ? 'bg-white shadow-sm' : 'text-zinc-600'}">{l} <span class="text-xs text-zinc-500">{n}</span></button>
							{/each}
						</div>
					</div>
					<div class="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_96px_144px] items-center gap-4 border-b border-zinc-100 px-4 py-2 text-xs text-zinc-500 md:grid"><span>Akun</span><span>Penyimpanan</span><span>Status</span><span class="text-right">Aksi</span></div>
					<ul>
						{#each shown as u (u.email)}
							<li class="relative grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 border-b border-zinc-100 px-4 py-4 md:gap-y-1 md:py-2.5 hover:bg-[#f5f8fd] md:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_96px_144px] md:gap-x-4 {openEmail === u.email ? 'bg-accent-soft/40' : ''}">
								<button type="button" class="flex min-w-0 items-center gap-3 text-left" onclick={() => { openEmail = u.email; section = 'profil'; }} aria-label="Buka detail {u.email}">
									<span class="grid size-9 shrink-0 place-items-center rounded-full text-sm text-white {u.active ? 'bg-accent' : 'bg-zinc-400'}">{(u.name || u.email)[0].toUpperCase()}</span>
									<span class="min-w-0"><span class="flex items-center gap-1.5 text-sm font-medium"><span class="truncate">{u.name || u.email.split('@')[0]}</span>{#if u.isAdmin}<span class="rounded bg-accent-soft px-1.5 py-px text-[10px] font-medium text-accent">Admin</span>{/if}</span><span class="block truncate text-xs text-zinc-500">{u.email}</span></span>
								</button>
								<div class="col-span-2 col-start-1 row-start-2 min-w-0 self-center md:col-span-1 md:col-start-2 md:row-start-1">
									<div class="h-1.5 overflow-hidden rounded-full bg-zinc-200"><div class="h-full rounded-full {pct(u) >= 90 ? 'bg-red-600' : 'bg-accent'}" style="width: {u.quota ? pct(u) : 3}%"></div></div>
									<p class="mt-1 truncate text-xs text-zinc-500">{fmtBytes(u.used)} {u.quota ? `dari ${fmtBytes(u.quota)} (${pct(u)}%)` : '- Tanpa batas'}</p>
								</div>
								<span class="col-start-2 row-start-1 justify-self-end rounded-full px-2.5 py-0.5 text-xs font-medium md:col-start-3 md:justify-self-start {u.active ? 'bg-emerald-50 text-emerald-800' : 'bg-zinc-100 text-zinc-600'}">{u.active ? 'Aktif' : 'Nonaktif'}</span>
								<div class="col-span-2 col-start-1 row-start-3 -mx-1 flex items-center justify-end gap-1 border-t border-zinc-100 pt-2 md:col-span-1 md:col-start-4 md:row-start-1 md:mx-0 md:gap-0 md:border-0 md:pt-0">
									<button type="button" class="grid size-9 place-items-center rounded-full text-zinc-600 hover:bg-zinc-200/70" aria-label="Buka detail {u.email}" title="Buka detail" onclick={() => { openEmail = u.email; section = 'profil'; }}><Icon name="edit" class="size-4" /></button>
									{#if !u.isAdmin && u.email !== data.me}
										<button type="button" class="grid size-9 place-items-center rounded-full text-zinc-600 hover:bg-zinc-200/70" aria-label="Reset password {u.email}" title="Reset password" onclick={() => openAction('reset', u)}><Icon name="key" class="size-4" /></button>
										{#if u.active}
											<button type="button" class="grid size-9 place-items-center rounded-full text-amber-700 hover:bg-amber-500/15" aria-label="Nonaktifkan {u.email}" title="Nonaktifkan" onclick={() => openAction('nonaktifkan', u)}><Icon name="shield" class="size-4" /></button>
										{:else}
											<button type="button" class="grid size-9 place-items-center rounded-full text-accent hover:bg-accent/15" aria-label="Aktifkan lagi {u.email}" title="Aktifkan lagi" onclick={() => openAction('aktifkan', u)}><Icon name="check" class="size-4" /></button>
										{/if}
										<button type="button" class="grid size-9 place-items-center rounded-full text-red-700 hover:bg-red-500/15" aria-label="Hapus {u.email}" title="Hapus akun" onclick={() => openAction('hapus', u)}><Icon name="sampah" class="size-4" /></button>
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

			</div>

			{#if stalwart && data.spamGlobal}<aside class="flex min-w-0 flex-col gap-3">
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
			</aside>{/if}
		</div>
	{/if}
</div>

<!-- Add account dialog -->
{#if adding}
	<div class="fixed inset-0 z-50 grid place-items-end bg-black/40 backdrop-blur-[2px] sm:place-items-center sm:p-4" role="presentation" onclick={() => (adding = false)}>
		<form method="POST" action="?/tambah" use:enhance class="{modalCard} sm:max-w-xl" onclick={(e) => e.stopPropagation()}>
			<header class="flex items-start gap-4 px-6 pt-6">
				<span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/15 text-accent"><Icon name="plus" class="size-5" /></span>
				<div class="min-w-0 flex-1"><h2 class="text-lg leading-tight font-medium">Tambah email</h2></div>
				<button type="button" onclick={() => (adding = false)} class="-mt-1 -mr-2 grid size-9 shrink-0 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100" aria-label="Tutup"><Icon name="x" class="size-5" /></button>
			</header>
			<div class="grid gap-4 px-6 py-5 sm:grid-cols-2">
			{#if form?.form === 'tambah' && form.error}<p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 sm:col-span-2">{form.error}</p>{/if}
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Nama</span><input name="nama" value={form?.values?.nama ?? ''} class={input} /></label>
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Alamat email</span><span class="flex items-center gap-2"><input name="alamat" required value={form?.values?.alamat ?? ''} autocapitalize="none" placeholder="budi" class={input} /><span class="shrink-0 text-zinc-500">@{data.domain}</span></span></label>
			<PasswordPair {input} />
			<div class="sm:col-span-2"><QuotaSlider mb={form?.values?.kuota} unlimited={form?.values?.tanpaBatas} /></div>
			<label class="flex items-start gap-3 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900 sm:col-span-2"><input name="admin" type="checkbox" class="mt-0.5 size-4 accent-[#0b57d0]" /><span><span class="font-medium">Jadikan admin</span><span class="block text-xs">Bisa mengelola semua akun. Beri hanya ke orang tepercaya.</span></span></label>
			</div>
			<footer class="{modalFoot}"><button type="button" onclick={() => (adding = false)} class="h-11 rounded-full px-5 text-sm font-medium text-zinc-700 hover:bg-zinc-200/70 sm:h-10">Batal</button><button class="h-11 rounded-full bg-accent px-6 text-sm font-medium text-white hover:brightness-110 sm:h-10">Tambah email</button></footer>
		</form>
	</div>
{/if}

<!-- One modal per row action -->
{#if action}
	<div class="fixed inset-0 z-50 grid place-items-end bg-black/40 backdrop-blur-[2px] sm:place-items-center sm:p-4" role="presentation" onclick={() => (action = null)}>
		<form
			method="POST"
			action="?/{action.kind}"
			use:enhance={() => {
				busy = true;
				return async ({ result, update }) => {
					busy = false;
					if (result.type === 'success') action = null;
					await update({ reset: result.type === 'success' });
				};
			}}
			class="{modalCard}"
			onclick={(e) => e.stopPropagation()}
		>
			<input type="hidden" name="email" value={action.email} />
			<header class="flex items-start gap-4 px-6 pt-6">
				<span class="grid size-11 shrink-0 place-items-center rounded-2xl {info.badge}"><Icon name={info.icon} class="size-5" /></span>
				<div class="min-w-0 flex-1">
					<h2 class="text-lg leading-tight font-medium">{info.title}</h2>
					<p class="mt-1 truncate text-sm text-zinc-500">{action.email}</p>
				</div>
				<button type="button" onclick={() => (action = null)} class="-mt-1 -mr-2 grid size-9 shrink-0 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100" aria-label="Tutup"><Icon name="x" class="size-5" /></button>
			</header>
			<div class="space-y-4 px-6 py-5">
				{#if action.kind === 'reset'}
					<p class="text-sm text-zinc-600">Buat password baru, lalu kirim ke pemilik akun.</p>
					<PasswordPair {input} stack />
				{:else if action.kind === 'aktifkan'}
					<p class="text-sm text-zinc-600">Akun bisa dipakai lagi dengan password baru.</p>
					<PasswordPair {input} stack />
				{:else if action.kind === 'nonaktifkan'}
					<ul class="space-y-2.5 text-sm text-zinc-700">
						<li class="flex items-center gap-3"><span class="grid size-6 place-items-center rounded-full bg-zinc-100"><Icon name="x" class="size-3.5" /></span>Pemilik tidak bisa masuk</li>
						<li class="flex items-center gap-3"><span class="grid size-6 place-items-center rounded-full bg-zinc-100"><Icon name="mail" class="size-3.5" /></span>Email tetap diterima</li>
						<li class="flex items-center gap-3"><span class="grid size-6 place-items-center rounded-full bg-zinc-100"><Icon name="refresh" class="size-3.5" /></span>Bisa diaktifkan lagi kapan saja</li>
					</ul>
				{:else}
					<p class="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-700">Akun dan semua emailnya hilang <b>selamanya</b>.</p>
					<label class="block text-sm"><span class="mb-1.5 block text-zinc-600">Ketik <b class="font-medium text-zinc-800">{action.email}</b> untuk konfirmasi</span><input name="konfirmasi" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder={action.email} class={input} /></label>
				{/if}
				{#if actionError}<p role="alert" class="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-700">{actionError}</p>{/if}
			</div>
			<footer class="{modalFoot}">
				<button type="button" onclick={() => (action = null)} class="h-11 rounded-full px-5 text-sm font-medium text-zinc-700 hover:bg-zinc-200/70 sm:h-10">Batal</button>
				<button disabled={busy} class="h-11 rounded-full px-6 text-sm font-medium transition disabled:opacity-60 sm:h-10 {info.tone}">{busy ? 'Memproses...' : info.button}</button>
			</footer>
		</form>
	</div>
{/if}

<!-- Invite to share, shown once right after an account is created -->
{#if invite}
	<div class="fixed inset-0 z-50 grid place-items-end bg-black/40 backdrop-blur-[2px] sm:place-items-center sm:p-4" role="presentation" onclick={() => (invite = null)}>
		<div class="{modalCard}" role="dialog" aria-modal="true" aria-labelledby="inv-title" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
			<header class="flex items-start gap-4 px-6 pt-6">
				<span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-700"><Icon name="check" class="size-5" /></span>
				<div class="min-w-0 flex-1">
					<h2 id="inv-title" class="text-lg leading-tight font-medium">Akun siap</h2>
					<p class="mt-1 truncate text-sm text-zinc-500">{invite.email}</p>
				</div>
				<button type="button" onclick={() => (invite = null)} class="-mt-1 -mr-2 grid size-9 shrink-0 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100" aria-label="Tutup"><Icon name="x" class="size-5" /></button>
			</header>
			<div class="space-y-3 px-6 py-5">
				<p class="text-sm text-zinc-600">Kirim pesan ini ke pemilik akun. Password hanya tampil sekali.</p>
				<pre class="max-h-64 overflow-y-auto rounded-2xl border border-zinc-200 bg-zinc-50 p-4 font-sans text-sm leading-relaxed break-words whitespace-pre-wrap text-zinc-800">{inviteText(invite)}</pre>
			</div>
			<footer class="{modalFoot}">
				<button type="button" onclick={() => (invite = null)} class="h-11 rounded-full px-5 text-sm font-medium text-zinc-700 hover:bg-zinc-200/70 sm:h-10">Selesai</button>
				{#if canShare}<button type="button" onclick={shareInvite} class="h-11 rounded-full border border-zinc-300 bg-white px-5 text-sm font-medium hover:bg-zinc-50 sm:h-10">Bagikan</button>{/if}
				<button type="button" onclick={copyInvite} class="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-accent px-6 text-sm font-medium text-white hover:brightness-110 sm:h-10"><Icon name={copied ? 'check' : 'file'} class="size-4" />{copied ? 'Tersalin' : 'Salin pesan'}</button>
			</footer>
		</div>
	</div>
{/if}

<!-- Add alias dialog -->
{#if addingAlias}
	<div class="fixed inset-0 z-50 grid place-items-end bg-black/40 backdrop-blur-[2px] sm:place-items-center sm:p-4" role="presentation" onclick={() => (addingAlias = false)}>
		<form method="POST" action="?/aliasTambah" use:enhance class="{modalCard}" onclick={(e) => e.stopPropagation()}>
			<header class="flex items-start gap-4 px-6 pt-6">
				<span class="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/15 text-accent"><Icon name="forwardmail" class="size-5" /></span>
				<div class="min-w-0 flex-1"><h2 class="text-lg leading-tight font-medium">Tambah alias</h2></div>
				<button type="button" onclick={() => (addingAlias = false)} class="-mt-1 -mr-2 grid size-9 shrink-0 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100" aria-label="Tutup"><Icon name="x" class="size-5" /></button>
			</header>
			<div class="space-y-4 px-6 py-5">
			<p class="text-sm text-zinc-600">Meneruskan email ke alamat lain. Tidak membuat kotak surat baru.</p>
			{#if form?.form === 'alias' && form.error}<p role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{form.error}</p>{/if}
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Alamat alias</span><span class="flex items-center gap-2"><input name="alamat" required placeholder="info" autocapitalize="none" class={input} /><span class="shrink-0 text-zinc-500">@{data.domain}</span></span></label>
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Diteruskan ke (pisahkan dengan koma)</span><input name="tujuan" required class={input} /></label>
			<label class="block text-sm"><span class="mb-1 block text-zinc-600">Catatan</span><input name="komentar" class={input} /></label>
			</div>
			<footer class="{modalFoot}"><button type="button" onclick={() => (addingAlias = false)} class="h-11 rounded-full px-5 text-sm font-medium text-zinc-700 hover:bg-zinc-200/70 sm:h-10">Batal</button><button class="h-11 rounded-full bg-accent px-6 text-sm font-medium text-white hover:brightness-110 sm:h-10">Tambah alias</button></footer>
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
						<QuotaSlider bytes={u.quota} />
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
