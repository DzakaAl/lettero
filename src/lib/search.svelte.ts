// Shared state for the top search box when it filters accounts on /kelola (client-side only).
export const acct = $state({ q: '' });

// Phone: the floating Tulis button shrinks to an icon while the list scrolls down.
export const ui = $state({ fabCompact: false });
