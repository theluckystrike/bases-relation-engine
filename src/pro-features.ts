import type { WhatProFeature } from './license/github-obsidian';

export const PRO_FEATURES: WhatProFeature[] = [
	{
		id: 'multi-hop-joins',
		line: 'Multi-hop foreign-key relation chains traverse 2 to 3 hops across nested tables with cycle protection.',
		gate: { file: 'src/modal.ts', text: 'if (depth > FREE_MAX_DEPTH && !isPro()) { proNotice(MULTI_HOP_PRO_LEAD);' },
	},
	{
		id: 'conditional-rollups',
		line: 'Conditional where filters and advanced aggregations (median, percent true, unique count, first, last) on joined targets.',
		gate: { file: 'src/modal.ts', text: 'if ((isProAggregation(agg) || hasFilter) && !isPro()) { proNotice(CONDITIONAL_ROLLUP_PRO_LEAD);' },
	},
	{
		id: 'base-yaml-export',
		line: 'Export .base YAML view definitions with computed formula columns directly to your vault.',
		gate: { file: 'src/main.ts', text: 'if (!isPro()) { proNotice(BASE_EXPORT_PRO_LEAD); return; }' },
	},
	{
		id: 'saved-relation-schemas',
		line: 'Saved relation schemas with one-click frontmatter write-back to keep rollup properties synchronized across notes.',
		gate: { file: 'src/main.ts', text: 'if (!isPro()) { proNotice(SAVED_SCHEMAS_PRO_LEAD); return; }' },
	},
];
