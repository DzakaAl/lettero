<script lang="ts">
	import Message from '../../../[folder=folder]/[uid]/+page.svelte';
	let { data } = $props();
</script>

<Message {data} />
