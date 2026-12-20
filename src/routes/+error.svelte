<script lang="ts">
	import { page } from '$app/state';
</script>

<svelte:head><title>Tidak ditemukan</title></svelte:head>
<main class="grid min-h-dvh place-items-center px-6 text-center">
	<div>
		<p class="text-6xl font-light text-accent">{page.status}</p>
		<p class="mt-3 text-zinc-700">{page.status === 404 ? 'Halaman tidak ditemukan' : 'Terjadi kesalahan. Coba lagi.'}</p>
		<a href="/inbox" class="mt-6 inline-block rounded-full bg-accent px-6 py-2.5 text-white">Ke Kotak Masuk</a>
	</div>
</main>
