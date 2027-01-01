import { describe, expect, it } from "vitest";
import {
	ALL_LEVELS,
	describePolicy,
	encodeMenuValue,
	knownModels,
	modelRows,
	parseMenuValue,
	rootRows,
	type MenuState,
} from "../src/menu.js";
import { emptyStore } from "../src/policy.js";

function state(overrides: Partial<MenuState> = {}): MenuState {
	return {
		current: "p/A",
		currentLevel: "medium",
		sessionPin: undefined,
		data: emptyStore(),
		levels: new Map(),
		focus: undefined,
		...overrides,
	};
}

describe("rootRows", () => {
	it("lists the active model first, then the other configured models, then list", () => {
		const data = emptyStore();
		data.policies["p/B"] = { mode: "fixed", level: "low" };
		data.policies["zai/glm-5.4"] = { mode: "last" };
		const rows = rootRows(state({ data }));
		expect(rows.map((row) => row.label)).toEqual(["● p/A", "  p/B", "  zai/glm-5.4", "List all policies"]);
		expect(rows[0]!.description).toBe("stock default");
	});

	it("names an active session pin on the active model", () => {
		const rows = rootRows(state({ sessionPin: "high" }));
		expect(rows[0]!.label).toBe("● p/A · session pin high");
	});

	it("has no model row without a selected model", () => {
		const rows = rootRows(state({ current: undefined }));
		expect(rows.map((row) => row.label)).toEqual(["List all policies"]);
	});
});

describe("modelRows", () => {
	it("offers session pin rows, then fixed rows, last used and clear", () => {
		const rows = modelRows(state(), "p/A");
		expect(rows[0]).toMatchObject({ label: "  Session: off" });
		expect(rows[ALL_LEVELS.length]).toMatchObject({ label: "  Session: remove pin" });
		const fixedStart = ALL_LEVELS.length + 2;
		expect(rows[fixedStart]).toMatchObject({ label: "  Fixed: off" });
		expect(rows[fixedStart + ALL_LEVELS.length]).toMatchObject({ label: "  Last used" });
		expect(rows[fixedStart + ALL_LEVELS.length + 1]).toMatchObject({ label: "  Clear policy" });
	});

	it("ticks the level of an active session pin", () => {
		const rows = modelRows(state({ sessionPin: "high" }), "p/A");
		expect(rows.filter((row) => row.label.startsWith("✓ Session"))).toEqual([
			expect.objectContaining({ label: "✓ Session: high" }),
		]);
	});

	it("limits the levels to what the model supports", () => {
		const levels = new Map([["p/A", ["off", "high"] as const]]);
		const rows = modelRows(state({ levels }), "p/A");
		expect(rows.filter((row) => row.label.includes("Session: "))).toHaveLength(3);
		expect(rows.filter((row) => row.label.includes("Fixed: "))).toHaveLength(2);
	});

	it("marks the stored policy", () => {
		const data = emptyStore();
		data.policies["p/A"] = { mode: "fixed", level: "low" };
		expect(modelRows(state({ data }), "p/A").find((row) => row.label.startsWith("✓ Fixed"))?.label).toBe("✓ Fixed: low");
		data.policies["p/A"] = { mode: "last" };
		data.last["p/A"] = "medium";
		expect(modelRows(state({ data }), "p/A").find((row) => row.label.startsWith("✓"))?.label).toBe("✓ Last used");
	});
});

describe("parseMenuValue", () => {
	it("round-trips every action row", () => {
		expect(parseMenuValue(encodeMenuValue("session", "p/A", "high"))).toEqual({ kind: "set-session", key: "p/A", level: "high" });
		expect(parseMenuValue(encodeMenuValue("clear-session", "p/A"))).toEqual({ kind: "clear-session", key: "p/A" });
		expect(parseMenuValue(encodeMenuValue("fixed", "p/A", "low"))).toEqual({ kind: "set-fixed", key: "p/A", level: "low" });
		expect(parseMenuValue(encodeMenuValue("last", "p/A"))).toEqual({ kind: "set-last", key: "p/A" });
		expect(parseMenuValue(encodeMenuValue("clear", "p/A"))).toEqual({ kind: "clear", key: "p/A" });
		expect(parseMenuValue(encodeMenuValue("list"))).toEqual({ kind: "list" });
	});

	it("returns undefined for model rows, headings and junk", () => {
		expect(parseMenuValue(encodeMenuValue("model", "p/A"))).toBeUndefined();
		expect(parseMenuValue(encodeMenuValue("sep", "session"))).toBeUndefined();
		expect(parseMenuValue(encodeMenuValue("session", "p/A", "nope"))).toBeUndefined();
		expect(parseMenuValue("")).toBeUndefined();
	});
});

describe("helpers", () => {
	it("describes each policy and sorts the active model first", () => {
		const data = emptyStore();
		data.policies["zai/glm-5.4"] = { mode: "last" };
		data.last["zai/glm-5.4"] = "xhigh";
		data.policies["p/A"] = { mode: "fixed", level: "low" };
		data.policies["p/B"] = { mode: "last" };
		expect(describePolicy(data, "zai/glm-5.4")).toBe("last (xhigh)");
		expect(describePolicy(data, "p/B")).toBe("last (nothing yet)");
		expect(describePolicy(data, "p/A")).toBe("fixed low");
		expect(describePolicy(data, "p/X")).toBe("stock default");
		expect(knownModels(state({ data }))).toEqual(["p/A", "p/B", "zai/glm-5.4"]);
	});
});
