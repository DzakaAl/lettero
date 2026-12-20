<script lang="ts">
	import { onMount } from 'svelte';
	import { generatePassword } from '#lib/password';
	import Icon from '#lib/components/Icon.svelte';

	let { input, labels = true, stack = false }: { input: string; labels?: boolean; stack?: boolean } = $props();
	let pw = $state('');
	let confirm = $state('');
	let show = $state(true);
	let copied = $state(false);

	function fresh() {
		pw = confirm = generatePassword();
		show = true;
		copied = false;
	}
	async function copy() {
		await navigator.clipboard.writeText(pw);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
	// A new suggestion every time the form opens.
	onMount(fresh);
</script>

<div class="grid gap-3 {stack ? '' : 'sm:col-span-2 sm:grid-cols-2'}">
	<label class="block text-sm"><span class="mb-1 block text-zinc-600 {labels ? '' : 'sr-only'}">Password</span><input name="password" bind:value={pw} type={show ? 'text' : 'password'} autocomplete="new-password" spellcheck="false" required class="{input} font-mono" /></label>
	<label class="block text-sm"><span class="mb-1 block text-zinc-600 {labels ? '' : 'sr-only'}">Ulangi password</span><input name="konfirmasi" bind:value={confirm} type={show ? 'text' : 'password'} autocomplete="new-password" spellcheck="false" required class="{input} font-mono" /></label>
	<div class="flex flex-wrap items-center gap-2 text-sm {stack ? '' : 'sm:col-span-2'}">
		<button type="button" onclick={fresh} class="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent-soft px-3 text-[#0b57d0] hover:brightness-95"><Icon name="refresh" class="size-4" /> Password acak baru</button>
		<button type="button" onclick={copy} disabled={!pw} class="inline-flex h-8 items-center gap-1.5 rounded-full px-3 hover:bg-zinc-100"><Icon name={copied ? 'check' : 'file'} class="size-4" /> {copied ? 'Tersalin' : 'Salin'}</button>
		<button type="button" onclick={() => (show = !show)} class="inline-flex h-8 items-center gap-1.5 rounded-full px-3 hover:bg-zinc-100"><Icon name="eye" class="size-4" /> {show ? 'Sembunyikan' : 'Tampilkan'}</button>
		<span class="text-xs text-zinc-500 {stack ? 'basis-full' : ''}">Salin dulu sebelum menutup.</span>
	</div>
</div>
