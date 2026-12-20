declare global {
	namespace App {
		interface Locals {
			user: { email: string; isAdmin: boolean; mustChange: boolean; previous: number; expiresAt: number } | null;
			creds: () => { email: string; password: string };
			sid: string | null;
		}
	}
}
export {};
