/**
 * The `/model-thinking` picker.
 *
 * Built like pi's own `preset.ts` example: a `Container` with a `SelectList`,
 * keystrokes go straight to the list. Filtering is done here with pi's
 * `fuzzyFilter` over label and description, because `SelectList.setFilter` only
 * does a prefix match on the raw value. Typing `se` leaves the session rows,
 * typing a model name finds that model. That is the autocompletion.
 *
 * Two levels. The root lists the active model and every configured model. A model
 * row opens its submenu: session pin, fixed levels, last used, clear.
 * Backspace on an empty filter or Escape in a submenu goes back to the root.
 * Escape in the root closes the menu.
 */

import { type Theme } from "@earendil-works/pi-coding-agent";
import { Container, fuzzyFilter, matchesKey, type SelectItem, SelectList, Text } from "@earendil-works/pi-tui";
import { rowsFor, type MenuRow, type MenuState } from "./menu.js";

/** What the picker may change between frames. */
export interface PickerModel {
	state(): MenuState;
	/** Opens the submenu of `key`, or the root when `key` is undefined. */
	setFocus(key: string | undefined): void;
}

export type PickerChoice = { kind: "action"; value: string } | { kind: "cancelled" };

const MODEL = "model";
const SEP = "\u0000";
const MAX_VISIBLE = 14;

export class ModelThinkingPicker {
	onSelect?: (choice: PickerChoice) => void;
	requestRender: () => void = () => {};

	private readonly container = new Container();
	private list!: SelectList;
	private listItems: SelectItem[] = [];
	private filter = "";

	constructor(
		private readonly model: PickerModel,
		private readonly theme: Theme,
	) {
		this.rebuild();
	}

	/** Current filter text, for tests. */
	get currentFilter(): string {
		return this.filter;
	}

	/** The rows the filter leaves, for tests. */
	visibleLabels(): string[] {
		return this.listItems.map((item) => item.label);
	}

	handleInput(data: string): void {
		if (matchesKey(data, "backspace")) {
			if (this.filter.length > 0) {
				this.filter = this.filter.slice(0, -1);
				this.rebuild();
			} else if (this.model.state().focus) {
				this.back();
			}
			return;
		}
		if (isTyping(data)) {
			this.filter += data;
			this.rebuild();
			return;
		}
		this.list.handleInput(data);
	}

	render(width: number): readonly string[] {
		return this.container.render(width);
	}

	invalidate(): void {
		this.container.invalidate();
	}

	private back(): void {
		this.model.setFocus(undefined);
		this.filter = "";
		this.rebuild();
	}

	private cancel(): void {
		if (this.filter) {
			this.filter = "";
			this.rebuild();
			return;
		}
		if (this.model.state().focus) {
			this.back();
			return;
		}
		this.onSelect?.({ kind: "cancelled" });
	}

	private pick(value: string): void {
		if (value.startsWith(`${MODEL}${SEP}`)) {
			this.model.setFocus(value.slice(MODEL.length + SEP.length));
			this.filter = "";
			this.rebuild();
			return;
		}
		this.onSelect?.({ kind: "action", value });
	}

	private makeList(items: SelectItem[]): SelectList {
		// `SelectList` takes its items in the constructor only, so every rebuild makes a new list.
		const list = new SelectList(items, MAX_VISIBLE, listTheme(this.theme));
		list.onSelect = (item) => this.pick(item.value);
		list.onCancel = () => this.cancel();
		return list;
	}

	private rebuild(): void {
		const state = this.model.state();
		const rows = filterRows(rowsFor(state), this.filter);
		this.listItems = rows;
		this.list = this.makeList(rows);
		const theme = this.theme;
		const title = state.focus ? `Model thinking · ${state.focus}` : "Model thinking";
		this.container.clear();
		this.container.addChild(new Text(theme.fg("accent", theme.bold(title)), 1, 0));
		const hint = `filter: ${this.filter || "…"}   type to narrow · esc ${state.focus ? "back" : "close"}`;
		this.container.addChild(new Text(theme.fg("dim", hint), 1, 0));
		this.container.addChild(this.list);
		this.container.invalidate();
		this.requestRender();
	}
}

function listTheme(theme: Theme) {
	return {
		selectedPrefix: (text: string) => theme.fg("accent", text),
		selectedText: (text: string) => theme.fg("accent", text),
		description: (text: string) => theme.fg("muted", text),
		scrollInfo: (text: string) => theme.fg("dim", text),
		noMatch: (text: string) => theme.fg("warning", text),
	};
}

/** Rows whose label fuzzy-matches the filter. An empty filter keeps every row.
 * Only the label is searched: the descriptions share words like "this" and
 * "restore", which would make almost any query match every row. */
export function filterRows(rows: MenuRow[], filter: string): SelectItem[] {
	const items = rows.map(toSelectItem);
	if (!filter) return items;
	return fuzzyFilter(
		items,
		filter,
		(item) => item.label,
		() => 0,
	);
}

function toSelectItem(row: MenuRow): SelectItem {
	const item: SelectItem = { value: row.value, label: row.label };
	if (row.description !== undefined) item.description = row.description;
	return item;
}

/** Printable text: no escape sequences, no control characters. */
export function isTyping(data: string): boolean {
	return data.length > 0 && data[0] !== "\x1b" && data.charCodeAt(0) >= 0x20 && data !== "\x7f";
}
