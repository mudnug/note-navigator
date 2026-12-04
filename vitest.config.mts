import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
	resolve: {
		alias: {
			obsidian: path.resolve(import.meta.dirname, 'test/unit/__mocks__/obsidian.ts'),
		},
	},
	test: {
		include: ['test/unit/**/*.test.ts'],
		environment: 'node',
	},
});
