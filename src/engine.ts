export type RelationDirection = 'outgoing' | 'incoming' | 'both';

export type RollupAggregation =
	| 'count'
	| 'count_unique'
	| 'sum'
	| 'avg'
	| 'min'
	| 'max'
	| 'first'
	| 'last'
	| 'join'
	| 'percent_true'
	| 'median';

export type FilterOperator = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'exists';

export interface BaseNoteRecord {
	path: string;
	basename: string;
	folder: string;
	tags: string[];
	properties: Record<string, unknown>;
	outgoingLinks: string[];
}

export interface RelationFilter {
	property: string;
	operator: FilterOperator;
	value?: string | number | boolean;
}

export interface RelationDefinition {
	id: string;
	name: string;
	sourceFolder?: string;
	sourceTag?: string;
	linkProperty: string;
	targetFolder?: string;
	targetTag?: string;
	direction: RelationDirection;
	targetProperty: string;
	aggregation: RollupAggregation;
	maxDepth: number;
	where?: RelationFilter[];
	writeBackProperty?: string;
	delimiter?: string;
}

export interface JoinedRow {
	sourcePath: string;
	sourceBasename: string;
	matchedTargetPaths: string[];
	rawValues: unknown[];
	computedValue: number | string | null;
	hopCounts: Record<number, number>;
	missingLinks: string[];
}

export interface AggregateSummary {
	min: number | null;
	max: number | null;
	sum: number | null;
	avg: number | null;
	nonNullCount: number;
}

export interface RelationSummaryReport {
	definitionId: string;
	definitionName: string;
	rows: JoinedRow[];
	totalSourceRows: number;
	totalLinkedTargets: number;
	unresolvedLinkCount: number;
	aggregateSummary: AggregateSummary;
	generatedBaseYaml: string;
	isProApplied: boolean;
}

export interface EvaluateRelationInput {
	notes: readonly BaseNoteRecord[];
	definition: RelationDefinition;
	isPro?: boolean;
}

export const FREE_MAX_DEPTH = 1;
export const PRO_MAX_DEPTH = 3;

export const FREE_AGGREGATIONS: readonly RollupAggregation[] = [
	'count',
	'sum',
	'avg',
	'min',
	'max',
	'join',
];

export const PRO_AGGREGATIONS: readonly RollupAggregation[] = [
	'count_unique',
	'first',
	'last',
	'percent_true',
	'median',
];

export function isProAggregation(agg: RollupAggregation): boolean {
	return PRO_AGGREGATIONS.includes(agg);
}

function round4(n: number): number {
	return Math.round(n * 10000) / 10000;
}

function normalizeTag(tag: string): string {
	return tag.trim().replace(/^#/, '').toLowerCase();
}

function normalizeFolder(folder: string): string {
	return folder.trim().replace(/^\/+|\/+$/g, '');
}

/** Strips wikilink brackets, alias text, heading anchors, and .md extension. */
export function normalizeLinkTarget(raw: string): string {
	let s = raw.trim();
	if (s.startsWith('![[') && s.endsWith(']]')) {
		s = s.slice(3, -2);
	} else if (s.startsWith('[[') && s.endsWith(']]')) {
		s = s.slice(2, -2);
	}
	const pipeIdx = s.indexOf('|');
	if (pipeIdx !== -1) s = s.slice(0, pipeIdx);
	const hashIdx = s.indexOf('#');
	if (hashIdx !== -1) s = s.slice(0, hashIdx);
	s = s.trim().replace(/^\/+/, '');
	if (s.toLowerCase().endsWith('.md')) {
		s = s.slice(0, -3);
	}
	return s;
}

/** Extracts foreign-key link targets from a note property or all outgoing links ($links). */
export function extractForeignKeyValues(note: BaseNoteRecord, linkProperty: string): string[] {
	const key = linkProperty.trim();
	if (!key || key === '$links') {
		return note.outgoingLinks.map(normalizeLinkTarget).filter(Boolean);
	}
	const raw = note.properties[key];
	if (raw === undefined || raw === null) return [];
	if (Array.isArray(raw)) {
		return raw
			.map((item) => (typeof item === 'string' ? normalizeLinkTarget(item) : ''))
			.filter(Boolean);
	}
	if (typeof raw === 'string') {
		const trimmed = raw.trim();
		if (!trimmed) return [];
		if (trimmed.includes('[[')) {
			const matches: string[] = [];
			const re = /\[\[([^\]]+)\]\]/g;
			let m: RegExpExecArray | null = re.exec(trimmed);
			while (m !== null) {
				const target = normalizeLinkTarget(m[1] ?? '');
				if (target) matches.push(target);
				m = re.exec(trimmed);
			}
			if (matches.length > 0) return matches;
		}
		const single = normalizeLinkTarget(trimmed);
		return single ? [single] : [];
	}
	return [];
}

/** Checks if a note matches optional folder prefix and tag scope filters. */
export function matchesNoteScope(note: BaseNoteRecord, folder?: string, tag?: string): boolean {
	if (folder && folder.trim()) {
		const wanted = normalizeFolder(folder).toLowerCase();
		const noteFolder = normalizeFolder(note.folder).toLowerCase();
		if (noteFolder !== wanted && !noteFolder.startsWith(`${wanted}/`)) {
			return false;
		}
	}
	if (tag && tag.trim()) {
		const wantedTag = normalizeTag(tag);
		const noteTags = note.tags.map(normalizeTag);
		if (!noteTags.some((t) => t === wantedTag || t.startsWith(`${wantedTag}/`))) {
			return false;
		}
	}
	return true;
}

function toScalarString(v: unknown): string {
	if (typeof v === 'string') return v;
	if (typeof v === 'number' || typeof v === 'boolean') return String(v);
	if (v === null || v === undefined) return '';
	return JSON.stringify(v);
}

/** Evaluates a single conditional where predicate against a candidate target note. */
export function evaluateRelationFilter(note: BaseNoteRecord, filter: RelationFilter): boolean {
	const actual = note.properties[filter.property];
	if (filter.operator === 'exists') {
		return actual !== undefined && actual !== null && actual !== '';
	}
	if (actual === undefined || actual === null) return false;
	const expected = filter.value;
	switch (filter.operator) {
		case 'eq':
			return toScalarString(actual).toLowerCase() === String(expected ?? '').toLowerCase();
		case 'neq':
			return toScalarString(actual).toLowerCase() !== String(expected ?? '').toLowerCase();
		case 'gt':
			return Number(actual) > Number(expected);
		case 'gte':
			return Number(actual) >= Number(expected);
		case 'lt':
			return Number(actual) < Number(expected);
		case 'lte':
			return Number(actual) <= Number(expected);
		case 'contains': {
			if (Array.isArray(actual)) {
				return actual.some((v) =>
					toScalarString(v).toLowerCase().includes(String(expected ?? '').toLowerCase()),
				);
			}
			return toScalarString(actual).toLowerCase().includes(String(expected ?? '').toLowerCase());
		}
		default:
			return false;
	}
}

interface NoteLookup {
	byPathNoExt: Map<string, BaseNoteRecord>;
	byBasename: Map<string, BaseNoteRecord>;
	incomingByTargetPath: Map<string, BaseNoteRecord[]>;
}

function buildLookup(notes: readonly BaseNoteRecord[], linkProperty: string): NoteLookup {
	const byPathNoExt = new Map<string, BaseNoteRecord>();
	const byBasename = new Map<string, BaseNoteRecord>();
	const incomingByTargetPath = new Map<string, BaseNoteRecord[]>();

	const sorted = [...notes].sort((a, b) => a.path.localeCompare(b.path));
	for (const note of sorted) {
		const pathKey = normalizeLinkTarget(note.path).toLowerCase();
		byPathNoExt.set(pathKey, note);
		const baseKey = note.basename.trim().toLowerCase();
		if (!byBasename.has(baseKey)) {
			byBasename.set(baseKey, note);
		}
	}

	for (const note of sorted) {
		const keys = extractForeignKeyValues(note, linkProperty);
		const seenTargets = new Set<string>();
		for (const k of keys) {
			const lower = k.toLowerCase();
			const target = byPathNoExt.get(lower) ?? byBasename.get(lower);
			if (target && !seenTargets.has(target.path)) {
				seenTargets.add(target.path);
				const list = incomingByTargetPath.get(target.path) ?? [];
				list.push(note);
				incomingByTargetPath.set(target.path, list);
			}
		}
	}

	return { byPathNoExt, byBasename, incomingByTargetPath };
}

/** Resolves linked target notes up to maxDepth hops with cycle protection. */
export function resolveRelationTargets(
	source: BaseNoteRecord,
	allNotes: readonly BaseNoteRecord[],
	def: RelationDefinition,
	maxDepth: number,
): { targets: BaseNoteRecord[]; hopCounts: Record<number, number>; missingLinks: string[] } {
	const lookup = buildLookup(allNotes, def.linkProperty);
	return resolveWithLookup(source, lookup, def, maxDepth);
}

function resolveWithLookup(
	source: BaseNoteRecord,
	lookup: NoteLookup,
	def: RelationDefinition,
	maxDepth: number,
): { targets: BaseNoteRecord[]; hopCounts: Record<number, number>; missingLinks: string[] } {
	const clampedDepth = Math.max(1, Math.min(PRO_MAX_DEPTH, Math.floor(maxDepth)));
	const visited = new Set<string>([source.path]);
	const matched: BaseNoteRecord[] = [];
	const hopCounts: Record<number, number> = {};
	const missingSet = new Set<string>();

	let frontier: BaseNoteRecord[] = [source];

	for (let hop = 1; hop <= clampedDepth; hop++) {
		const nextFrontier: BaseNoteRecord[] = [];
		for (const node of frontier) {
			const neighbors: BaseNoteRecord[] = [];
			if (def.direction === 'outgoing' || def.direction === 'both') {
				const keys = extractForeignKeyValues(node, def.linkProperty);
				for (const key of keys) {
					const lower = key.toLowerCase();
					const found = lookup.byPathNoExt.get(lower) ?? lookup.byBasename.get(lower);
					if (found) {
						neighbors.push(found);
					} else if (hop === 1) {
						missingSet.add(key);
					}
				}
			}
			if (def.direction === 'incoming' || def.direction === 'both') {
				const incoming = lookup.incomingByTargetPath.get(node.path) ?? [];
				for (const inc of incoming) {
					neighbors.push(inc);
				}
			}

			neighbors.sort((a, b) => a.path.localeCompare(b.path));
			for (const neighbor of neighbors) {
				if (visited.has(neighbor.path)) continue;
				visited.add(neighbor.path);
				nextFrontier.push(neighbor);
				if (matchesNoteScope(neighbor, def.targetFolder, def.targetTag)) {
					matched.push(neighbor);
					hopCounts[hop] = (hopCounts[hop] ?? 0) + 1;
				}
			}
		}
		frontier = nextFrontier;
		if (frontier.length === 0) break;
	}

	matched.sort((a, b) => a.path.localeCompare(b.path));
	return {
		targets: matched,
		hopCounts,
		missingLinks: [...missingSet].sort((a, b) => a.localeCompare(b)),
	};
}

function toNumber(v: unknown): number | null {
	if (typeof v === 'number' && Number.isFinite(v)) return v;
	if (typeof v === 'string' && v.trim() !== '') {
		const n = Number(v.trim());
		if (Number.isFinite(n)) return n;
	}
	return null;
}

function toBoolean(v: unknown): boolean | null {
	if (typeof v === 'boolean') return v;
	if (typeof v === 'string') {
		const lower = v.trim().toLowerCase();
		if (lower === 'true' || lower === 'yes' || lower === 'done' || lower === '1') return true;
		if (lower === 'false' || lower === 'no' || lower === '0') return false;
	}
	if (typeof v === 'number') return v !== 0;
	return null;
}

/** Computes a deterministic rollup aggregate over collected target property values. */
export function computeRollupValue(
	values: readonly unknown[],
	aggregation: RollupAggregation,
	delimiter = ', ',
): number | string | null {
	const defined = values.filter((v) => v !== undefined && v !== null && v !== '');
	switch (aggregation) {
		case 'count':
			return values.length;
		case 'count_unique': {
			const set = new Set(defined.map((v) => String(v)));
			return set.size;
		}
		case 'sum': {
			const nums = defined.map(toNumber).filter((n): n is number => n !== null);
			if (nums.length === 0) return 0;
			return round4(nums.reduce((acc, n) => acc + n, 0));
		}
		case 'avg': {
			const nums = defined.map(toNumber).filter((n): n is number => n !== null);
			if (nums.length === 0) return null;
			return round4(nums.reduce((acc, n) => acc + n, 0) / nums.length);
		}
		case 'min': {
			const nums = defined.map(toNumber).filter((n): n is number => n !== null);
			if (nums.length === 0) return null;
			return Math.min(...nums);
		}
		case 'max': {
			const nums = defined.map(toNumber).filter((n): n is number => n !== null);
			if (nums.length === 0) return null;
			return Math.max(...nums);
		}
		case 'median': {
			const nums = defined
				.map(toNumber)
				.filter((n): n is number => n !== null)
				.sort((a, b) => a - b);
			if (nums.length === 0) return null;
			const mid = Math.floor(nums.length / 2);
			if (nums.length % 2 === 1) return round4(nums[mid] ?? 0);
			return round4(((nums[mid - 1] ?? 0) + (nums[mid] ?? 0)) / 2);
		}
		case 'percent_true': {
			const bools = defined.map(toBoolean).filter((b): b is boolean => b !== null);
			if (bools.length === 0) return 0;
			const trues = bools.filter(Boolean).length;
			return round4((trues / bools.length) * 100);
		}
		case 'first': {
			if (defined.length === 0) return null;
			const first = defined[0];
			return typeof first === 'number' ? first : String(first);
		}
		case 'last': {
			if (defined.length === 0) return null;
			const last = defined[defined.length - 1];
			return typeof last === 'number' ? last : String(last);
		}
		case 'join': {
			if (defined.length === 0) return '';
			return defined.map((v) => String(v)).join(delimiter);
		}
		default:
			return null;
	}
}

/** Generates a .base YAML view snippet referencing the rollup property and formula summary. */
export function generateBaseFormulaSnippet(def: RelationDefinition): string {
	const writeProp = (def.writeBackProperty?.trim() || `rollup_${def.aggregation}_${def.targetProperty || 'links'}`)
		.replace(/[^a-zA-Z0-9_]/g, '_');
	const lines: string[] = [
		'filters:',
		'  and:',
	];
	if (def.sourceFolder?.trim()) {
		lines.push(`    - file.inFolder("${normalizeFolder(def.sourceFolder)}")`);
	}
	if (def.sourceTag?.trim()) {
		lines.push(`    - file.hasTag("${normalizeTag(def.sourceTag)}")`);
	}
	if (!def.sourceFolder?.trim() && !def.sourceTag?.trim()) {
		lines.push('    - file.ext == "md"');
	}
	lines.push('formulas:');
	lines.push(`  ${writeProp}_display: 'if(note.${writeProp} != null, note.${writeProp}, "—")'`);
	lines.push('properties:');
	lines.push(`  note.${writeProp}:`);
	lines.push(`    displayName: "${def.name} (${def.aggregation})"`);
	lines.push('views:');
	lines.push('  - type: table');
	lines.push(`    name: "${def.name}"`);
	lines.push('    order:');
	lines.push('      - file.name');
	if (def.linkProperty && def.linkProperty !== '$links') {
		lines.push(`      - note.${def.linkProperty}`);
	}
	lines.push(`      - note.${writeProp}`);
	return lines.join('\n');
}

/** Main relational join and rollup evaluator (pure, deterministic, zero-cloud). */
export function evaluateRelationEngine(input: EvaluateRelationInput): RelationSummaryReport {
	const isProApplied = Boolean(input.isPro);
	const def = input.definition;
	const effectiveDepth = isProApplied
		? Math.max(1, Math.min(PRO_MAX_DEPTH, Math.floor(def.maxDepth || 1)))
		: FREE_MAX_DEPTH;
	const effectiveAggregation: RollupAggregation =
		!isProApplied && isProAggregation(def.aggregation) ? 'count' : def.aggregation;
	const activeFilters = isProApplied && Array.isArray(def.where) ? def.where : [];

	const sortedNotes = [...input.notes].sort((a, b) => a.path.localeCompare(b.path));
	const sourceNotes = sortedNotes.filter((n) =>
		matchesNoteScope(n, def.sourceFolder, def.sourceTag),
	);
	const lookup = buildLookup(sortedNotes, def.linkProperty);

	const rows: JoinedRow[] = [];
	let totalLinkedTargets = 0;
	let unresolvedLinkCount = 0;
	const numericComputed: number[] = [];

	for (const source of sourceNotes) {
		const resolved = resolveWithLookup(source, lookup, def, effectiveDepth);
		const filteredTargets =
			activeFilters.length > 0
				? resolved.targets.filter((t) =>
						activeFilters.every((flt) => evaluateRelationFilter(t, flt)),
					)
				: resolved.targets;

		const propName = def.targetProperty.trim();
		const rawValues = filteredTargets.map((t) =>
			!propName || propName === 'file.name' ? t.basename : t.properties[propName],
		);
		const computedValue = computeRollupValue(
			rawValues,
			effectiveAggregation,
			def.delimiter ?? ', ',
		);

		if (typeof computedValue === 'number' && Number.isFinite(computedValue)) {
			numericComputed.push(computedValue);
		}
		totalLinkedTargets += filteredTargets.length;
		unresolvedLinkCount += resolved.missingLinks.length;

		rows.push({
			sourcePath: source.path,
			sourceBasename: source.basename,
			matchedTargetPaths: filteredTargets.map((t) => t.path),
			rawValues,
			computedValue,
			hopCounts: resolved.hopCounts,
			missingLinks: resolved.missingLinks,
		});
	}

	const aggregateSummary: AggregateSummary =
		numericComputed.length > 0
			? {
					min: Math.min(...numericComputed),
					max: Math.max(...numericComputed),
					sum: round4(numericComputed.reduce((a, b) => a + b, 0)),
					avg: round4(numericComputed.reduce((a, b) => a + b, 0) / numericComputed.length),
					nonNullCount: rows.filter((r) => r.computedValue !== null && r.computedValue !== '').length,
				}
			: {
					min: null,
					max: null,
					sum: null,
					avg: null,
					nonNullCount: rows.filter((r) => r.computedValue !== null && r.computedValue !== '').length,
				};

	return {
		definitionId: def.id,
		definitionName: def.name,
		rows,
		totalSourceRows: rows.length,
		totalLinkedTargets,
		unresolvedLinkCount,
		aggregateSummary,
		generatedBaseYaml: generateBaseFormulaSnippet({
			...def,
			aggregation: effectiveAggregation,
		}),
		isProApplied,
	};
}

/** Renders a clean Markdown table from a relation summary report. */
export function formatRelationTableMarkdown(report: RelationSummaryReport): string {
	const header = `| Source note | Linked targets | Computed rollup | Missing links |`;
	const sep = `| --- | ---: | ---: | ---: |`;
	const body = report.rows.map((r) => {
		const val = r.computedValue === null ? '' : String(r.computedValue);
		return `| [[${r.sourceBasename}]] | ${r.matchedTargetPaths.length} | ${val} | ${r.missingLinks.length} |`;
	});
	return [header, sep, ...body].join('\n');
}
