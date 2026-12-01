import { describe, expect, it } from 'vitest';
import {
	computeRollupValue,
	evaluateRelationEngine,
	evaluateRelationFilter,
	extractForeignKeyValues,
	formatRelationTableMarkdown,
	generateBaseFormulaSnippet,
	matchesNoteScope,
	normalizeLinkTarget,
	resolveRelationTargets,
	type BaseNoteRecord,
	type RelationDefinition,
} from '../src/engine';

const SAMPLE_NOTES: BaseNoteRecord[] = [
	{
		path: 'Projects/Alpha.md',
		basename: 'Alpha',
		folder: 'Projects',
		tags: ['project', 'active'],
		properties: { status: 'active', owner: '[[People/Ada]]', budget: 10000 },
		outgoingLinks: ['People/Ada'],
	},
	{
		path: 'Projects/Beta.md',
		basename: 'Beta',
		folder: 'Projects',
		tags: ['project'],
		properties: { status: 'paused', owner: '[[People/Grace]]', budget: 5000 },
		outgoingLinks: ['People/Grace', 'Missing/Ghost'],
	},
	{
		path: 'Tasks/Build Parser.md',
		basename: 'Build Parser',
		folder: 'Tasks',
		tags: ['task'],
		properties: { project: '[[Projects/Alpha|Alpha Project]]', hours: 6, done: true, priority: 1 },
		outgoingLinks: ['Projects/Alpha'],
	},
	{
		path: 'Tasks/Write Docs.md',
		basename: 'Write Docs',
		folder: 'Tasks',
		tags: ['task'],
		properties: { project: '[[Alpha]]', hours: 4, done: false, priority: 2 },
		outgoingLinks: ['Projects/Alpha'],
	},
	{
		path: 'Tasks/Ship Release.md',
		basename: 'Ship Release',
		folder: 'Tasks',
		tags: ['task'],
		properties: { project: '[[Projects/Beta]]', hours: 10, done: true, priority: 1 },
		outgoingLinks: ['Projects/Beta'],
	},
	{
		path: 'Subtasks/Edge Cases.md',
		basename: 'Edge Cases',
		folder: 'Subtasks',
		tags: ['subtask'],
		properties: { project: '[[Tasks/Build Parser]]', hours: 2, done: true, priority: 3 },
		outgoingLinks: ['Tasks/Build Parser'],
	},
	{
		path: 'People/Ada.md',
		basename: 'Ada',
		folder: 'People',
		tags: ['person'],
		properties: { role: 'Engineer', rate: 150 },
		outgoingLinks: ['Projects/Alpha'],
	},
];

describe('Link normalization and foreign-key extraction', () => {
	it('strips wikilink brackets, aliases, heading anchors, and .md suffix', () => {
		expect(normalizeLinkTarget('[[Projects/Alpha#Overview|Alpha]]')).toBe('Projects/Alpha');
		expect(normalizeLinkTarget('![[Tasks/Build Parser.md]]')).toBe('Tasks/Build Parser');
		expect(normalizeLinkTarget('/People/Ada.md')).toBe('People/Ada');
	});

	it('extracts single, array, and inline-wikilink foreign keys', () => {
		const note: BaseNoteRecord = {
			path: 'A.md',
			basename: 'A',
			folder: '',
			tags: [],
			properties: {
				single: '[[Projects/Alpha]]',
				multi: ['[[Tasks/Build Parser]]', '[[Tasks/Write Docs|Docs]]'],
				inline: 'See [[People/Ada]] and [[Projects/Beta]]',
			},
			outgoingLinks: ['People/Ada'],
		};
		expect(extractForeignKeyValues(note, 'single')).toEqual(['Projects/Alpha']);
		expect(extractForeignKeyValues(note, 'multi')).toEqual(['Tasks/Build Parser', 'Tasks/Write Docs']);
		expect(extractForeignKeyValues(note, 'inline')).toEqual(['People/Ada', 'Projects/Beta']);
		expect(extractForeignKeyValues(note, '$links')).toEqual(['People/Ada']);
	});

	it('matches folder prefixes and nested tags case-insensitively', () => {
		const note = SAMPLE_NOTES[0]!;
		expect(matchesNoteScope(note, 'projects', '#PROJECT')).toBe(true);
		expect(matchesNoteScope(note, 'Tasks', undefined)).toBe(false);
		expect(matchesNoteScope(note, undefined, 'archived')).toBe(false);
	});
});

describe('Conditional filter evaluation', () => {
	it('evaluates eq, neq, gt, gte, lt, lte, contains, and exists predicates', () => {
		const task = SAMPLE_NOTES[2]!;
		expect(evaluateRelationFilter(task, { property: 'done', operator: 'eq', value: true })).toBe(true);
		expect(evaluateRelationFilter(task, { property: 'done', operator: 'neq', value: false })).toBe(true);
		expect(evaluateRelationFilter(task, { property: 'hours', operator: 'gt', value: 5 })).toBe(true);
		expect(evaluateRelationFilter(task, { property: 'hours', operator: 'gte', value: 6 })).toBe(true);
		expect(evaluateRelationFilter(task, { property: 'hours', operator: 'lt', value: 6 })).toBe(false);
		expect(evaluateRelationFilter(task, { property: 'hours', operator: 'lte', value: 6 })).toBe(true);
		expect(evaluateRelationFilter(task, { property: 'project', operator: 'contains', value: 'alpha' })).toBe(true);
		expect(evaluateRelationFilter(task, { property: 'priority', operator: 'exists' })).toBe(true);
		expect(evaluateRelationFilter(task, { property: 'missing', operator: 'exists' })).toBe(false);
	});
});

describe('Rollup aggregations', () => {
	it('computes count, sum, avg, min, max, and join accurately', () => {
		expect(computeRollupValue([6, 4, 2], 'count')).toBe(3);
		expect(computeRollupValue([6, 4, 2], 'sum')).toBe(12);
		expect(computeRollupValue([6, 4, 2], 'avg')).toBe(4);
		expect(computeRollupValue([6, 4, 2], 'min')).toBe(2);
		expect(computeRollupValue([6, 4, 2], 'max')).toBe(6);
		expect(computeRollupValue(['Alpha', 'Beta'], 'join', ' | ')).toBe('Alpha | Beta');
	});

	it('computes Pro aggregations median, percent_true, count_unique, first, and last', () => {
		expect(computeRollupValue([10, 2, 6, 4], 'median')).toBe(5);
		expect(computeRollupValue([10, 2, 6], 'median')).toBe(6);
		expect(computeRollupValue([true, false, true, true], 'percent_true')).toBe(75);
		expect(computeRollupValue(['a', 'b', 'a', 'c'], 'count_unique')).toBe(3);
		expect(computeRollupValue(['first', 'mid', 'last'], 'first')).toBe('first');
		expect(computeRollupValue(['first', 'mid', 'last'], 'last')).toBe('last');
	});

	it('handles empty or non-numeric arrays without NaN', () => {
		expect(computeRollupValue([], 'sum')).toBe(0);
		expect(computeRollupValue([], 'avg')).toBeNull();
		expect(computeRollupValue(['n/a'], 'median')).toBeNull();
		expect(computeRollupValue([], 'percent_true')).toBe(0);
	});
});

describe('Relation traversal and cycle protection', () => {
	it('resolves 1-hop incoming reverse foreign-key links cleanly', () => {
		const def: RelationDefinition = {
			id: 'proj-tasks',
			name: 'Project tasks',
			sourceFolder: 'Projects',
			linkProperty: 'project',
			direction: 'incoming',
			targetProperty: 'hours',
			aggregation: 'sum',
			maxDepth: 1,
		};
		const res = resolveRelationTargets(SAMPLE_NOTES[0]!, SAMPLE_NOTES, def, 1);
		expect(res.targets.map((t) => t.basename)).toEqual(['Build Parser', 'Write Docs']);
		expect(res.hopCounts).toEqual({ 1: 2 });
	});

	it('traverses 2-hop incoming chains without infinite loops on cycles', () => {
		const cyclicNotes: BaseNoteRecord[] = [
			...SAMPLE_NOTES,
			{
				path: 'Cycle/LoopA.md',
				basename: 'LoopA',
				folder: 'Cycle',
				tags: [],
				properties: { ref: '[[Cycle/LoopB]]', score: 5 },
				outgoingLinks: ['Cycle/LoopB'],
			},
			{
				path: 'Cycle/LoopB.md',
				basename: 'LoopB',
				folder: 'Cycle',
				tags: [],
				properties: { ref: '[[Cycle/LoopA]]', score: 7 },
				outgoingLinks: ['Cycle/LoopA'],
			},
		];
		const def: RelationDefinition = {
			id: 'cyclic',
			name: 'Cycle test',
			sourceFolder: 'Cycle',
			linkProperty: 'ref',
			direction: 'both',
			targetProperty: 'score',
			aggregation: 'sum',
			maxDepth: 3,
		};
		const res = resolveRelationTargets(cyclicNotes[7]!, cyclicNotes, def, 3);
		expect(res.targets.map((t) => t.basename)).toEqual(['LoopB']);
	});

	it('detects missing outgoing foreign-key links', () => {
		const def: RelationDefinition = {
			id: 'missing',
			name: 'Owner links',
			sourceFolder: 'Projects',
			linkProperty: 'owner',
			direction: 'outgoing',
			targetProperty: 'rate',
			aggregation: 'avg',
			maxDepth: 1,
		};
		const report = evaluateRelationEngine({ notes: SAMPLE_NOTES, definition: def, isPro: false });
		const beta = report.rows.find((r) => r.sourceBasename === 'Beta');
		expect(beta?.missingLinks).toEqual(['People/Grace']);
		expect(report.unresolvedLinkCount).toBe(1);
	});
});

describe('Free vs Pro engine gating and export formatting', () => {
	it('caps Free users to 1 hop and falls back Pro aggregations to count', () => {
		const def: RelationDefinition = {
			id: 'deep-rollup',
			name: 'Deep project hours',
			sourceFolder: 'Projects',
			linkProperty: 'project',
			direction: 'incoming',
			targetProperty: 'hours',
			aggregation: 'median',
			maxDepth: 2,
			where: [{ property: 'done', operator: 'eq', value: true }],
		};
		const freeReport = evaluateRelationEngine({ notes: SAMPLE_NOTES, definition: def, isPro: false });
		const alphaFree = freeReport.rows.find((r) => r.sourceBasename === 'Alpha');
		expect(alphaFree?.matchedTargetPaths.length).toBe(2);
		expect(alphaFree?.computedValue).toBe(2); // fallback to count on Free
		expect(freeReport.isProApplied).toBe(false);

		const proReport = evaluateRelationEngine({ notes: SAMPLE_NOTES, definition: def, isPro: true });
		const alphaPro = proReport.rows.find((r) => r.sourceBasename === 'Alpha');
		// Build Parser (6, done=true) + Edge Cases (2, done=true) via hop 2; Write Docs filtered out
		expect(alphaPro?.matchedTargetPaths).toEqual(['Subtasks/Edge Cases.md', 'Tasks/Build Parser.md']);
		expect(alphaPro?.computedValue).toBe(4); // median of [2, 6]
		expect(proReport.isProApplied).toBe(true);
	});

	it('generates valid .base YAML formula snippets and Markdown summary tables', () => {
		const def: RelationDefinition = {
			id: 'proj-hours',
			name: 'Project Hours',
			sourceFolder: 'Projects',
			linkProperty: 'project',
			direction: 'incoming',
			targetProperty: 'hours',
			aggregation: 'sum',
			maxDepth: 1,
			writeBackProperty: 'total_hours',
		};
		const report = evaluateRelationEngine({ notes: SAMPLE_NOTES, definition: def, isPro: false });
		const yaml = generateBaseFormulaSnippet(def);
		expect(yaml).toContain('file.inFolder("Projects")');
		expect(yaml).toContain('note.total_hours');
		expect(yaml).toContain('type: table');

		const md = formatRelationTableMarkdown(report);
		expect(md).toContain('| [[Alpha]] | 2 | 10 | 0 |');
		expect(md).toContain('| [[Beta]] | 1 | 10 | 0 |');
	});
});
