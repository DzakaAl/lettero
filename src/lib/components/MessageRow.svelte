<script lang="ts">
	import Icon from './Icon.svelte';
	let { item, href, date, hapusLabel }: { item: { uid: number; from: string; subject: string; snippet: string; seen: boolean; hasAttachment: boolean }; href: string; date: string; hapusLabel: string } = $props();
</script>

<li class="group relative flex items-center gap-2 border-b border-zinc-100 px-2 py-0 hover:z-10 hover:shadow-[0_1px_3px_rgba(60,64,67,.3)] md:px-3 {item.seen ? 'bg-[#f7f9fc]' : 'bg-white'}">
	<input type="checkbox" name="uid" value={item.uid} aria-label="Pilih pesan" class="size-5 shrink-0 accent-accent" />
	<a {href} class="flex min-w-0 flex-1 flex-col gap-0.5 py-2.5 pr-2 md:flex-row md:items-center md:gap-4 md:py-2">
		<span class="w-48 shrink-0 truncate text-sm {item.seen ? '' : 'font-semibold'}">{item.from}</span>
		<span class="flex min-w-0 flex-1 items-center gap-1 text-sm">
			<span class="truncate {item.seen ? '' : 'font-semibold'}">{item.subject}</span>
			<span class="hidden shrink truncate text-zinc-500 md:inline">- {item.snippet}</span>
		</span>
		<span class="truncate text-xs text-zinc-500 md:hidden">{item.snippet}</span>
	</a>
	<span class="flex shrink-0 items-center gap-2 text-xs {item.seen ? 'text-zinc-500' : 'font-semibold'}">
		{#if item.hasAttachment}<Icon name="clip" class="size-4 text-zinc-500" />{/if}
		<span class="group-hover:md:hidden">{date}</span>
	</span>
	<span class="hidden items-center gap-1 group-hover:md:flex">
		<button type="submit" name="one" value={item.uid} formaction="?/hapus" class="grid size-9 place-items-center rounded-full hover:bg-zinc-200" aria-label={hapusLabel} title={hapusLabel}><Icon name="sampah" class="size-5" /></button>
		<button type="submit" name="one" value={item.uid} formaction={item.seen ? '?/belumBaca' : '?/sudahBaca'} class="grid size-9 place-items-center rounded-full hover:bg-zinc-200" aria-label={item.seen ? 'Tandai belum dibaca' : 'Tandai dibaca'} title={item.seen ? 'Tandai belum dibaca' : 'Tandai dibaca'}><Icon name="unread" class="size-5" /></button>
	</span>
</li>
