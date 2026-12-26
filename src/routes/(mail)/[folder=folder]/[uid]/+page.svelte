<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll, goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Composer from '#lib/components/Composer.svelte';
	import { fmtBytes } from '#lib/format';
	import { printMessage } from '#lib/print';

	let { data } = $props();
	const m = $derived(data.msg);
	const ref = $derived(data.ref);
	let details = $state(false);
	let moveMenu = $state(false);
	let moreMenu = $state(false);
	let inline = $state<'balas' | 'semua' | 'teruskan' | null>(null);
	let starred = $derived(m.flagged);
	const addr = (a: { name: string; address: string }) => (a.name ? `${a.name} <${a.address}>` : a.address);
	// BASE comes before the mail's own CSS so the mail wins. ROOT/BODY are inline and !important, which no mail rule can
	// outrank: the iframe is sized from the content, so the page itself must never take its height from the iframe.
	const BASE = 'body{font:14px/1.5 Arial,Helvetica,sans-serif;color:#222;margin:12px;overflow-wrap:break-word}img:not(table img){max-width:100%;height:auto}.blocked-img{display:inline-block;box-sizing:border-box;max-width:100%;overflow:hidden;vertical-align:middle;background:#f1f3f4;color:#5f6368;font-size:12px;line-height:1.3;padding:4px 8px;border-radius:4px}blockquote{border-left:3px solid #ccc;margin-left:0;padding-left:12px;color:#555}';
	const AUTO = 'height:auto!important;min-height:0!important;max-height:none!important;width:auto!important;min-width:0!important;max-width:none!important;display:block!important;float:none!important;';
	const ROOT = AUTO + 'margin:0!important;padding:0!important;border:0!important;overflow-x:auto!important;overflow-y:hidden!important';
	const BODY = AUTO + 'overflow:visible!important';
	const doc = $derived(
		m.html
			? `<!doctype html><html style="${ROOT}"><head><meta charset="utf-8"><base target="_blank"><style>${BASE}</style></head><body style="${BODY}">${m.html}</body></html>`
			: ''
	);
	let frame = $state<HTMLIFrameElement>();
	let scroller = $state<HTMLDivElement>();
	let frameH = $state(120);
	let measured = 0; // pane width at the last measurement
	// srcdoc iframe with allow-same-origin but NO allow-scripts: no script can run inside, the parent only measures.
	function fit() {
		const d = frame?.contentDocument;
		if (!frame || !d?.body) return;
		const top = scroller?.scrollTop ?? 0;
		measured = frame.clientWidth;
		// Collapsed while measuring: scrollHeight is then the content's full height, overflowing parts included.
		frame.style.height = '0px';
		// Mail wider than the pane (fixed-width newsletters on a phone): shrink it to fit, like the Gmail app.
		d.body.style.zoom = '1';
		const wide = d.documentElement.scrollWidth;
		if (wide > measured + 1) d.body.style.zoom = String(Math.max(0.5, measured / wide));
		const bar = d.documentElement.scrollWidth > measured + 1 ? 16 : 0; // still too wide: leave space for the scrollbar
		frameH = Math.max(80, Math.ceil(d.documentElement.scrollHeight) + bar);
		frame.style.height = `${frameH}px`;
		if (scroller) scroller.scrollTop = top;
	}
	$effect(() => {
		// no inline onload attribute: the CSP forbids inline handlers
		const f = frame;
		if (!f) return;
		f.addEventListener('load', fit);
		// Width changes come from the window and from collapsing the sidebar.
		// Next frame: fit() resizes the observed iframe, which must not happen inside the observer callback.
		let raf = 0;
		const ro = new ResizeObserver(() => {
			cancelAnimationFrame(raf);
			raf = requestAnimationFrame(() => {
				if (f.clientWidth !== measured) fit();
			});
		});
		ro.observe(f);
		return () => {
			f.removeEventListener('load', fit);
			ro.disconnect();
			cancelAnimationFrame(raf);
		};
	});
	onMount(() => {
		if (data.wasUnread) invalidateAll();
	});
	function print() {
		const list = (a: typeof m.to) => a.map(addr).join(', ');
		const rows: [string, string][] = [['Dari', addr(m.from)], ['Kepada', list(m.to)], ['Cc', list(m.cc)], ['Tanggal', m.date], ['Lampiran', m.attachments.map((a) => a.filename).join(', ')]];
		printMessage({ subject: m.subject, rows, html: m.html, text: m.text || '(kosong)' }, BASE);
	}
	function onkeydown(e: KeyboardEvent) {
		if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') {
			e.preventDefault();
			print();
		}
	}
	function reply(e: MouseEvent, mode: 'balas' | 'semua' | 'teruskan') {
		if (window.innerWidth >= 1024) {
			e.preventDefault();
			inline = mode;
		}
	}
	// newer/older within the list page that was loaded (the folder load uses page 1 here)
	const keyOf = $derived(data.folder === 'berbintang' ? '' : `${data.folder}:${m.uid}`);
	const items = $derived(data.list?.items ?? []);
	const idx = $derived(items.findIndex((i: { key: string }) => i.key === keyOf));
	const neigh = (d: number) => {
		const t = items[idx + d];
		return idx >= 0 && t ? `/${data.list.view}/${t.uid}` : null;
	};
	const newer = $derived(neigh(-1));
	const older = $derived(neigh(1));
	const pos = $derived(idx >= 0 ? (data.list.hal - 1) * 50 + idx + 1 : 0);
	const ib = 'grid size-10 place-items-center rounded-full hover:bg-zinc-100';
	const pill = 'flex h-10 items-center gap-2 rounded-full border border-zinc-300 px-5 text-sm hover:bg-zinc-50';
	const initial = $derived((m.from.name || m.from.address || '?')[0].toUpperCase());
</script>

<svelte:head><title>{m.subject} - Lettero</title></svelte:head>

<!-- Actions toolbar 48 px -->
<form method="POST" use:enhance class="relative z-20 flex h-12 shrink-0 items-center gap-0.5 border-b border-zinc-100 px-2">
	<a href="/{data.view}" class="{ib} max-md:mr-auto" aria-label="Kembali ke {data.folderLabel}" title="Kembali"><Icon name="back" class="size-5" /></a>
	<span class="mx-1 h-5 w-px bg-zinc-200 max-md:hidden"></span>
	{#if data.folder === 'spam'}
		<button formaction="?/bukanSpam" class="h-10 rounded-full px-3 text-sm hover:bg-zinc-100 max-md:hidden">Bukan spam</button>
	{:else if data.folder !== 'sampah'}
		<button formaction="?/spam" class="{ib} max-md:hidden" aria-label="Laporkan spam" title="Laporkan spam"><Icon name="spam" class="size-5" /></button>
	{/if}
	<button formaction="?/hapus" class={ib} aria-label={data.folder === 'sampah' ? 'Hapus permanen' : 'Hapus'} title={data.folder === 'sampah' ? 'Hapus permanen' : 'Hapus'}><Icon name="sampah" class="size-5" /></button>
	<span class="mx-1 h-5 w-px bg-zinc-200 max-md:hidden"></span>
	<button formaction="?/belumBaca" class={ib} aria-label="Tandai belum dibaca" title="Tandai belum dibaca"><Icon name="unread" class="size-5" /></button>
	<span class="relative max-md:hidden">
		<button type="button" class={ib} aria-label="Pindahkan ke" title="Pindahkan ke" onclick={(e) => { e.stopPropagation(); moveMenu = !moveMenu; }}><Icon name="move" class="size-5" /></button>
		{#if moveMenu}
			<div class="absolute top-11 left-0 z-30 w-48 rounded-lg bg-white py-1 shadow-[0_4px_16px_rgba(0,0,0,.2)]" role="menu" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
				<p class="px-4 py-1.5 text-xs text-zinc-500">Pindahkan ke</p>
				{#if data.folder !== 'inbox'}<button formaction="?/pindah" name="ke" value="inbox" class="flex h-9 w-full items-center px-4 text-left text-sm hover:bg-zinc-100">Kotak Masuk</button>{/if}
				{#if data.folder !== 'spam'}<button formaction="?/pindah" name="ke" value="spam" class="flex h-9 w-full items-center px-4 text-left text-sm hover:bg-zinc-100">Spam</button>{/if}
				{#if data.folder !== 'sampah'}<button formaction="?/pindah" name="ke" value="sampah" class="flex h-9 w-full items-center px-4 text-left text-sm hover:bg-zinc-100">Sampah</button>{/if}
			</div>
		{/if}
	</span>
	<span class="relative md:hidden">
		<button type="button" class={ib} aria-label="Lainnya" title="Lainnya" onclick={(e) => { e.stopPropagation(); moreMenu = !moreMenu; }}><Icon name="more" class="size-5" /></button>
		{#if moreMenu}
			<div class="absolute top-11 right-0 z-30 w-52 rounded-lg bg-white py-1 shadow-[0_4px_16px_rgba(0,0,0,.2)]" role="menu" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={() => {}}>
				{#if data.folder === 'spam'}<button formaction="?/bukanSpam" class="flex h-9 w-full items-center px-4 text-left text-sm hover:bg-zinc-100">Bukan spam</button>{:else if data.folder !== 'sampah'}<button formaction="?/spam" class="flex h-9 w-full items-center px-4 text-left text-sm hover:bg-zinc-100">Laporkan spam</button>{/if}
				<p class="px-4 pt-1.5 text-xs text-zinc-500">Pindahkan ke</p>
				{#if data.folder !== 'inbox'}<button formaction="?/pindah" name="ke" value="inbox" class="flex h-9 w-full items-center px-4 text-left text-sm hover:bg-zinc-100">Kotak Masuk</button>{/if}
				{#if data.folder !== 'spam'}<button formaction="?/pindah" name="ke" value="spam" class="flex h-9 w-full items-center px-4 text-left text-sm hover:bg-zinc-100">Spam</button>{/if}
				{#if data.folder !== 'sampah'}<button formaction="?/pindah" name="ke" value="sampah" class="flex h-9 w-full items-center px-4 text-left text-sm hover:bg-zinc-100">Sampah</button>{/if}
			</div>
		{/if}
	</span>
	<span class="ml-auto flex items-center gap-0.5 text-xs text-zinc-600 max-md:hidden">
		{#if pos}<span class="mr-1 hidden px-1 sm:inline">{pos} dari {data.list.total}</span>{/if}
		{#if newer}<a href={newer} class={ib} aria-label="Lebih baru" title="Lebih baru"><Icon name="chevleft" class="size-5" /></a>{:else}<span class="{ib} opacity-40"><Icon name="chevleft" class="size-5" /></span>{/if}
		{#if older}<a href={older} class={ib} aria-label="Lebih lama" title="Lebih lama"><Icon name="chevright" class="size-5" /></a>{:else}<span class="{ib} opacity-40"><Icon name="chevright" class="size-5" /></span>{/if}
	</span>
</form>

<svelte:window {onkeydown} onclick={() => { moveMenu = false; moreMenu = false; }} />

<!-- Stable gutter: the pane keeps its width while fit() collapses the iframe and the scrollbar goes away -->
<div bind:this={scroller} class="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-gutter:stable]">
	<div class="px-4 pt-4 md:px-6">
		<div class="flex items-start gap-3">
			<h1 class="min-w-0 flex-1 text-[22px] leading-8 font-normal break-words">{m.subject}</h1>
			<span class="mt-1.5 shrink-0 rounded bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">{data.folderLabel}</span>
			<button type="button" class="{ib} -mt-0.5 hidden sm:grid" onclick={print} aria-label="Cetak" title="Cetak"><Icon name="print" class="size-5" /></button>
		</div>

		<div class="mt-5 flex items-start gap-3">
			<span class="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-lg text-white">{initial}</span>
			<div class="min-w-0 flex-1 text-sm">
				<p class="flex flex-wrap items-baseline gap-x-2"><strong class="truncate">{m.from.name || m.from.address}</strong> <span class="truncate text-xs text-zinc-500">&lt;{m.from.address}&gt;</span></p>
				<button type="button" class="flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-800" onclick={() => (details = !details)} aria-expanded={details}>kepada {m.to.length && m.to[0].address === data.me && m.to.length === 1 ? 'saya' : m.to.map((a) => a.name || a.address).join(', ') || '-'} <Icon name="chevdown" class="size-3.5 {details ? 'rotate-180' : ''}" /></button>
			</div>
			<div class="flex shrink-0 items-center gap-0.5">
				<time class="mr-1 hidden text-xs text-zinc-500 md:block">{data.dateShort} ({data.ago})</time>
				<form method="POST" action="?/bintang&nilai={starred ? 0 : 1}" use:enhance={() => async ({ update }) => { starred = !starred; await update({ reset: false }); }}>
					<button class="{ib} {starred ? 'text-amber-400' : 'text-zinc-500'}" aria-label={starred ? 'Hapus bintang' : 'Beri bintang'} title={starred ? 'Hapus bintang' : 'Beri bintang'}><Icon name="star" class="size-5" filled={starred} /></button>
				</form>
				<a href="/tulis?balas={ref}" onclick={(e) => reply(e, 'balas')} class={ib} aria-label="Balas" title="Balas"><Icon name="reply" class="size-5" /></a>
			</div>
		</div>
		<time class="mt-1 block pl-[52px] text-xs text-zinc-500 md:hidden">{data.dateShort} ({data.ago})</time>
		{#if details}
			<dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg bg-zinc-50 p-3 pl-4 text-xs md:ml-[52px]">
				<dt class="text-zinc-500">dari</dt><dd class="break-all">{addr(m.from)}</dd>
				<dt class="text-zinc-500">kepada</dt><dd class="break-all">{m.to.map(addr).join(', ') || '-'}</dd>
				{#if m.cc.length}<dt class="text-zinc-500">cc</dt><dd class="break-all">{m.cc.map(addr).join(', ')}</dd>{/if}
				<dt class="text-zinc-500">tanggal</dt><dd>{m.date}</dd>
			</dl>
		{/if}

		{#if m.hasRemoteImages && !data.showImages}
			<div class="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-900 md:ml-[52px]">
				<span>Gambar dari luar disembunyikan demi keamanan.</span>
				<a href="?gambar=1" class="rounded-full bg-white px-4 py-1 font-medium text-accent shadow-sm">Tampilkan gambar</a>
			</div>
		{/if}
	</div>

	<!-- Body: iframe sized to its content, the reader pane scrolls -->
	<div class="mt-3 px-4 md:pr-6 md:pl-[76px]">
		{#if m.html}
			<iframe bind:this={frame} title="Isi email" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" srcdoc={doc} style="height: {frameH}px" class="block w-full rounded-lg bg-white"></iframe>
		{:else}
			<pre class="font-sans text-sm leading-relaxed break-words whitespace-pre-wrap">{m.text || '(kosong)'}</pre>
		{/if}
	</div>

	<div class="px-4 pt-4 pb-6 md:pr-6 md:pl-[76px]">
		{#if m.attachments.length}
			<p class="mb-2 text-xs text-zinc-500">{m.attachments.length} lampiran</p>
			<ul class="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
				{#each m.attachments as a (a.part)}
					<li>
						<a href="{data.attach}/{m.uid}/{a.part}" class="flex h-14 items-center gap-3 rounded-xl border border-zinc-200 px-3 hover:bg-zinc-50" download>
							<span class="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent"><Icon name="file" class="size-5" /></span>
							<span class="min-w-0 flex-1"><span class="block truncate text-sm">{a.filename}</span><span class="text-xs text-zinc-500">{fmtBytes(a.size)}</span></span>
							<Icon name="download" class="size-5 shrink-0 text-zinc-500" />
						</a>
					</li>
				{/each}
			</ul>
		{/if}

		{#if inline}
			<div class="mt-4 overflow-hidden rounded-xl border border-zinc-300 shadow-sm">
				<div class="flex h-9 items-center justify-between bg-[#f2f6fc] pr-1 pl-4 text-sm"><span>{inline === 'teruskan' ? 'Teruskan' : 'Balas'}</span><button type="button" class="grid size-8 place-items-center rounded-full hover:bg-zinc-200/70" onclick={() => (inline = null)} aria-label="Tutup balasan"><Icon name="x" class="size-4" /></button></div>
				<div class="h-[420px]">{#key inline}<Composer pre={data.prefills[inline]} keyId={crypto.randomUUID()} onDiscard={() => (inline = null)} compact />{/key}</div>
			</div>
		{/if}
	</div>
	{#if !inline}
		<div class="px-4 pb-6 md:pr-6 md:pl-[76px] max-md:sticky max-md:bottom-0 max-md:mt-auto max-md:z-10 max-md:border-t max-md:border-zinc-200 bg-white max-md:py-2.5 max-md:pb-[max(0.625rem,env(safe-area-inset-bottom))]">
			<div class="flex gap-2 max-md:overflow-x-auto md:flex-wrap">
				<a href="/tulis?balas={ref}" onclick={(e) => reply(e, 'balas')} class="{pill} shrink-0"><Icon name="reply" class="size-4" /> Balas</a>
				{#if data.hasOthers}<a href="/tulis?semua={ref}" onclick={(e) => reply(e, 'semua')} class="{pill} shrink-0"><Icon name="reply" class="size-4" /> Balas semua</a>{/if}
				<a href="/tulis?teruskan={ref}" onclick={(e) => reply(e, 'teruskan')} class="{pill} shrink-0"><Icon name="forward" class="size-4" /> Teruskan</a>
			</div>
		</div>
	{/if}
</div>
