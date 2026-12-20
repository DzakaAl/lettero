<script lang="ts">
	// Lettero logo: a mailbox with its flag up ("new mail"). tone="light" for light backgrounds, "dark" for dark ones.
	let { tone = 'light', class: cls = 'size-9' }: { tone?: 'light' | 'dark'; class?: string } = $props();
	const c = $derived(tone === 'light' ? { back: '#7fa8ef', body: '#0b57d0', flag: '#d93025', post: '#0842a0', slot: '#ffffff' } : { back: '#bcd3fb', body: '#ffffff', flag: '#ffd27a', post: '#bcd3fb', slot: '#071c52' });
</script>

<svg viewBox="0 0 120 120" class={cls} role="img" aria-label="Lettero">
	<path d="M22 50a22 22 0 0 1 44 0v40H22z" fill={c.back} />
	<path d="M44 28h40a22 22 0 0 1 22 22v40H66V50a22 22 0 0 0-22-22z" fill={c.body} />
	<path d="M84 46V20h18v12H90" fill="none" stroke={c.flag} stroke-width="6" stroke-linejoin="round" />
	<path d="M56 90v20" stroke={c.post} stroke-width="8" />
	<path d="M30 62h28" stroke={c.slot} stroke-width="6" stroke-linecap="round" />
</svg>
