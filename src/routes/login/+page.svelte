<script lang="ts">
	import Logo from '#lib/components/Logo.svelte';
	import { onMount } from 'svelte';
	let { data, form } = $props();
	let busy = $state(false);
	let show = $state(false);
	// Own state for the email field: a one-way value={form?.email} was re-applied on submit and sent an empty email.
	let email = $state(form?.email ?? '');
	let hour = $state(12);
	onMount(() => {
		const now = new Date();
		hour = now.getHours();
		dark = document.documentElement.classList.contains('dark');
		still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		today = now.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
	});
	const greet = $derived(hour < 5 ? 'Selamat malam' : hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang' : hour < 18 ? 'Selamat sore' : 'Selamat malam');
	const field = 'w-full rounded-xl border border-zinc-300 bg-white py-3 pr-4 pl-11 text-base outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/25';
	let today = $state('');
	let dark = $state(false);
	function toggleTheme() {
		dark = !dark;
		document.documentElement.classList.toggle('dark', dark);
		document.documentElement.classList.toggle('light', !dark);
		document.cookie = `dm_theme=${dark ? 'dark' : 'light'}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
	}
	let still = $state(false);
</script>

<svelte:head><title>Masuk - Lettero</title></svelte:head>

<main class="grid min-h-dvh bg-white lg:grid-cols-[55fr_45fr]">
	<!-- Scene: a post desk at dusk. Envelopes, stamps and a postmark; one paper plane flies the dashed route. -->
	<section class="login-scene relative isolate flex min-h-60 flex-col overflow-hidden bg-[radial-gradient(120%_90%_at_85%_100%,#1f5fd1_0%,#0b2f86_45%,#071c52_100%)] text-white lg:min-h-dvh" aria-label="Ilustrasi">
		<!-- airmail edges -->
		<div aria-hidden="true" class="absolute inset-x-0 top-0 h-2 bg-[repeating-linear-gradient(135deg,#ef4444_0_16px,transparent_16px_24px,#93c5fd_24px_40px,transparent_40px_48px)]"></div>
		<div aria-hidden="true" class="absolute inset-x-0 bottom-0 h-2 bg-[repeating-linear-gradient(135deg,#ef4444_0_16px,transparent_16px_24px,#93c5fd_24px_40px,transparent_40px_48px)]"></div>

		<div aria-hidden="true" class="absolute inset-0 -z-10">
			<!-- soft dot grid like a sorting table -->
			<svg class="absolute inset-0 size-full text-white/[.07]"><defs><pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.4" fill="currentColor" /></pattern></defs><rect width="100%" height="100%" fill="url(#dots)" /></svg>
			<!-- dashed route + plane (SMIL keeps the plane on the drawn route at any size) -->
			<svg viewBox="0 0 600 600" preserveAspectRatio="xMidYMid slice" class="absolute inset-0 size-full">
				<path id="route" d="M-20 470 C 120 330, 260 520, 380 360 S 560 120, 640 80" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="2" stroke-dasharray="4 10" />
				<g>
					<g transform="scale(1.15)">
						<animateTransform attributeName="transform" type="rotate" values="0;-7;0;6;0" dur="3.2s" repeatCount="indefinite" additive="sum" />
						<path d="M26 0 -18 -14 -8 0z" fill="#ffffff" />
						<path d="M26 0 -18 14 -8 0z" fill="#dbe6fb" />
						<path d="M26 0 -8 0 -14 6z" fill="#9db8ea" />
						<path d="M26 0 -8 0" stroke="#7f9fdc" stroke-width="1.2" />
					</g>
					{#if !still}<animateMotion dur="16s" repeatCount="indefinite" rotate="auto" calcMode="spline" keyPoints="0;0.45;1" keyTimes="0;0.55;1" keySplines="0.45 0 0.55 1;0.45 0 0.55 1"><mpath href="#route" /></animateMotion>{:else}<animateMotion dur="1s" fill="freeze" keyPoints="0.62;0.62" keyTimes="0;1" calcMode="linear" rotate="auto"><mpath href="#route" /></animateMotion>{/if}
				</g>
			</svg>

			<!-- second route and scattered mail: busier desk, all decorative -->
			<svg viewBox="0 0 600 600" preserveAspectRatio="xMidYMid slice" class="absolute inset-0 size-full">
				<path id="route2" d="M640 520 C 480 600, 420 420, 300 470 S 120 560, -40 420" fill="none" stroke="rgba(255,210,122,.35)" stroke-width="2" stroke-dasharray="2 9" />
				<g>
					<g transform="scale(.8)">
						<animateTransform attributeName="transform" type="rotate" values="0;6;0;-5;0" dur="2.8s" repeatCount="indefinite" additive="sum" />
						<path d="M26 0 -18 -14 -8 0z" fill="#ffe3a6" />
						<path d="M26 0 -18 14 -8 0z" fill="#ffd27a" />
						<path d="M26 0 -8 0 -14 6z" fill="#e8b85c" />
					</g>
					{#if !still}<animateMotion dur="20s" repeatCount="indefinite" rotate="auto"><mpath href="#route2" /></animateMotion>{:else}<animateMotion dur="1s" fill="freeze" keyPoints="0.4;0.4" keyTimes="0;1" calcMode="linear" rotate="auto"><mpath href="#route2" /></animateMotion>{/if}
				</g>
			</svg>
			{#each [{ x: 74, y: 10, r: -12, s: 54, d: 0 }, { x: 88, y: 40, r: 10, s: 40, d: -2 }, { x: 72, y: 50, r: -4, s: 32, d: -4 }, { x: 8, y: 70, r: 8, s: 44, d: -1 }, { x: 34, y: 86, r: -10, s: 36, d: -3 }] as e, i (i)}
				<svg viewBox="0 0 60 40" class="bob absolute drop-shadow-[0_8px_14px_rgba(0,0,0,.35)] max-lg:hidden" style="left: {e.x}%; top: {e.y}%; width: {e.s}px; --r: {e.r}deg; animation-delay: {e.d}s"><rect width="60" height="40" rx="5" fill={i % 2 ? '#f6f0e4' : '#ffffff'} /><path d="M2 3 30 22 58 3" fill="none" stroke="#c9d4ea" stroke-width="2.5" /><rect x="44" y="26" width="10" height="9" rx="1.5" fill={i % 2 ? '#0b57d0' : '#ef4444'} /></svg>
			{/each}
			<!-- stamps -->
			<div class="absolute top-[24%] left-[82%] hidden rotate-[14deg] rounded-[3px] bg-[#ffd27a] p-1 [outline:3px_dotted_#071c52] [outline-offset:-1px] lg:block"><div class="grid size-14 place-items-center rounded-[2px] bg-[#ef4444] text-xs font-bold text-white">IDR</div></div>
			<div class="absolute top-[58%] left-[6%] hidden -rotate-[8deg] rounded-[3px] bg-white p-1 [outline:3px_dotted_#071c52] [outline-offset:-1px] lg:block"><div class="grid size-12 place-items-center rounded-[2px] bg-[#0b57d0]"><svg viewBox="0 0 48 32" class="w-8" fill="white" aria-hidden="true"><path d="M2 14 46 2 30 30 22 19z" /></svg></div></div>
			<!-- luggage-style tag -->
			<div class="absolute bottom-[10%] left-[8%] hidden -rotate-6 items-center gap-2 rounded-lg bg-white/95 py-2 pr-4 pl-3 text-[#071c52] shadow-xl lg:flex"><span class="size-3 rounded-full border-2 border-[#071c52]/50"></span><span class="text-xs font-bold tracking-[.2em]">PRIORITAS</span></div>

			<!-- envelope stack, bottom right -->
			<div class="absolute right-[6%] bottom-[9%] hidden w-[46%] max-w-[420px] lg:block">
				<div class="absolute inset-x-[6%] -top-[6%] aspect-[3/2] rotate-[-9deg] rounded-xl bg-[#dbe7fb] shadow-2xl"></div>
				<div class="absolute inset-x-[3%] -top-[3%] aspect-[3/2] rotate-[5deg] rounded-xl bg-[#f6f0e4] shadow-2xl"></div>
				<div class="relative aspect-[3/2] overflow-visible rounded-xl bg-white shadow-[0_30px_60px_-20px_rgba(0,0,0,.6)]">
					<!-- letter sliding out -->
					<div class="letter absolute inset-x-[10%] top-[8%] h-[70%] rounded-lg bg-[#fffdf7] p-[6%] shadow-md">
						<div class="h-2 w-1/2 rounded-full bg-[#0b57d0]/70"></div>
						<div class="mt-3 h-1.5 w-11/12 rounded-full bg-zinc-300"></div>
						<div class="mt-2 h-1.5 w-10/12 rounded-full bg-zinc-300"></div>
						<div class="mt-2 h-1.5 w-8/12 rounded-full bg-zinc-300"></div>
					</div>
					<!-- envelope front -->
					<svg viewBox="0 0 300 200" class="absolute inset-0 size-full"><path d="M0 70 150 150 300 70V188a12 12 0 0 1-12 12H12A12 12 0 0 1 0 188z" fill="#ffffff" /><path d="M0 70 150 150 300 70" fill="none" stroke="#d7dfee" stroke-width="2" /><path d="M0 200 120 128M300 200 180 128" stroke="#e3e9f5" stroke-width="2" /></svg>
					<div class="absolute inset-x-0 bottom-0 h-2 rounded-b-xl bg-[repeating-linear-gradient(135deg,#ef4444_0_12px,#fff_12px_18px,#0b57d0_18px_30px,#fff_30px_36px)]"></div>
					<!-- stamp -->
					<div class="absolute top-[56%] right-[7%] grid size-[22%] rotate-6 place-items-center rounded-[4px] bg-[#ffe9a8] p-1 [outline:3px_dotted_#fff] [outline-offset:-1px]"><div class="grid size-full place-items-center rounded-[3px] bg-[#0b57d0] text-white"><svg viewBox="0 0 24 24" class="size-1/2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 8 8 6 8-6" /></svg></div></div>
				</div>
			</div>
		</div>

		<div class="relative z-10 flex flex-1 flex-col p-6 pt-8 lg:p-14">
			<a href="/" class="flex items-center gap-3 text-lg font-medium">
				<Logo tone="dark" class="size-11" />
				Lettero
			</a>
			<div class="mt-8 max-w-lg lg:mt-[12vh]">
				<p class="text-sm font-semibold tracking-[.2em] text-[#ffd27a] uppercase">Pos elektronik pribadi</p>
				<h2 class="mt-3 text-4xl leading-tight font-semibold tracking-tight lg:text-6xl">{greet}.</h2>
				<p class="mt-4 text-lg text-white/85 lg:text-xl">Email @{data.domain} yang cepat, aman, dan milik sendiri.</p>
			</div>
		</div>
	</section>

	<!-- Form: an airmail letter on a soft paper desk -->
	<section class="login-desk relative flex flex-col items-center justify-center overflow-hidden bg-[linear-gradient(160deg,#f3f6fc_0%,#e8eefa_100%)] px-6 py-10 max-lg:pt-16 sm:px-12">
		<button type="button" onclick={toggleTheme} class="absolute top-4 right-4 z-10 grid size-10 place-items-center rounded-full text-zinc-600 hover:bg-zinc-200/70" aria-label={dark ? 'Mode terang' : 'Mode gelap'} title={dark ? 'Mode terang' : 'Mode gelap'}>
			{#if dark}<svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 4V2 M12 22v-2 M4 12H2 M22 12h-2 M5.6 5.6 4.2 4.2 M19.8 19.8l-1.4-1.4 M5.6 18.4l-1.4 1.4 M19.8 4.2l-1.4 1.4 M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" /></svg>{:else}<svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>{/if}
		</button>
		<!-- faint envelope pattern + dashed flight path -->
		<svg class="pointer-events-none absolute inset-0 size-full text-[#0b57d0]/[.06]" aria-hidden="true">
			<defs><pattern id="env" width="96" height="72" patternUnits="userSpaceOnUse" patternTransform="rotate(-8)"><rect x="20" y="20" width="44" height="30" rx="4" fill="none" stroke="currentColor" stroke-width="2" /><path d="m22 23 20 15 20-15" fill="none" stroke="currentColor" stroke-width="2" /></pattern></defs>
			<rect width="100%" height="100%" fill="url(#env)" />
		</svg>
		<svg viewBox="0 0 400 300" preserveAspectRatio="none" class="pointer-events-none absolute top-6 left-0 hidden h-40 w-3/4 text-[#0b57d0]/25 lg:block" aria-hidden="true"><path d="M0 40 C120 0 220 120 400 60" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="6 9" /></svg>

		<div class="relative w-full max-w-md">
			<div class="overflow-hidden rounded-2xl bg-white shadow-[0_10px_40px_-12px_rgba(11,87,208,.35)]">
				<!-- airmail stripe -->
				<div class="h-2 bg-[repeating-linear-gradient(135deg,#d93025_0_14px,#fff_14px_22px,#0b57d0_22px_36px,#fff_36px_44px)]"></div>
				<div class="relative px-7 pt-8 pb-8 sm:px-9">
					<!-- stamp with today's postmark -->
					<div class="absolute top-6 right-6 rotate-6 rounded-md border-2 border-dashed border-[#0b57d0]/40 bg-[#eaf1fb] px-2.5 py-1.5 text-center leading-tight text-[#0b57d0]" aria-hidden="true">
						<svg viewBox="0 0 24 24" class="mx-auto size-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 8 8 6 8-6" /></svg>
						<span class="mt-0.5 block text-[10px] font-semibold tracking-wide uppercase">{today}</span>
					</div>
					<p class="text-xs font-semibold tracking-[.18em] text-[#0b57d0] uppercase">Kepada: Anda</p>
					<h1 class="mt-2 pr-20 text-3xl text-ink">Masuk ke akun Anda</h1>
					<p class="mt-2 mb-7 text-sm text-zinc-600">Gunakan alamat email dan password {data.domain} Anda.</p>

					{#if data.sesi && !form?.error}<p role="status" class="mb-5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">Sesi berakhir, silakan masuk lagi</p>{/if}
					{#if form?.error}<p role="alert" class="mb-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{form.error}</p>{/if}

					<form method="POST" action="/login" class="space-y-4" onsubmit={() => (busy = true)}>
						<label class="block">
							<span class="mb-1 block text-sm text-zinc-700">Email</span>
							<span class="relative block">
								<svg viewBox="0 0 24 24" class="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-zinc-500" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18v12H3z M3 7l9 6 9-6" /></svg>
								<input id="email" name="email" type="email" inputmode="email" autocomplete="username" autocapitalize="none" required bind:value={email} placeholder="nama@{data.domain}" class={field} />
							</span>
						</label>
						<label class="block">
							<span class="mb-1 block text-sm text-zinc-700">Password</span>
							<span class="relative block">
								<svg viewBox="0 0 24 24" class="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-zinc-500" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
								<input id="password" name="password" type={show ? 'text' : 'password'} autocomplete="current-password" required class="{field} pr-12" />
								<button type="button" onclick={() => (show = !show)} class="absolute top-1/2 right-2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100" aria-label={show ? 'Sembunyikan password' : 'Tampilkan password'} aria-pressed={show}>
									<svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />{#if show}<path d="M4 4l16 16" />{/if}</svg>
								</button>
							</span>
						</label>
						<button type="submit" disabled={busy} class="mt-2 w-full rounded-full bg-accent px-6 py-3 text-base font-medium text-white transition hover:bg-[#0a4bb5] disabled:opacity-60">{busy ? 'Memproses...' : 'Masuk'}</button>
					</form>
				</div>
			</div>
			<p class="mt-6 text-center text-xs text-zinc-500">Belum punya akun? Minta admin {data.domain} membuatkannya. &middot; &copy; 2026 {data.domain}</p>
		</div>
	</section>
</main>
