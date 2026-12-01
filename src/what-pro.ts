// "What Pro adds" interactive demos using in-memory sample notes (never reads or writes vault files).
import type { App } from 'obsidian';
import type { SponsorsManager } from './license/index';
import {
	demoText,
	showWhatProAdds,
	type WhatProDemoFeature,
	type WhatProModal,
} from './license/github-obsidian';
import {
	evaluateRelationEngine,
	generateBaseFormulaSnippet,
	type BaseNoteRecord,
	type RelationDefinition,
} from './engine';
import { PRO_FEATURES } from './pro-features';
import { PRO_UI, SPONSORS } from './pro';

export const SAMPLE_NOTES: readonly BaseNoteRecord[] = [
	{
		path: 'Projects/Alpha.md',
		basename: 'Alpha',
		folder: 'Projects',
		tags: ['project'],
		properties: { status: 'active', owner: '[[People/Ada]]' },
		outgoingLinks: ['People/Ada'],
	},
	{
		path: 'Tasks/Build Parser.md',
		basename: 'Build Parser',
		folder: 'Tasks',
		tags: ['task'],
		properties: { project: '[[Projects/Alpha]]', hours: 6, done: true },
		outgoingLinks: ['Projects/Alpha'],
	},
	{
		path: 'Tasks/Write Docs.md',
		basename: 'Write Docs',
		folder: 'Tasks',
		tags: ['task'],
		properties: { project: '[[Projects/Alpha]]', hours: 4, done: false },
		outgoingLinks: ['Projects/Alpha'],
	},
	{
		path: 'Subtasks/Edge Cases.md',
		basename: 'Edge Cases',
		folder: 'Subtasks',
		tags: ['subtask'],
		properties: { project: '[[Tasks/Build Parser]]', hours: 2, done: true },
		outgoingLinks: ['Tasks/Build Parser'],
	},
];

const SAMPLE_DEF: RelationDefinition = {
	id: 'sample-project-hours',
	name: 'Project Rollup',
	sourceFolder: 'Projects',
	linkProperty: 'project',
	direction: 'incoming',
	targetProperty: 'hours',
	aggregation: 'sum',
	maxDepth: 2,
	where: [{ property: 'done', operator: 'eq', value: true }],
	writeBackProperty: 'completed_hours',
};

const DEMOS: Record<string, WhatProDemoFeature['demo']> = {
	'multi-hop-joins': (el) => {
		const report = evaluateRelationEngine({
			notes: SAMPLE_NOTES,
			definition: { ...SAMPLE_DEF, where: [] },
			isPro: true,
		});
		const row = report.rows[0];
		demoText(
			el,
			'2-hop incoming join for Alpha:',
			`${row?.matchedTargetPaths.length ?? 0} linked tasks/subtasks, total hours = ${String(row?.computedValue ?? 0)}`,
		);
	},
	'conditional-rollups': (el) => {
		const report = evaluateRelationEngine({
			notes: SAMPLE_NOTES,
			definition: { ...SAMPLE_DEF, aggregation: 'percent_true', targetProperty: 'done', where: [] },
			isPro: true,
		});
		const row = report.rows[0];
		demoText(
			el,
			'Conditional percent_true rollup:',
			`${String(row?.computedValue ?? 0)}% completed across ${row?.matchedTargetPaths.length ?? 0} linked tasks`,
		);
	},
	'base-yaml-export': (el) => {
		demoText(el, 'Generated .base YAML view:', generateBaseFormulaSnippet(SAMPLE_DEF));
	},
	'saved-relation-schemas': (el) => {
		demoText(
			el,
			'Frontmatter write-back:',
			`Schema "${SAMPLE_DEF.name}" writes computed rollup into "${SAMPLE_DEF.writeBackProperty ?? 'rollup_sum_hours'}".`,
		);
	},
};

export function whatProFeatures(): WhatProDemoFeature[] {
	return PRO_FEATURES.map((f) => ({
		...f,
		demo: DEMOS[f.id] ?? ((el: HTMLElement) => void el.createEl('p', { text: f.line })),
	}));
}

export function openWhatPro(
	app: App,
	pro: SponsorsManager | null,
	pluginId: string,
	pluginName: string,
): WhatProModal {
	return showWhatProAdds(
		app,
		pro,
		{
			pluginId,
			pluginName,
			features: whatProFeatures(),
			priceText: PRO_UI.priceText,
		},
		SPONSORS,
	);
}
