import { describe, expect, it } from "vitest";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { encodeMenuValue, rowsFor, type MenuState } from "../src/menu.js";
import { emptyStore } from "../src/policy.js";
import { filterRows, isTyping, ModelThinkingPicker, type PickerChoice } from "../src/picker.js";

/** A theme that returns its text unchanged; the picker only passes text through it. */
const theme = {
	fg: (_color: string, text: string) => text,
	bold: (text: string) => text,
} as unknown as Theme;

function rig() {
	const data = emptyStore();
	data.policies["p/B"] = { mode: "fixed", level: "low" };
	let focus: string | undefined;
	const state = (): MenuState => ({
		current: "p/A",
		currentLevel: "medium",
		sessionPin: undefined,
		data,
		levels: new Map(),
		focus,
	});
	let renders = 0;
	const picker = new ModelThinkingPicker({ state, setFocus: (key) => void (focus = key) }, theme);
	picker.requestRender = () => {
		renders += 1;
	};
	const choices: PickerChoice[] = [];
	picker.onSelect = (choice) => choices.push(choice);
	return { picker, choices, state, renders: () => renders, labels: () => picker.visibleLabels() };
}

const BACKSPACE = "\x7f";
const ENTER = "\r";
const ESCAPE = "\x1b";

function type(picker: ModelThinkingPicker, text: string): void {
	for (const char of text) picker.handleInput(char);
}

describe("ModelThinkingPicker", () => {
	it("opens on the root with the active model on top", () => {
		const { labels } = rig();
		expect(labels()).toEqual(["● p/A", "  p/B", "List all policies"]);
	});

	it("narrows the root while you type, keeping the best match on top", () => {
		const r = rig();
		// One letter matches every label that has it anywhere, so `p` keeps all three rows.
		type(r.picker, "p");
		expect(r.labels()).toHaveLength(3);
		type(r.picker, "b");
		expect(r.labels()).toEqual(["  p/B"]);
		const s = rig();
		type(s.picker, "list");
		expect(s.labels()).toEqual(["List all policies"]);
	});

	it("opens the submenu of a model row, including a filtered one", () => {
		const r = rig();
		type(r.picker, "b");
		expect(r.labels()).toEqual(["  p/B"]);
		r.picker.handleInput(ENTER);
		expect(r.state().focus).toBe("p/B");
		expect(r.picker.currentFilter).toBe("");
		expect(r.choices).toEqual([]);
	});

	it("narrows a submenu and ranks the exact match first", () => {
		const r = rig();
		r.picker.handleInput(ENTER);
		type(r.picker, "session");
		expect(r.labels().length).toBeGreaterThan(1);
		expect(r.labels().every((label) => label.includes("Session"))).toBe(true);
		type(r.picker, " hi");
		// `xhigh` also contains "hi"; pi's fuzzyFilter ranks the tighter match first.
		expect(r.labels()[0]).toBe("  Session: high");
		r.picker.handleInput(ENTER);
		expect(r.choices).toEqual([{ kind: "action", value: encodeMenuValue("session", "p/A", "high") }]);
	});
	it("returns the picked row as an action value", () => {
		const r = rig();
		r.picker.handleInput(ENTER);
		type(r.picker, "session off");
		expect(r.labels()).toEqual(["  Session: off"]);
		r.picker.handleInput(ENTER);
		expect(r.choices).toEqual([{ kind: "action", value: encodeMenuValue("session", "p/A", "off") }]);
	});

	it("goes back to the root on backspace with an empty filter", () => {
		const r = rig();
		r.picker.handleInput(ENTER);
		expect(r.state().focus).toBe("p/A");
		r.picker.handleInput(BACKSPACE);
		expect(r.state().focus).toBeUndefined();
		expect(r.choices).toEqual([]);
	});

	it("clears the filter first on escape, then leaves the submenu, then closes", () => {
		const r = rig();
		r.picker.handleInput(ENTER);
		type(r.picker, "h");
		r.picker.handleInput(ESCAPE);
		expect(r.state().focus).toBe("p/A");
		expect(r.picker.currentFilter).toBe("");
		r.picker.handleInput(ESCAPE);
		expect(r.state().focus).toBeUndefined();
		expect(r.choices).toEqual([]);
		r.picker.handleInput(ESCAPE);
		expect(r.choices).toEqual([{ kind: "cancelled" }]);
	});

	it("redraws after every keystroke", () => {
		const r = rig();
		const before = r.renders();
		r.picker.handleInput("x");
		expect(r.renders()).toBeGreaterThan(before);
	});

	it("renders a compact title, the filter line and the rows", () => {
		const r = rig();
		const lines = [...r.picker.render(80)];
		expect(lines[0]).toContain("Model thinking");
		expect(lines[1]).toContain("filter:");
		expect(lines.some((line) => line.includes("● p/A"))).toBe(true);
	});
});

describe("filterRows", () => {
	it("keeps every row without a filter and matches the label, not the description", () => {
		const data = emptyStore();
		data.policies["p/B"] = { mode: "fixed", level: "low" };
		const rows = rowsFor({
			current: "p/A",
			currentLevel: "medium",
			sessionPin: undefined,
			data,
			levels: new Map(),
			focus: undefined,
		});
		expect(filterRows(rows, "")).toHaveLength(rows.length);
		expect(filterRows(rows, "list").map((row) => row.label)).toEqual(["List all policies"]);
		// Fuzzy over the label: `pb` reaches p/B through the slash.
		expect(filterRows(rows, "pb").map((row) => row.label)).toEqual(["  p/B"]);
		expect(filterRows(rows, "b").map((row) => row.label)).toEqual(["  p/B"]);
	});
});

describe("isTyping", () => {
	it("accepts printable text and rejects control keys", () => {
		expect(isTyping("a")).toBe(true);
		expect(isTyping(" ")).toBe(true);
		expect(isTyping("\r")).toBe(false);
		expect(isTyping("\x1b[A")).toBe(false);
		expect(isTyping(BACKSPACE)).toBe(false);
		expect(isTyping("")).toBe(false);
	});
});
