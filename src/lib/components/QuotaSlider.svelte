<script lang="ts">
	import { QUOTA_MIN_MB, QUOTA_MAX_MB, QUOTA_STEP_MB, QUOTA_DEFAULT_MB } from '#lib/quota';

	// bytes: current quota (0 = unlimited, undefined = new account).
	let { bytes, mb: initialMb, unlimited: initialUnlimited = false }: { bytes?: number; mb?: string; unlimited?: boolean } = $props();

	const id = $props.id();
	const clamp = (n: number) => Math.min(QUOTA_MAX_MB, Math.max(QUOTA_MIN_MB, Math.round(n)));
	const start = () => {
		if (initialMb && Number.isFinite(Number(initialMb))) return clamp(Number(initialMb));
		if (bytes && bytes > 0) return clamp(bytes / 1024 ** 2);
		return QUOTA_DEFAULT_MB;
	};
	let mb = $state(start());
	let unlimited = $state(initialUnlimited || bytes === 0);
	const label = $derived(mb >= 1024 ? `${(mb / 1024).toLocaleString('id-ID', { maximumFractionDigits: 2 })} GB` : `${mb} MB`);
	const fill = $derived(((mb - QUOTA_MIN_MB) / (QUOTA_MAX_MB - QUOTA_MIN_MB)) * 100);
</script>

<div class="space-y-2 text-sm">
	<div class="flex items-baseline justify-between gap-3">
		<label for={id} class="text-zinc-600">Kuota penyimpanan</label>
		<output for={id} class="font-medium tabular-nums {unlimited ? 'text-zinc-400' : 'text-ink'}">{unlimited ? 'Tanpa batas' : label}</output>
	</div>
	<input
		{id}
		name="kuota"
		type="range"
		min={QUOTA_MIN_MB}
		max={QUOTA_MAX_MB}
		step={QUOTA_STEP_MB}
		bind:value={mb}
		disabled={unlimited}
		aria-valuetext={label}
		style="--fill: {fill}%"
		class="quota h-6 w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
	/>
	<div class="flex justify-between text-xs text-zinc-500"><span>128 MB</span><span>10 GB</span></div>
	<label class="flex items-center gap-2 text-zinc-700"><input name="tanpaBatas" type="checkbox" bind:checked={unlimited} class="size-4 accent-accent" />Tanpa batas</label>
</div>

<style>
	.quota {
		appearance: none;
		background: transparent;
	}
	.quota::-webkit-slider-runnable-track {
		height: 6px;
		border-radius: 999px;
		background: linear-gradient(to right, var(--color-accent, #0b57d0) var(--fill), var(--color-zinc-200) var(--fill));
	}
	.quota::-moz-range-track {
		height: 6px;
		border-radius: 999px;
		background: var(--color-zinc-200);
	}
	.quota::-moz-range-progress {
		height: 6px;
		border-radius: 999px;
		background: var(--color-accent, #0b57d0);
	}
	.quota::-webkit-slider-thumb {
		appearance: none;
		margin-top: -7px;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background: var(--color-side);
		border: 2px solid var(--color-accent, #0b57d0);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.2);
	}
	.quota::-moz-range-thumb {
		width: 16px;
		height: 16px;
		border-radius: 50%;
		background: var(--color-side);
		border: 2px solid var(--color-accent, #0b57d0);
	}
	.quota:focus-visible {
		outline: none;
	}
	.quota:focus-visible::-webkit-slider-thumb {
		box-shadow: 0 0 0 4px rgb(11 87 208 / 0.25);
	}
	.quota:focus-visible::-moz-range-thumb {
		box-shadow: 0 0 0 4px rgb(11 87 208 / 0.25);
	}
</style>
