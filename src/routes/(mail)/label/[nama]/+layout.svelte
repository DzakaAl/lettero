<script lang="ts">
	import { page } from '$app/state';
	import ListPane from '#lib/components/ListPane.svelte';
	import { fmtRelative } from '#lib/relative';

	let { data, children } = $props();
	const uid = $derived(page.params.uid ?? null);
	const last = $derived(fmtRelative(data.previous));
</script>

<!-- Same as the folders: the list fills the content area; opening a message replaces it. -->
<div class="flex h-full min-h-0 flex-col">
	{#if uid}
		<div class="flex min-h-0 flex-1 flex-col">{@render children()}</div>
	{:else}
		<div class="min-h-0 flex-1"><ListPane list={data.list} quota={data.quota} lastActive={last} /></div>
	{/if}
</div>
