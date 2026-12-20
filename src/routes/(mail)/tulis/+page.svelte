<script lang="ts">
	import { goto } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import ListPane from '#lib/components/ListPane.svelte';
	import Composer from '#lib/components/Composer.svelte';
	import { fmtRelative } from '#lib/relative';

	let { data } = $props();
	let min = $state(false);
	let max = $state(false);
	const close = () => goto('/inbox');
	const title = $derived(data.pre.fwd ? 'Teruskan' : data.pre.inReplyTo ? 'Balas' : data.draftUid ? 'Draf' : 'Pesan baru');
</script>

<svelte:head><title>Tulis - Lettero</title></svelte:head>

<!-- Inbox stays visible behind the floating window on desktop -->
<div class="hidden h-full md:block">
	<ListPane list={data.list} quota={data.quota} lastActive={fmtRelative(data.previous)} />
</div>

<section
	class="fixed z-50 flex flex-col overflow-hidden bg-white shadow-[0_8px_32px_rgba(0,0,0,.28)] max-md:inset-0 md:right-6 md:bottom-0 md:rounded-t-xl {max ? 'md:h-[min(85dvh,800px)] md:w-[min(920px,calc(100vw-2rem))]' : 'md:h-[560px] md:w-[540px]'} {min ? 'md:h-10!' : ''}"
	aria-label="Jendela tulis email"
>
	<header class="flex h-10 shrink-0 items-center gap-1 bg-[#f2f6fc] pr-1 pl-4 text-sm font-medium">
		<span class="flex-1 truncate">{title}{data.pre.subject ? `: ${data.pre.subject}` : ''}</span>
		<button type="button" class="hidden size-8 place-items-center rounded-full hover:bg-zinc-200/70 md:grid" onclick={() => (min = !min)} aria-label="Kecilkan" title="Kecilkan"><Icon name="minimize" class="size-4" /></button>
		<button type="button" class="hidden size-8 place-items-center rounded-full hover:bg-zinc-200/70 md:grid" onclick={() => { max = !max; min = false; }} aria-label="Perbesar" title="Perbesar"><Icon name="maximize" class="size-4" /></button>
		<button type="button" class="grid size-8 place-items-center rounded-full hover:bg-zinc-200/70" onclick={close} aria-label="Tutup" title="Tutup"><Icon name="x" class="size-5" /></button>
	</header>
	{#if !min}
		<div class="min-h-0 flex-1">
			<Composer pre={data.pre} keyId={data.key} draftUid={data.draftUid} fwdNames={data.fwdNames} onDiscard={close} />
		</div>
	{/if}
</section>
