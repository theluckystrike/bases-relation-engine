import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PLUGIN_ID, PRO_UI, SPONSORS, isPro, proGoUrl, resetPro } from '../src/pro';
import { PRO_FEATURES } from '../src/pro-features';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/settings';

describe('Settings normalization', () => {
	it('returns defaults for null or undefined saved data', () => {
		expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
		expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
	});

	it('clamps invalid hop depth and falls back unknown direction or aggregation', () => {
		const low = normalizeSettings({
			defaultMaxDepth: -5,
			defaultDirection: 'invalid' as never,
			defaultAggregation: 'invalid' as never,
		});
		expect(low.defaultMaxDepth).toBe(1);
		expect(low.defaultDirection).toBe('incoming');
		expect(low.defaultAggregation).toBe('sum');

		const high = normalizeSettings({ defaultMaxDepth: 99 });
		expect(high.defaultMaxDepth).toBe(3);
	});

	it('normalizes saved relation schemas and drops malformed entries', () => {
		const res = normalizeSettings({
			savedSchemas: [
				{
					id: 's1',
					name: 'Project Hours',
					linkProperty: 'project',
					direction: 'incoming',
					targetProperty: 'hours',
					aggregation: 'sum',
					maxDepth: 2,
				},
				{ id: '', name: 'Broken' } as never,
			],
		});
		expect(res.savedSchemas.length).toBe(1);
		expect(res.savedSchemas[0]?.name).toBe('Project Hours');
	});
});

describe('Pro facade and /pro/go attribution', () => {
	it('defaults to Free when unbound', () => {
		resetPro();
		expect(isPro()).toBe(false);
	});

	it('builds clean /pro/go attribution URLs', () => {
		expect(proGoUrl('settings')).toBe(`https://notemods.com/pro/go?p=${PLUGIN_ID}&s=settings`);
		expect(proGoUrl('command')).toBe(`https://notemods.com/pro/go?p=${PLUGIN_ID}&s=command`);
	});

	it('declares 4 Pro features matching product.yaml', () => {
		expect(PRO_FEATURES.length).toBe(4);
		expect(SPONSORS.oneTimeUsd).toBe(15);
		expect(PRO_UI.proSummary).toContain('multi-hop');
	});

	it('contains zero hardcoded github.com/sponsors URLs in src/', () => {
		for (const file of ['pro.ts', 'settings.ts', 'modal.ts', 'main.ts', 'what-pro.ts']) {
			const content = readFileSync(join(process.cwd(), 'src', file), 'utf8');
			expect(content).not.toContain('github.com/sponsors');
		}
	});
});
