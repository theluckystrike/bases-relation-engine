# Bases Relation Engine

Bases Relation Engine adds relational rollups, foreign-key link joins, and cross-table summary fields to Obsidian Bases `.base` views. Every join runs locally in memory with zero cloud calls, zero external databases, and zero telemetry.

<img src="https://raw.githubusercontent.com/theluckystrike/bases-relation-engine/HEAD/docs/bases-relation-engine.gif" alt="Bases Relation Engine workbench showing incoming foreign-key joins, multi-hop rollups, and .base YAML export" width="720">

## Features

### Outgoing, incoming, and bidirectional foreign-key joins

<img src="https://raw.githubusercontent.com/theluckystrike/bases-relation-engine/HEAD/docs/foreign-key-joins.png" alt="Incoming reverse foreign-key join resolving linked task hours onto project rows" width="720">

Obsidian Bases displays properties from one table at a time. Parent notes stay blind to hours, budgets, or completion flags stored on child notes. Bases Relation Engine closes that gap by resolving wikilinks stored in any frontmatter property or across all outgoing links (`$links`).

Switch direction to incoming (reverse foreign key) to roll up child tasks into parent projects without maintaining backlink arrays by hand. Switch to outgoing to pull client rates or owner metadata into project rows. Choose both when you want to inspect the full link neighborhood around every note in a folder or tag scope.

The Free MIT core includes six deterministic aggregations (`count`, `sum`, `avg`, `min`, `max`, and `join`) with single-hop link resolution. Whenever a foreign-key property points to a note that doesn't exist, the engine flags the missing link right in the table and totals unresolved references in the summary bar. One click copies the entire rollup table as clean Markdown.

### Multi-hop chains and conditional rollups in Pro

<img src="https://raw.githubusercontent.com/theluckystrike/bases-relation-engine/HEAD/docs/multi-hop-rollups.png" alt="2-hop incoming relation chain with conditional where filter and median aggregation" width="720">

Real vaults rarely stop at one level of nesting. Projects link to tasks, and tasks link to subtasks or meeting logs. Pro extends traversal to 2 or 3 hops across nested foreign-key tables while using a visited-path cycle guard so circular links never loop or double-count records.

Pro also adds conditional `where` filters (`eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `contains`, `exists`) so you can roll up only matching targets, such as tasks where `done == true` or invoices where `amount >= 500`. Five extra aggregations (`median`, `percent_true`, `count_unique`, `first`, and `last`) handle progress bars, completion percentages, and outlier-resistant summaries.

### Direct `.base` YAML export and frontmatter write-back

<img src="https://raw.githubusercontent.com/theluckystrike/bases-relation-engine/HEAD/docs/base-yaml-export.png" alt="Generated .base YAML view definition with computed formula column" width="720">

Every relation configuration generates a live `.base` YAML preview with `filters`, `formulas`, `properties`, and a table `views` block. Pro lets you save that `.base` view straight into your vault's Bases folder in one click. You can also save reusable relation schemas and write computed rollup values back into source note frontmatter so native Bases views stay synchronized automatically.

## Install

Install directly from Obsidian Community Plugins once listed. For early access, install through BRAT using `theluckystrike/bases-relation-engine`. You can also download `main.js`, `manifest.json`, and `styles.css` from the latest GitHub release and place them inside `.obsidian/plugins/bases-relation-engine/` in your vault, then enable Bases Relation Engine in Settings under Community Plugins.

## Usage

Open the command palette and run "Open Bases relation and rollup workbench", or click the table icon in the left ribbon. Enter an optional source folder (such as `Projects`), pick the foreign-key property (such as `project` or `$links`), choose the join direction, and select the target property and aggregation.

The workbench computes every row immediately in memory and shows source row count, linked target count, numeric summary totals, and missing link warnings. Use "Copy Markdown table" to paste the result into any note. Pro users can increase hop depth to 2 or 3, add a `where` filter, save the relation schema, export a `.base` YAML file, or write computed rollups directly to note frontmatter.

Four primary commands appear in the command palette.

- Open Bases relation and rollup workbench
- Copy Markdown rollup table for default relation
- Export .base view YAML with rollup columns
- Write rollup values back to frontmatter

## Settings

Open Settings and select Bases Relation Engine to configure defaults for every new workbench session. You can set a default source folder, default foreign-key property, default target property, default join direction (`outgoing`, `incoming`, or `both`), and the vault folder used when exporting `.base` YAML views. The settings tab also displays the optional Pro upgrade card and GitHub Sponsors sign-in status.

## FAQ

### Does this plugin modify my notes automatically?

No. Opening the workbench, running joins, and copying Markdown tables are strictly read-only operations. Your notes change only when you explicitly run "Write rollup values back to frontmatter" or "Export .base view YAML with rollup columns".

### What happens if my vault has circular wikilinks?

The traversal engine tracks visited note paths in a set during breadth-first search. Circular links between two or more notes stop immediately without infinite recursion or duplicate target rows.

### Does it work on mobile?

Yes. The engine is written in pure TypeScript with zero Node.js filesystem dependencies, so it works on both desktop and mobile Obsidian (`isDesktopOnly: false`).

## Support

Report bugs, request aggregations, or read full documentation at https://notemods.com/docs/bases-relation-engine/ or open an issue on GitHub at https://github.com/theluckystrike/bases-relation-engine/issues.

## Payment, account and network

The core features are free. Pro features need a GitHub Sponsors sponsorship of theluckystrike: $5 a month or more, or $15 once. A total payment of $15 meets the payment requirement for Pro without further payment. Sign-in and the checks below still apply. Your notes stay readable and editable with or without Pro.

[One payment turns on Pro in every NoteMods plugin](https://notemods.com/pro/).

GitHub handles the payment. Sponsor at https://notemods.com/pro/go?p=bases-relation-engine&s=readme. You need no account for the free features. Pro needs the GitHub account that sponsors.

Until you select "Sign in with GitHub" in the settings, Bases Relation Engine makes no network requests. Sign in uses the GitHub device flow. Bases Relation Engine sends its public client ID and the scope `read:user` to `https://github.com/login/device/code` and shows you a code. While you enter the code at https://github.com/login/device, it asks `https://github.com/login/oauth/access_token` every few seconds to check the sign-in status. The scope permits profile reads only. GitHub needs this access to show the sponsorship tier. It grants no repository scope and no write access.

After sign in, Bases Relation Engine sends one query to `https://api.github.com/graphql`. It checks if the signed-in account sponsors theluckystrike. It asks for the tier and the total payment to theluckystrike. The plugin reuses a successful check for 7 days. Failed checks can retry after 6 hours. Select Refresh to request an earlier check. It sends no note content, file names or other vault data, and it has no telemetry.

After a successful check, Pro can work offline for up to 14 days. Sign out or a negative sponsorship answer turns Pro off. The plugin stores the GitHub token through the secret storage API of Obsidian. It does not put the token in its saved settings or its local sponsorship data. The local storage of this device keeps your GitHub login, the tier and the time of the last check. Sign out clears the token. You can also revoke the access in your GitHub settings, under Applications.
