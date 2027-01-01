/**
 * Menu model for `/model-thinking`.
 *
 * Pure data and pure functions, so the structure of the menu is tested without a
 * terminal. `menu.ts` turns a `MenuState` into pi TUI items; this file decides
 * what the items are, in which order, and what a picked value means.
 *
 * The stock picker filters as you type (`SelectList`), so the menu doubles as
 * autocompletion: typing `se` narrows the list to the session rows.
 */

import type { Policy, StoreData, ThinkingLevel } from "./policy.js";

export type MenuAction =
	| { kind: "show" }
	| { kind: "list" }
	| { kind: "set-last"; key: string }
	| { kind: "set-fixed"; key: string; level: ThinkingLevel }
	| { kind: "set-session"; key: string; level: ThinkingLevel }
	| { kind: "clear-session"; key: string }
	| { kind: "clear"; key: string };

export type MenuRow = {
	/** Stable value; `parseMenuValue` maps it back to an action. */
	value: string;
	label: string;
	description?: string;
};

export type MenuState = {
	/** Active model key, when a model is selected. */
	current: string | undefined;
	currentLevel: string | undefined;
	sessionPin: ThinkingLevel | undefined;
	data: StoreData;
	/** Level count per key, read from the model registry. A model without reasoning gets `["off"]`. */
	levels: ReadonlyMap<string, readonly ThinkingLevel[]>;
	/** Key whose submenu is open, when a model row was picked. */
	focus: string | undefined;
};

const SEP = "\u0000";

export function encodeMenuValue(...parts: string[]): string {
	return parts.join(SEP);
}

/** Every level name, for a model whose registry entry is unknown. */
export const ALL_LEVELS: readonly ThinkingLevel[] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

export function levelsFor(state: MenuState, key: string): readonly ThinkingLevel[] {
	return state.levels.get(key) ?? ALL_LEVELS;
}

export function describePolicy(data: StoreData, key: string): string {
	const policy: Policy | undefined = data.policies[key];
	if (!policy) return "stock default";
	if (policy.mode === "fixed") return `fixed ${policy.level}`;
	const remembered = data.last[key];
	return remembered ? `last (${remembered})` : "last (nothing yet)";
}

/** Models that have a policy, the active model first. */
export function knownModels(state: MenuState): string[] {
	const keys = Object.keys(state.data.policies);
	return keys.sort((a, b) => (a === state.current ? -1 : b === state.current ? 1 : a.localeCompare(b)));
}

function policyRow(state: MenuState, key: string): MenuRow {
	const prefix = key === state.current ? "● " : "  ";
	const pin = key === state.current && state.sessionPin ? ` · session pin ${state.sessionPin}` : "";
	return {
		value: encodeMenuValue("model", key),
		label: `${prefix}${key}${pin}`,
		description: describePolicy(state.data, key),
	};
}

/** Rows of the first menu. The active model sits on top, then every other configured model. */
export function rootRows(state: MenuState): MenuRow[] {
	const rows: MenuRow[] = [];
	if (state.current) rows.push(policyRow(state, state.current));
	for (const key of knownModels(state)) {
		if (key !== state.current) rows.push(policyRow(state, key));
	}
	rows.push({ value: encodeMenuValue("list"), label: "List all policies", description: "show every policy as text" });
	return rows;
}

/** Rows of a model submenu: session pin, then the policy entries, then back. */
export function modelRows(state: MenuState, key: string): MenuRow[] {
	// A pin can only exist on the active model in this session, but the row logic stays general.
	const pin = state.sessionPin && key === state.current ? state.sessionPin : undefined;
	const rows: MenuRow[] = [];
	for (const level of levelsFor(state, key)) {
		const active = pin === level;
		rows.push({
			value: encodeMenuValue("session", key, level),
			label: `${active ? "✓ " : "  "}Session: ${level}`,
			description: "this session only, the stored policy is untouched",
		});
	}
	rows.push({
		value: encodeMenuValue("clear-session", key),
		label: "  Session: remove pin",
		description: pin ? `the policy (${describePolicy(state.data, key)}) applies again` : "no pin on this model",
	});
	rows.push({ value: encodeMenuValue("sep", "policy"), label: "", description: "policy" });	for (const level of levelsFor(state, key)) {
		const isFixed = state.data.policies[key]?.mode === "fixed" && state.data.policies[key].level === level;
		rows.push({
			value: encodeMenuValue("fixed", key, level),
			label: `${isFixed ? "✓ " : "  "}Fixed: ${level}`,
			description: "always start and switch to this level",
		});
	}
	const isLast = state.data.policies[key]?.mode === "last";
	rows.push({
		value: encodeMenuValue("last", key),
		label: `${isLast ? "✓ " : "  "}Last used`,
		description: "restore the last level you set on this model",
	});
	const hasPolicy = !!state.data.policies[key];
	rows.push({
		value: encodeMenuValue("clear", key),
		label: "  Clear policy",
		description: hasPolicy ? "stock pi decides again" : "no policy on this model",
	});
	return rows;
}

/** Rows of the top-level "Session" block, for the active model. */
export function sessionRows(state: MenuState): MenuRow[] {
	if (!state.current) return [];
	return modelRows(state, state.current).filter((row) => row.value.startsWith(`session${SEP}`) || row.value.startsWith(`clear-session${SEP}`));
}

export function rowsFor(state: MenuState): MenuRow[] {
	return state.focus ? modelRows(state, state.focus) : rootRows(state);
}

/** Maps a row value back to an action. Unknown, separator and heading rows yield undefined. */
export function parseMenuValue(value: string): MenuAction | undefined {
	const parts = value.split(SEP);
	const kind = parts[0];
	if (kind === "list") return { kind: "list" };
	if (kind === "model" || kind === "sep") return undefined;
	const key = parts[1];
	const level = parts[2];
	if (!key) return undefined;
	switch (kind) {
		case "session":
			return isLevel(level) ? { kind: "set-session", key, level } : undefined;
		case "clear-session":
			return { kind: "clear-session", key };
		case "fixed":
			return isLevel(level) ? { kind: "set-fixed", key, level } : undefined;
		case "last":
			return { kind: "set-last", key };
		case "clear":
			return { kind: "clear", key };
		default:
			return undefined;
	}
}

function isLevel(value: string | undefined): value is ThinkingLevel {
	return !!value && (ALL_LEVELS as readonly string[]).includes(value);
}
