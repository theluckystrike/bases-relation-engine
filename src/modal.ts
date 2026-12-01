import { App, Modal, Notice } from 'obsidian';
import {
	FREE_MAX_DEPTH,
	PRO_MAX_DEPTH,
	evaluateRelationEngine,
	formatRelationTableMarkdown,
	isProAggregation,
	type BaseNoteRecord,
	type FilterOperator,
	type RelationDefinition,
	type RelationDirection,
	type RelationSummaryReport,
	type RollupAggregation,
} from './engine';
import type BasesRelationEnginePlugin from './main';
import {
	CONDITIONAL_ROLLUP_PRO_LEAD,
	MULTI_HOP_PRO_LEAD,
	SAVED_SCHEMAS_PRO_LEAD,
	isPro,
	proNotice,
} from './pro';

export class BasesRelationWorkbenchModal extends Modal {
	private plugin: BasesRelationEnginePlugin;
	private notes: BaseNoteRecord[] = [];
	private definition: RelationDefinition;
	private filterProperty = '';
	private filterOperator: FilterOperator = 'eq';
	private filterValue = '';
	private lastReport: RelationSummaryReport | null = null;
	private resultsEl: HTMLElement | null = null;

	constructor(app: App, plugin: BasesRelationEnginePlugin, initial?: RelationDefinition) {
		super(app);
		this.plugin = plugin;
		this.definition = initial
			? { ...initial }
			: {
					id: `rel-${Date.now()}`,
					name: 'Vault relation rollup',
					sourceFolder: plugin.settings.defaultSourceFolder,
					linkProperty: plugin.settings.defaultLinkProperty,
					direction: plugin.settings.defaultDirection,
					targetProperty: plugin.settings.defaultTargetProperty,
					aggregation: plugin.settings.defaultAggregation,
					maxDepth: plugin.settings.defaultMaxDepth,
					writeBackProperty: '',
				};
	}

	onOpen(): void {
		this.plugin.trackModal(this);
		const { contentEl } = this;
		contentEl.empty();
		this.modalEl.addClass('bre-modal');

		contentEl.createEl('h2', { text: 'Bases relation and rollup workbench' });
		this.notes = this.plugin.collectVaultNotes();

		const controls = contentEl.createDiv({ cls: 'bre-controls' });

		const addInput = (label: string, value: string, placeholder: string, onChange: (v: string) => void) => {
			const wrap = controls.createDiv({ cls: 'bre-field' });
			wrap.createEl('label', { text: label });
			const input = wrap.createEl('input', { type: 'text', value, attr: { placeholder } });
			input.addEventListener('input', () => {
				onChange(input.value);
				this.renderResults();
			});
			return input;
		};

		addInput('Source folder', this.definition.sourceFolder ?? '', 'Projects', (v) => {
			this.definition.sourceFolder = v.trim();
		});
		addInput('Foreign-key property', this.definition.linkProperty, 'project or $links', (v) => {
			this.definition.linkProperty = v.trim() || '$links';
		});
		addInput('Target property', this.definition.targetProperty, 'hours', (v) => {
			this.definition.targetProperty = v.trim();
		});

		const dirWrap = controls.createDiv({ cls: 'bre-field' });
		dirWrap.createEl('label', { text: 'Direction' });
		const dirSelect = dirWrap.createEl('select');
		for (const [val, text] of [
			['incoming', 'Incoming (reverse FK)'],
			['outgoing', 'Outgoing'],
			['both', 'Both'],
		] as const) {
			const opt = dirSelect.createEl('option', { value: val, text });
			if (val === this.definition.direction) opt.selected = true;
		}
		dirSelect.addEventListener('change', () => {
			this.definition.direction = dirSelect.value as RelationDirection;
			this.renderResults();
		});

		const aggWrap = controls.createDiv({ cls: 'bre-field' });
		aggWrap.createEl('label', { text: 'Aggregation' });
		const aggSelect = aggWrap.createEl('select');
		const aggOptions: Array<[RollupAggregation, string]> = [
			['count', 'Count'],
			['sum', 'Sum'],
			['avg', 'Average'],
			['min', 'Min'],
			['max', 'Max'],
			['join', 'Join text'],
			['median', 'Median (Pro)'],
			['percent_true', 'Percent true (Pro)'],
			['count_unique', 'Unique count (Pro)'],
			['first', 'First (Pro)'],
			['last', 'Last (Pro)'],
		];
		for (const [val, text] of aggOptions) {
			const opt = aggSelect.createEl('option', { value: val, text });
			if (val === this.definition.aggregation) opt.selected = true;
		}
		aggSelect.addEventListener('change', () => {
			const agg = aggSelect.value as RollupAggregation;
			const hasFilter = Boolean(this.filterProperty.trim());
			if ((isProAggregation(agg) || hasFilter) && !isPro()) { proNotice(CONDITIONAL_ROLLUP_PRO_LEAD);
				aggSelect.value = 'count';
				this.definition.aggregation = 'count';
			} else {
				this.definition.aggregation = agg;
			}
			this.renderResults();
		});

		const depthWrap = controls.createDiv({ cls: 'bre-field' });
		depthWrap.createEl('label', { text: 'Hop depth (1 Free, 2 to 3 Pro)' });
		const depthSelect = depthWrap.createEl('select');
		for (let d = 1; d <= PRO_MAX_DEPTH; d++) {
			const opt = depthSelect.createEl('option', {
				value: String(d),
				text: d === 1 ? '1 hop (direct)' : `${d} hops (Pro)`,
			});
			if (d === this.definition.maxDepth) opt.selected = true;
		}
		depthSelect.addEventListener('change', () => {
			const depth = Number(depthSelect.value);
			if (depth > FREE_MAX_DEPTH && !isPro()) { proNotice(MULTI_HOP_PRO_LEAD);
				depthSelect.value = String(FREE_MAX_DEPTH);
				this.definition.maxDepth = FREE_MAX_DEPTH;
			} else {
				this.definition.maxDepth = depth;
			}
			this.renderResults();
		});

		addInput('Where filter property (Pro)', this.filterProperty, 'status', (v) => {
			this.filterProperty = v.trim();
			const agg = this.definition.aggregation;
			const hasFilter = Boolean(this.filterProperty);
			if ((isProAggregation(agg) || hasFilter) && !isPro()) { proNotice(CONDITIONAL_ROLLUP_PRO_LEAD);
				this.filterProperty = '';
			}
		});
		addInput('Where filter value (Pro)', this.filterValue, 'done', (v) => {
			this.filterValue = v.trim();
		});

		const actions = contentEl.createDiv({ cls: 'bre-actions' });

		const copyBtn = actions.createEl('button', { text: 'Copy Markdown table', cls: 'mod-cta' });
		copyBtn.addEventListener('click', () => {
			if (!this.lastReport) return;
			const md = formatRelationTableMarkdown(this.lastReport);
			void navigator.clipboard.writeText(md);
			new Notice(`Copied ${this.lastReport.rows.length} relation rows as Markdown.`);
		});

		const exportBtn = actions.createEl('button', { text: 'Export .base YAML (Pro)' });
		exportBtn.addEventListener('click', () => {
			void this.plugin.exportBaseYaml(this.buildActiveDefinition());
		});

		const writeBackBtn = actions.createEl('button', { text: 'Write rollups to frontmatter (Pro)' });
		writeBackBtn.addEventListener('click', () => {
			void this.plugin.writeRollupsToFrontmatter(this.buildActiveDefinition());
		});

		const saveBtn = actions.createEl('button', { text: 'Save relation schema (Pro)' });
		saveBtn.addEventListener('click', () => {
			if (!isPro()) {
				proNotice(SAVED_SCHEMAS_PRO_LEAD);
				return;
			}
			const active = this.buildActiveDefinition();
			const existingIdx = this.plugin.settings.savedSchemas.findIndex((s) => s.id === active.id);
			if (existingIdx >= 0) {
				this.plugin.settings.savedSchemas[existingIdx] = active;
			} else {
				this.plugin.settings.savedSchemas.push(active);
			}
			void this.plugin.saveSettings();
			new Notice(`Saved relation schema "${active.name}".`);
		});

		this.resultsEl = contentEl.createDiv();
		this.renderResults();
	}

	private buildActiveDefinition(): RelationDefinition {
		const where = this.filterProperty.trim()
			? [{ property: this.filterProperty.trim(), operator: this.filterOperator, value: this.filterValue }]
			: [];
		return {
			...this.definition,
			where,
		};
	}

	private renderResults(): void {
		if (!this.resultsEl) return;
		this.resultsEl.empty();

		const def = this.buildActiveDefinition();
		const report = evaluateRelationEngine({
			notes: this.notes,
			definition: def,
			isPro: isPro(),
		});
		this.lastReport = report;

		const summary = this.resultsEl.createDiv({ cls: 'bre-summary-bar' });
		summary.createSpan({ cls: 'bre-stat', text: `Source rows: ${report.totalSourceRows}` });
		summary.createSpan({ cls: 'bre-stat', text: `Linked targets: ${report.totalLinkedTargets}` });
		if (report.aggregateSummary.sum !== null) {
			summary.createSpan({
				cls: 'bre-stat',
				text: `Total sum: ${report.aggregateSummary.sum} (avg ${report.aggregateSummary.avg ?? 0})`,
			});
		}
		if (report.unresolvedLinkCount > 0) {
			summary.createSpan({
				cls: 'bre-stat-warn',
				text: `Missing links: ${report.unresolvedLinkCount}`,
			});
		}

		const tableWrap = this.resultsEl.createDiv({ cls: 'bre-table-wrap' });
		if (report.rows.length === 0) {
			tableWrap.createDiv({ cls: 'bre-empty', text: 'No source notes match the current folder or tag scope.' });
		} else {
			const table = tableWrap.createEl('table', { cls: 'bre-table' });
			const thead = table.createEl('thead');
			const headRow = thead.createEl('tr');
			for (const col of ['Source note', 'Targets', 'Rollup value', 'Missing links']) {
				headRow.createEl('th', { text: col });
			}
			const tbody = table.createEl('tbody');
			for (const row of report.rows.slice(0, 100)) {
				const tr = tbody.createEl('tr');
				tr.createEl('td', { text: row.sourceBasename });
				tr.createEl('td', { text: String(row.matchedTargetPaths.length) });
				tr.createEl('td', { text: row.computedValue === null ? '' : String(row.computedValue) });
				tr.createEl('td', { text: row.missingLinks.join(', ') });
			}
		}

		const pre = this.resultsEl.createEl('pre', { cls: 'bre-yaml-preview' });
		pre.setText(report.generatedBaseYaml);
	}

	onClose(): void {
		this.plugin.untrackModal(this);
		this.contentEl.empty();
	}
}
