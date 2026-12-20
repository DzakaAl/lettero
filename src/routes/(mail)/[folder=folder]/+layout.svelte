<script lang="ts">
	import { page } from '$app/state';
	import ListPane from '#lib/components/ListPane.svelte';
	import { fmtRelative } from '#lib/relative';

	let { data, children } = $props();
	const uid = $derived(page.params.uid ?? null);
	const last = $derived(fmtRelative(data.previous));
</script>

<!-- Gmail default: the list fills the content area; opening a message replaces it. -->
<div class="flex h-full min-h-0 flex-col">
	{#if page.url.searchParams.get('info') === 'penuh' && !uid}
		<p role="status" class="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">Email terkirim, tetapi salinan tidak tersimpan di Terkirim karena penyimpanan penuh.</p>
	{/if}
	{#if uid}
		<div class="flex min-h-0 flex-1 flex-col">{@render children()}</div>
	{:else}
		<div class="min-h-0 flex-1"><ListPane list={data.list} quota={data.quota} lastActive={last} /></div>
	{/if}
</div>
