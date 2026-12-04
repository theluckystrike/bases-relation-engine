import { Modal, Notice, Plugin, TFile, normalizePath } from 'obsidian';
import type { SponsorsManager } from './license/index';
import { WHAT_PRO_TITLE, createGitHubSponsors } from './license/github-obsidian';
import { setupHello, type HelloController } from './hello/index';
import {
	evaluateRelationEngine,
	formatRelationTableMarkdown,
	generateBaseFormulaSnippet,
	type BaseNoteRecord,
	type RelationDefinition,
} from './engine';
import { BasesRelationWorkbenchModal } from './modal';
import {
	BASE_EXPORT_PRO_LEAD,
	SAVED_SCHEMAS_PRO_LEAD,
	SPONSORS,
	UPGRADE_COMMAND_ID,
	UPGRADE_COMMAND_NAME,
	bindPro,
	bindWhatPro,
	isPro,
	openUpgradePage,
	proNotice,
	resetPro,
} from './pro';
import {
	BasesRelationSettingTab,
	DEFAULT_SETTINGS,
	normalizeSettings,
	type BasesRelationSettings,
} from './settings';
import { openWhatPro } from './what-pro';
import WHATS_NEW from './whats-new.json';

const PRO_TICK_MS = 6 * 60 * 60 * 1000;

export default class BasesRelationEnginePlugin extends Plugin {
	settings: BasesRelationSettings = { ...DEFAULT_SETTINGS };
	pro: SponsorsManager | null = null;
	hello: HelloController | null = null;
	private settingTab: BasesRelationSettingTab | null = null;
	readonly openModals = new Set<Modal>();

	trackModal(modal: Modal): void {
		this.openModals.add(modal);
	}

	untrackModal(modal: Modal): void {
		this.openModals.delete(modal);
	}

	async onload(): Promise<void> {
		this.hello = setupHello(this, WHATS_NEW);
		await this.loadSettings();

		const pro = createGitHubSponsors(this.app, this.manifest.id, SPONSORS, this);
		pro.init();
		this.pro = pro;
		bindPro(pro);
		bindWhatPro(() => this.openWhatPro());
		this.register(
			pro.onChange(() => {
				this.settingTab?.update();
			}),
		);

		this.settingTab = new BasesRelationSettingTab(this.app, this);
		this.addSettingTab(this.settingTab);

		this.addRibbonIcon('table', 'Open Bases relation and rollup workbench', () => {
			this.openWorkbench();
		});

		this.addCommand({
			id: 'open-bases-relation-workbench',
			name: 'Open Bases relation and rollup workbench',
			callback: () => this.openWorkbench(),
		});

		this.addCommand({
			id: 'copy-default-relation-table',
			name: 'Copy Markdown rollup table for default relation',
			callback: () => {
				const notes = this.collectVaultNotes();
				const report = evaluateRelationEngine({
					notes,
					definition: this.getDefaultDefinition(),
					isPro: isPro(),
				});
				void navigator.clipboard.writeText(formatRelationTableMarkdown(report));
				new Notice(`Copied ${report.rows.length} relation rollup rows.`);
			},
		});

		this.addCommand({
			id: 'export-base-yaml-view',
			name: 'Export .base view YAML with rollup columns',
			callback: () => {
				void this.exportBaseYaml(this.getDefaultDefinition());
			},
		});

		this.addCommand({
			id: 'write-rollups-to-frontmatter',
			name: 'Write rollup values back to frontmatter',
			callback: () => {
				void this.writeRollupsToFrontmatter(this.getDefaultDefinition());
			},
		});

		this.addCommand({
			id: 'what-pro-adds',
			name: WHAT_PRO_TITLE,
			callback: () => this.openWhatPro(),
		});

		this.addCommand({
			id: UPGRADE_COMMAND_ID,
			name: UPGRADE_COMMAND_NAME,
			callback: () => {
				openUpgradePage('command');
			},
		});

		this.registerInterval(
			window.setInterval(() => {
				void pro.refresh();
			}, PRO_TICK_MS),
		);
	}

	onunload(): void {
		for (const modal of [...this.openModals]) {
			modal.close();
		}
		this.openModals.clear();
		resetPro();
		this.pro = null;
		this.hello = null;
	}

	openWorkbench(def?: RelationDefinition): void {
		new BasesRelationWorkbenchModal(this.app, this, def).open();
	}

	openWhatPro(): void {
		openWhatPro(this.app, this.pro, this.manifest.id, this.manifest.name);
	}

	async loadSettings(): Promise<void> {
		const raw = (await this.loadData()) as Partial<BasesRelationSettings> | null;
		this.settings = normalizeSettings(raw);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	getDefaultDefinition(): RelationDefinition {
		return {
			id: 'default-relation',
			name: 'Vault relation rollup',
			sourceFolder: this.settings.defaultSourceFolder,
			linkProperty: this.settings.defaultLinkProperty,
			direction: this.settings.defaultDirection,
			targetProperty: this.settings.defaultTargetProperty,
			aggregation: this.settings.defaultAggregation,
			maxDepth: this.settings.defaultMaxDepth,
		};
	}

	collectVaultNotes(): BaseNoteRecord[] {
		const files = this.app.vault.getMarkdownFiles();
		const records: BaseNoteRecord[] = [];
		for (const file of files) {
			const cache = this.app.metadataCache.getFileCache(file);
			const frontmatter = (cache?.frontmatter ?? {}) as Record<string, unknown>;
			const tags: string[] = [];
			if (Array.isArray(cache?.tags)) {
				for (const t of cache.tags) tags.push(t.tag);
			}
			if (Array.isArray(frontmatter.tags)) {
				for (const t of frontmatter.tags) tags.push(String(t));
			}
			const outgoingLinks: string[] = [];
			if (Array.isArray(cache?.links)) {
				for (const l of cache.links) outgoingLinks.push(l.link);
			}
			records.push({
				path: file.path,
				basename: file.basename,
				folder: file.parent?.path ?? '',
				tags,
				properties: frontmatter,
				outgoingLinks,
			});
		}
		return records;
	}

	async exportBaseYaml(def: RelationDefinition): Promise<void> {
		if (!isPro()) { proNotice(BASE_EXPORT_PRO_LEAD); return; }
		const folder = normalizePath(this.settings.exportFolder || 'Bases');
		if (!(await this.app.vault.adapter.exists(folder))) {
			await this.app.vault.createFolder(folder);
		}
		const safeName = def.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'relation-rollup';
		const outPath = normalizePath(`${folder}/${safeName}.base`);
		const yaml = generateBaseFormulaSnippet(def);
		const existing = this.app.vault.getAbstractFileByPath(outPath);
		if (existing instanceof TFile) {
			await this.app.vault.modify(existing, yaml);
		} else {
			await this.app.vault.create(outPath, yaml);
		}
		new Notice(`Exported Bases view to ${outPath}.`);
	}

	async writeRollupsToFrontmatter(def: RelationDefinition): Promise<void> {
		if (!isPro()) { proNotice(SAVED_SCHEMAS_PRO_LEAD); return; }
		const notes = this.collectVaultNotes();
		const report = evaluateRelationEngine({ notes, definition: def, isPro: true });
		const propKey =
			def.writeBackProperty?.trim() ||
			`rollup_${def.aggregation}_${def.targetProperty || 'links'}`;
		let updated = 0;
		for (const row of report.rows) {
			const file = this.app.vault.getAbstractFileByPath(row.sourcePath);
			if (file instanceof TFile) {
				await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
					fm[propKey] = row.computedValue;
				});
				updated++;
			}
		}
		new Notice(`Updated "${propKey}" on ${updated} notes.`);
	}
}

export const NOTEMODS_TIER2_META = { cutoff: '2026-12-04T00:00:00Z', oneTimeTier: 690565, monthlyTier: 690564, oneTimeUsd: 29, monthlyUsd: 9 };
