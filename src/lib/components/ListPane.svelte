<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Icon from './Icon.svelte';
	import { ui } from '#lib/search.svelte';

	type Item = { key: string; folder: string; uid: number; flagged: boolean; from: string; subject: string; snippet: string; seen: boolean; hasAttachment: boolean; attachNames: string[]; date: string };
	type List = { view: string; label: string; q: string; hal: number; pages: number; total: number; unread: number; items: Item[] };
	let { list, quota = null, lastActive = '' }: { list: List; quota?: { used: number; quota: number } | null; lastActive?: string } = $props();

	let sel = $state<string[]>([]);
	let menu = $state<string | null>(null);
	let spinning = $state(false);
	$effect(() => {
		// drop selections that are no longer in the visible list
		const keys = new Set(list.items.map((i) => i.key));
		const kept = untrack(() => sel).filter((k) => keys.has(k));
		if (kept.length !== untrack(() => sel).length) sel = kept;
	});
	const act = (n: string) => `/${list.view}?/${n}`;
	const allOn = $derived(list.items.length > 0 && sel.length === list.items.length);
	const some = $derived(sel.length > 0 && !allOn);
	const href = (i: Item) => (list.view === 'draf' ? `/tulis?draf=${i.uid}` : list.view === 'berbintang' ? `/berbintang/${i.folder}-${i.uid}` : `/${list.view}/${i.uid}`);
	const qs = (hal: number) => `?hal=${hal}${list.q ? `&q=${encodeURIComponent(list.q)}` : ''}`;
	const from = $derived(list.total ? (list.hal - 1) * 50 + 1 : 0);
	const to = $derived(Math.min(list.hal * 50, list.total));
	const pickBy = (fn: (i: Item) => boolean) => {
		sel = list.items.filter(fn).map((i) => i.key);
		menu = null;
	};
	const empties: Record<string, [string, string]> = {
		inbox: ['inbox', 'Kotak masuk kosong'],
		berbintang: ['star', 'Belum ada email berbintang'],
		terkirim: ['terkirim', 'Belum ada email terkirim'],
		draf: ['draf', 'Belum ada draf'],
		spam: ['spam', 'Tidak ada spam. Bagus!'],
		sampah: ['sampah', 'Sampah kosong']
	};
	const empty = $derived(list.q ? ['search', `Tidak ada email yang cocok dengan "${list.q}"`] : (empties[list.view] ?? ['label', 'Belum ada email di label ini']));
	const palette = ['bg-rose-500', 'bg-orange-500', 'bg-amber-600', 'bg-emerald-600', 'bg-teal-600', 'bg-sky-600', 'bg-indigo-500', 'bg-fuchsia-600'];
	const avatarBg = (n: string) => palette[[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % palette.length];
	const hapusLabel = $derived(list.view === 'sampah' ? 'Hapus permanen' : 'Hapus');
	const tb = 'grid size-10 place-items-center rounded-full hover:bg-zinc-100 disabled:opacity-40';
	const mi = 'flex h-9 w-full items-center px-4 text-left text-sm hover:bg-zinc-100';
	let lastTop = 0;
	function onScroll(e: Event) {
		const t = (e.currentTarget as HTMLElement).scrollTop;
		ui.fabCompact = t > lastTop && t > 40;
		lastTop = t;
	}
	async function refresh() {
		spinning = true;
		await invalidateAll();
		setTimeout(() => (spinning = false), 400);
	}
</script>

<svelte:window onclick={() => (menu = null)} />

<form method="POST" action="/{list.view}" class="@container flex h-full min-h-0 flex-col" use:enhance={() => async ({ update }) => { sel = []; await update({ reset: false }); }}>
	{#each sel as k (k)}<input type="hidden" name="uid" value={k} />{/each}

	<p class="shrink-0 px-4 pt-1 pb-1 text-xs text-zinc-500 md:hidden">{list.label}</p>
	<!-- Toolbar 48 px -->
	<div class="relative z-20 flex h-12 shrink-0 items-center gap-0.5 border-b border-zinc-100 px-2">
		<div class="relative flex items-center rounded-full hover:bg-zinc-100">
			<label class="grid size-10 cursor-pointer place-items-center" title="Pilih semua">
				<input type="checkbox" class="cb" checked={allOn} indeterminate={some} onchange={(e) => (sel = e.currentTarget.checked ? list.items.map((i) => i.key) : [])} aria-label="Pilih semua" />
			</label>
			<button type="button" class="-ml-2 grid h-10 w-6 place-items-center" aria-label="Pilihan" title="Pilihan" onclick={(e) => { e.stopPropagation(); menu = menu === 'pilih' ? null : 'pilih'; }}><Icon name="chevdown" class="size-4" /></button>
			{#if menu === 'pilih'}
				<div class="absolute top-11 left-0 z-30 w-44 rounded-lg bg-white py-1 shadow-[0_4px_16px_rgba(0,0,0,.2)]" role="menu" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
					<button type="button" class={mi} onclick={() => pickBy(() => true)}>Semua</button>
					<button type="button" class={mi} onclick={() => pickBy(() => false)}>Tidak ada</button>
					<button type="button" class={mi} onclick={() => pickBy((i) => i.seen)}>Dibaca</button>
					<button type="button" class={mi} onclick={() => pickBy((i) => !i.seen)}>Belum dibaca</button>
					<button type="button" class={mi} onclick={() => pickBy((i) => i.flagged)}>Berbintang</button>
				</div>
			{/if}
		</div>

		{#if sel.length === 0}
			<button type="button" class={tb} onclick={refresh} aria-label="Segarkan" title="Segarkan"><Icon name="refresh" class="size-5 {spinning ? 'animate-spin' : ''}" /></button>
			<span class="relative">
				<button type="button" class={tb} aria-label="Lainnya" title="Lainnya" onclick={(e) => { e.stopPropagation(); menu = menu === 'more' ? null : 'more'; }}><Icon name="more" class="size-5" /></button>
				{#if menu === 'more'}
					<div class="absolute top-11 left-0 z-30 w-52 rounded-lg bg-white py-1 shadow-[0_4px_16px_rgba(0,0,0,.2)]" role="menu" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
						<button type="button" class={mi} onclick={() => pickBy((i) => !i.seen)}>Pilih yang belum dibaca</button>
						<button type="button" class={mi} onclick={() => pickBy((i) => i.flagged)}>Pilih yang berbintang</button>
					</div>
				{/if}
			</span>
		{:else}
			<button type="submit" formaction={act('hapus')} class={tb} aria-label={hapusLabel} title={hapusLabel}><Icon name="sampah" class="size-5" /></button>
			{#if list.view === 'spam'}
				<button type="submit" formaction={act('bukanSpam')} class="h-10 rounded-full px-3 text-sm hover:bg-zinc-100">Bukan spam</button>
			{:else if list.view !== 'sampah'}
				<button type="submit" formaction={act('spam')} class={tb} aria-label="Laporkan spam" title="Spam"><Icon name="spam" class="size-5" /></button>
			{/if}
			<button type="submit" formaction={act('sudahBaca')} class={tb} aria-label="Tandai dibaca" title="Tandai dibaca"><Icon name="read" class="size-5" /></button>
			<button type="submit" formaction={act('belumBaca')} class={tb} aria-label="Tandai belum dibaca" title="Tandai belum dibaca"><Icon name="unread" class="size-5" /></button>
			<span class="relative">
				<button type="button" class={tb} aria-label="Pindahkan ke" title="Pindahkan ke" onclick={(e) => { e.stopPropagation(); menu = menu === 'pindah' ? null : 'pindah'; }}><Icon name="move" class="size-5" /></button>
				{#if menu === 'pindah'}
					<div class="absolute top-11 left-0 z-30 w-48 rounded-lg bg-white py-1 shadow-[0_4px_16px_rgba(0,0,0,.2)]" role="menu" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
						<p class="px-4 py-1.5 text-xs text-zinc-500">Pindahkan ke</p>
						{#if list.view !== 'inbox'}<button type="submit" formaction={act('pindah')} name="ke" value="inbox" class={mi}>Kotak Masuk</button>{/if}
						{#if list.view !== 'spam'}<button type="submit" formaction={act('pindah')} name="ke" value="spam" class={mi}>Spam</button>{/if}
						{#if list.view !== 'sampah'}<button type="submit" formaction={act('pindah')} name="ke" value="sampah" class={mi}>Sampah</button>{/if}
					</div>
				{/if}
			</span>
			<span class="ml-1 text-xs text-zinc-600">{sel.length} dipilih</span>
		{/if}

		<span class="ml-auto flex items-center gap-1 pr-1 text-xs text-zinc-600">
			{#if list.total}<span class="px-1">{from}&ndash;{to} dari {list.total}</span>{/if}
			{#if list.hal > 1}<a class={tb} aria-label="Lebih baru" title="Lebih baru" href={qs(list.hal - 1)}><Icon name="chevleft" class="size-5" /></a>{:else}<span class="{tb} opacity-40"><Icon name="chevleft" class="size-5" /></span>{/if}
			{#if list.hal < list.pages}<a class={tb} aria-label="Lebih lama" title="Lebih lama" href={qs(list.hal + 1)}><Icon name="chevright" class="size-5" /></a>{:else}<span class="{tb} opacity-40"><Icon name="chevright" class="size-5" /></span>{/if}
		</span>
	</div>

	{#if list.q}<p class="shrink-0 border-b border-zinc-100 px-4 py-2 text-sm text-zinc-600">Hasil untuk <strong class="text-ink">{list.q}</strong> di {list.label}</p>{/if}

	<!-- Rows -->
	<div class="min-h-0 flex-1 overflow-y-auto max-md:pb-[88px]" onscroll={onScroll}>
		{#if list.items.length === 0}
			<div class="flex h-full min-h-64 flex-col items-center justify-center gap-3 px-6 text-center text-zinc-500">
				<Icon name={empty[0]} class="size-16 text-zinc-300" />
				<p class="text-base">{empty[1]}</p>
			</div>
		{:else}
			<ul>
				{#each list.items as i (i.key)}
					{@const bg = i.seen ? 'bg-[#f2f6fc]' : 'bg-white'}
					<li class="group border-b border-zinc-200/80 hover:z-10 hover:shadow-[0_1px_3px_rgba(60,64,67,.3)] {bg}">
						<div class="relative hidden min-h-10 grid-cols-[auto_auto_190px_minmax(0,1fr)_72px] items-center gap-x-2 px-2 py-1 text-sm md:grid">
						<label class="grid size-10 cursor-pointer place-items-center rounded-full hover:bg-zinc-200/60"><input type="checkbox" bind:group={sel} value={i.key} class="cb" aria-label="Pilih pesan" /></label>
						<button type="submit" formaction="/{list.view}?/bintang&nilai={i.flagged ? 0 : 1}" name="one" value={i.key} class="grid size-8 place-items-center rounded-full hover:bg-zinc-200/70 {i.flagged ? 'text-amber-400' : 'text-zinc-400'}" aria-label={i.flagged ? 'Hapus bintang' : 'Beri bintang'} title={i.flagged ? 'Hapus bintang' : 'Beri bintang'}><Icon name="star" class="size-5" filled={i.flagged} /></button>
						<a href={href(i)} class="col-start-3 truncate {i.seen ? '' : 'font-semibold'} after:absolute after:inset-0 after:content-['']" tabindex="-1" aria-label="{i.from}: {i.subject}">{i.from}</a>
						<div class="relative z-[1] col-start-4 min-w-0">
							<a href={href(i)} class="flex min-w-0 items-baseline gap-1" tabindex="0">
								<span class="max-w-[70%] shrink-0 truncate {i.seen ? '' : 'font-semibold'}">{i.subject}</span>
								<span class="min-w-0 flex-1 truncate text-zinc-500">&ndash; {i.snippet}</span>
							</a>
							{#if i.attachNames.length}
								<div class="mt-1 mb-0.5 flex gap-2 overflow-hidden">
									{#each i.attachNames as n, k (k)}<a href={href(i)} tabindex="-1" class="flex h-6 max-w-44 min-w-0 items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-2.5 text-xs text-zinc-700"><Icon name="clip" class="size-3.5 shrink-0 text-zinc-500" /><span class="truncate">{n}</span></a>{/each}
								</div>
							{/if}
						</div>
						<span class="relative z-[1] col-start-5 flex items-center justify-end gap-1.5 text-xs whitespace-nowrap {i.seen ? 'text-zinc-500' : 'font-semibold text-ink'}">
							<span class="group-hover:hidden">{i.date}</span>
						</span>
						<span class="absolute top-2 right-2 z-20 hidden -translate-y-0 items-center gap-0.5 rounded-full pl-2 {bg} group-hover:flex">
							<button type="submit" formaction={act('hapus')} name="one" value={i.key} class="grid size-8 place-items-center rounded-full hover:bg-zinc-200" aria-label={hapusLabel} title={hapusLabel}><Icon name="sampah" class="size-[18px]" /></button>
							<button type="submit" formaction={act(i.seen ? 'belumBaca' : 'sudahBaca')} name="one" value={i.key} class="grid size-8 place-items-center rounded-full hover:bg-zinc-200" aria-label={i.seen ? 'Tandai belum dibaca' : 'Tandai dibaca'} title={i.seen ? 'Tandai belum dibaca' : 'Tandai dibaca'}><Icon name={i.seen ? 'unread' : 'read'} class="size-[18px]" /></button>
							{#if list.view !== 'spam' && list.view !== 'sampah'}<button type="submit" formaction={act('spam')} name="one" value={i.key} class="grid size-8 place-items-center rounded-full hover:bg-zinc-200" aria-label="Spam" title="Spam"><Icon name="spam" class="size-[18px]" /></button>{/if}
						</span>
					</div>
						<div class="flex items-start gap-3 px-3 py-2.5 md:hidden">
							<button type="button" onclick={() => (sel = sel.includes(i.key) ? sel.filter((k) => k !== i.key) : [...sel, i.key])} class="grid size-10 shrink-0 place-items-center rounded-full text-lg text-white {sel.includes(i.key) ? 'bg-accent' : avatarBg(i.from)}" aria-label={sel.includes(i.key) ? 'Batal pilih' : 'Pilih pesan'} aria-pressed={sel.includes(i.key)}>{#if sel.includes(i.key)}<Icon name="check" class="size-5" />{:else}{i.from[0]?.toUpperCase() ?? '?'}{/if}</button>
							<a href={href(i)} class="min-w-0 flex-1" aria-label="{i.from}: {i.subject}">
								<span class="flex items-baseline justify-between gap-2"><span class="truncate text-[15px] {i.seen ? '' : 'font-semibold'}">{i.from}</span><span class="shrink-0 text-xs {i.seen ? 'text-zinc-500' : 'font-semibold text-accent'}">{i.date}</span></span>
								<span class="block truncate text-sm {i.seen ? '' : 'font-semibold'}">{i.subject}</span>
								<span class="block truncate text-sm text-zinc-500">{i.snippet}</span>
								{#if i.attachNames.length}<span class="mt-1 flex gap-2 overflow-hidden">{#each i.attachNames.slice(0, 2) as n, k (k)}<span class="flex h-6 max-w-36 items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-2.5 text-xs text-zinc-700"><Icon name="clip" class="size-3.5 shrink-0 text-zinc-500" /><span class="truncate">{n}</span></span>{/each}</span>{/if}
							</a>
							<button type="submit" formaction="/{list.view}?/bintang&nilai={i.flagged ? 0 : 1}" name="one" value={i.key} class="mt-6 grid size-8 shrink-0 place-items-center rounded-full {i.flagged ? 'text-amber-400' : 'text-zinc-400'}" aria-label={i.flagged ? 'Hapus bintang' : 'Beri bintang'}><Icon name="star" class="size-5" filled={i.flagged} /></button>
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	<!-- Footer -->
	<div class="flex h-8 shrink-0 items-center justify-between gap-3 border-t border-zinc-100 px-4 text-[11px] text-zinc-500">
		<span class="truncate">{#if lastActive}Aktivitas terakhir: {lastActive}{/if}</span>
			</div>
</form>
