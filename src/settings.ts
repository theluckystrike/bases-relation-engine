import { PluginSettingTab, Setting, type App, type SettingDefinitionItem } from 'obsidian';
import {
	proNoticeKind,
	renderProValueCard,
	sponsorsSettingItemsWithWhatPro,
} from './license/github-obsidian';
import { helloSettingItems } from './hello/settings';
import {
	FREE_MAX_DEPTH,
	PRO_MAX_DEPTH,
	type RelationDefinition,
	type RelationDirection,
	type RollupAggregation,
} from './engine';
import type BasesRelationEnginePlugin from './main';
import { PLUGIN_ID, PRO_UI } from './pro';

export interface BasesRelationSettings {
	defaultSourceFolder: string;
	defaultLinkProperty: string;
	defaultTargetProperty: string;
	defaultDirection: RelationDirection;
	defaultAggregation: RollupAggregation;
	defaultMaxDepth: number;
	exportFolder: string;
	savedSchemas: RelationDefinition[];
}

export const DEFAULT_SETTINGS: BasesRelationSettings = {
	defaultSourceFolder: '',
	defaultLinkProperty: 'project',
	defaultTargetProperty: 'hours',
	defaultDirection: 'incoming',
	defaultAggregation: 'sum',
	defaultMaxDepth: FREE_MAX_DEPTH,
	exportFolder: 'Bases',
	savedSchemas: [],
};

const VALID_DIRECTIONS: readonly RelationDirection[] = ['outgoing', 'incoming', 'both'];
const VALID_AGGREGATIONS: readonly RollupAggregation[] = [
	'count',
	'count_unique',
	'sum',
	'avg',
	'min',
	'max',
	'first',
	'last',
	'join',
	'percent_true',
	'median',
];

function isDirection(v: unknown): v is RelationDirection {
	return typeof v === 'string' && (VALID_DIRECTIONS as readonly string[]).includes(v);
}

function isAggregation(v: unknown): v is RollupAggregation {
	return typeof v === 'string' && (VALID_AGGREGATIONS as readonly string[]).includes(v);
}

function normalizeSchema(raw: unknown): RelationDefinition | null {
	if (!raw || typeof raw !== 'object') return null;
	const s = raw as Partial<RelationDefinition>;
	if (typeof s.id !== 'string' || !s.id.trim()) return null;
	if (typeof s.name !== 'string' || !s.name.trim()) return null;
	const direction: RelationDirection = isDirection(s.direction) ? s.direction : 'outgoing';
	const aggregation: RollupAggregation = isAggregation(s.aggregation) ? s.aggregation : 'count';
	const depth =
		typeof s.maxDepth === 'number' && Number.isFinite(s.maxDepth)
			? Math.max(1, Math.min(PRO_MAX_DEPTH, Math.floor(s.maxDepth)))
			: FREE_MAX_DEPTH;
	return {
		id: s.id.trim(),
		name: s.name.trim(),
		sourceFolder: typeof s.sourceFolder === 'string' ? s.sourceFolder.trim() : '',
		sourceTag: typeof s.sourceTag === 'string' ? s.sourceTag.trim() : '',
		linkProperty:
			typeof s.linkProperty === 'string' && s.linkProperty.trim() ? s.linkProperty.trim() : '$links',
		targetFolder: typeof s.targetFolder === 'string' ? s.targetFolder.trim() : '',
		targetTag: typeof s.targetTag === 'string' ? s.targetTag.trim() : '',
		direction,
		targetProperty: typeof s.targetProperty === 'string' ? s.targetProperty.trim() : '',
		aggregation,
		maxDepth: depth,
		where: Array.isArray(s.where) ? s.where : [],
		writeBackProperty: typeof s.writeBackProperty === 'string' ? s.writeBackProperty.trim() : '',
		delimiter: typeof s.delimiter === 'string' ? s.delimiter : ', ',
	};
}

export function normalizeSettings(
	raw: Partial<BasesRelationSettings> | null | undefined,
): BasesRelationSettings {
	if (!raw || typeof raw !== 'object') {
		return { ...DEFAULT_SETTINGS, savedSchemas: [] };
	}
	const direction: RelationDirection = isDirection(raw.defaultDirection)
		? raw.defaultDirection
		: DEFAULT_SETTINGS.defaultDirection;
	const aggregation: RollupAggregation = isAggregation(raw.defaultAggregation)
		? raw.defaultAggregation
		: DEFAULT_SETTINGS.defaultAggregation;
	const maxDepth =
		typeof raw.defaultMaxDepth === 'number' && Number.isFinite(raw.defaultMaxDepth)
			? Math.max(1, Math.min(PRO_MAX_DEPTH, Math.floor(raw.defaultMaxDepth)))
			: DEFAULT_SETTINGS.defaultMaxDepth;
	const savedSchemas: RelationDefinition[] = [];
	if (Array.isArray(raw.savedSchemas)) {
		for (const item of raw.savedSchemas) {
			const norm = normalizeSchema(item);
			if (norm) savedSchemas.push(norm);
		}
	}
	return {
		defaultSourceFolder:
			typeof raw.defaultSourceFolder === 'string'
				? raw.defaultSourceFolder.trim()
				: DEFAULT_SETTINGS.defaultSourceFolder,
		defaultLinkProperty:
			typeof raw.defaultLinkProperty === 'string' && raw.defaultLinkProperty.trim()
				? raw.defaultLinkProperty.trim()
				: DEFAULT_SETTINGS.defaultLinkProperty,
		defaultTargetProperty:
			typeof raw.defaultTargetProperty === 'string'
				? raw.defaultTargetProperty.trim()
				: DEFAULT_SETTINGS.defaultTargetProperty,
		defaultDirection: direction,
		defaultAggregation: aggregation,
		defaultMaxDepth: maxDepth,
		exportFolder:
			typeof raw.exportFolder === 'string' && raw.exportFolder.trim()
				? raw.exportFolder.trim()
				: DEFAULT_SETTINGS.exportFolder,
		savedSchemas,
	};
}

export class BasesRelationSettingTab extends PluginSettingTab {
	constructor(app: App, private readonly plugin: BasesRelationEnginePlugin) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			...(this.plugin.hello ? helloSettingItems(this.plugin.hello) : []),
			{
				type: 'group',
				heading: 'Default relation workbench',
				items: [
					{
						name: 'Default source folder',
						desc: 'Optional folder prefix for source table notes (leave blank for entire vault).',
						control: {
							type: 'text',
							key: 'defaultSourceFolder',
							placeholder: 'Projects',
						},
					},
					{
						name: 'Default foreign-key property',
						desc: 'Frontmatter property holding wikilinks, or $links for all outgoing note links.',
						control: {
							type: 'text',
							key: 'defaultLinkProperty',
							placeholder: 'project',
						},
					},
					{
						name: 'Default target property',
						desc: 'Property on linked notes to aggregate (leave blank to use note title).',
						control: {
							type: 'text',
							key: 'defaultTargetProperty',
							placeholder: 'hours',
						},
					},
					{
						name: 'Default join direction',
						desc: 'Follow outgoing links from source notes, incoming links into source notes, or both.',
						control: {
							type: 'dropdown',
							key: 'defaultDirection',
							options: {
								outgoing: 'Outgoing',
								incoming: 'Incoming (reverse FK)',
								both: 'Both',
							},
						},
					},
					{
						name: 'Export folder for .base views',
						desc: 'Vault folder where generated .base YAML view files are saved.',
						control: {
							type: 'text',
							key: 'exportFolder',
							placeholder: 'Bases',
						},
					},
				],
			},
			{
				name: 'Pro catalog value',
				visible: () => !this.plugin.pro || proNoticeKind(this.plugin.pro) === 'pitch',
				render: (setting: Setting) => {
					setting.settingEl.empty();
					renderProValueCard(setting.settingEl, {
						pluginId: PLUGIN_ID,
						surface: 'settings',
						detail: PRO_UI.proSummary,
					});
				},
			},
			...(this.plugin.pro
				? sponsorsSettingItemsWithWhatPro(this.plugin.pro, PRO_UI, () => this.plugin.openWhatPro())
				: []),
		];
	}

	getControlValue(key: string): unknown {
		return (this.plugin.settings as unknown as Record<string, unknown>)[key];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (key === 'defaultSourceFolder' && typeof value === 'string') {
			this.plugin.settings.defaultSourceFolder = value.trim();
		} else if (key === 'defaultLinkProperty' && typeof value === 'string') {
			this.plugin.settings.defaultLinkProperty = value.trim() || '$links';
		} else if (key === 'defaultTargetProperty' && typeof value === 'string') {
			this.plugin.settings.defaultTargetProperty = value.trim();
		} else if (key === 'defaultDirection' && isDirection(value)) {
			this.plugin.settings.defaultDirection = value;
		} else if (key === 'exportFolder' && typeof value === 'string') {
			this.plugin.settings.exportFolder = value.trim() || 'Bases';
		}
		this.plugin.settings = normalizeSettings(this.plugin.settings);
		await this.plugin.saveSettings();
	}
}
