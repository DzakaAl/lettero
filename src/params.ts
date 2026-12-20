const FOLDERS = ['inbox', 'berbintang', 'terkirim', 'draf', 'spam', 'sampah'];

export const params = {
	folder: {
		'~standard': {
			version: 1,
			vendor: 'lettero',
			validate: (v: unknown) =>
				typeof v === 'string' && FOLDERS.includes(v) ? { value: v } : { issues: [{ message: 'folder tidak dikenal' }] }
		}
	}
};
