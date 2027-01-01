import { describe, expect, it } from "vitest";
import {
	emptyStore,
	formatList,
	formatShow,
	parseCommand,
	sessionHasConversation,
	shouldApplyOnStart,
	shouldRemember,
	ThinkingPolicy,
	type StoreData,
	type ThinkingLevel,
} from "../src/policy.js";

function memory() {
	const data = emptyStore();
	const saved: StoreData[] = [];
	const applied: ThinkingLevel[] = [];
	const queued: Array<() => void> = [];
	const policy = new ThinkingPolicy(
		data,
		() => {
			saved.push(structuredClone(data));
		},
		(fn) => queued.push(fn),
	);
	return {
		data,
		saved,
		applied,
		policy,
		flush: () => {
			const pending = queued.splice(0);
			for (const fn of pending) fn();
		},
		setLevel: (level: ThinkingLevel) => {
			applied.push(level);
			policy.onThinkingLevel(level, policy.settledKey ? splitKey(policy.settledKey) : undefined);
		},
	};
}

function splitKey(key: string): { provider: string; id: string } {
	const slash = key.indexOf("/");
	return { provider: key.slice(0, slash), id: key.slice(slash + 1) };
}

describe("shouldApplyOnStart", () => {
	it("applies on a new session and on a fresh startup", () => {
		expect(shouldApplyOnStart("new", false)).toBe(true);
		expect(shouldApplyOnStart("new", true)).toBe(true);
		expect(shouldApplyOnStart("startup", false)).toBe(true);
	});

	it("leaves a continued or reloaded session alone", () => {
		expect(shouldApplyOnStart("startup", true)).toBe(false);
		expect(shouldApplyOnStart("resume", false)).toBe(false);
		expect(shouldApplyOnStart("fork", false)).toBe(false);
		expect(shouldApplyOnStart("reload", false)).toBe(false);
	});
});

describe("sessionHasConversation", () => {
	it("ignores setup entries and matches user or assistant messages", () => {
		expect(sessionHasConversation([{ type: "model_change" }, { type: "thinking_level_change" }])).toBe(false);
		expect(sessionHasConversation([{ type: "message", message: { role: "user" } }])).toBe(true);
		expect(sessionHasConversation([{ type: "message", message: { role: "assistant" } }])).toBe(true);
	});
});

describe("ThinkingPolicy", () => {
	it("does not treat a model switch as a user choice, then applies the new model's policy", () => {
		const rig = memory();
		rig.data.policies["p/A"] = { mode: "last" };
		rig.data.last["p/A"] = "high";
		rig.data.policies["p/B"] = { mode: "fixed", level: "low" };
		rig.policy.onSessionStart("startup", { provider: "p", id: "A" }, false, rig.setLevel);
		rig.applied.length = 0;

		// Stock already moved ctx.model to B and emitted thinking_level_select before model_select.
		rig.policy.onThinkingLevel("medium", { provider: "p", id: "B" });
		rig.policy.onModelSelect({ provider: "p", id: "B" }, rig.setLevel);

		expect(rig.data.last["p/A"]).toBe("high");
		expect(rig.data.last["p/B"]).toBeUndefined();
		expect(rig.applied).toEqual(["low"]);
		expect(rig.saved).toEqual([]);
	});

	it("remembers a user change on the settled model when the policy is last", () => {
		const rig = memory();
		rig.data.policies["p/A"] = { mode: "last" };
		rig.policy.onSessionStart("startup", { provider: "p", id: "A" }, false, rig.setLevel);
		rig.policy.onThinkingLevel("high", { provider: "p", id: "A" });
		expect(rig.data.last["p/A"]).toBe("high");
		expect(rig.saved).toHaveLength(1);
	});

	it("does not remember an in-session cycle when the policy is fixed", () => {
		const rig = memory();
		rig.data.policies["p/A"] = { mode: "fixed", level: "low" };
		rig.policy.onSessionStart("startup", { provider: "p", id: "A" }, false, rig.setLevel);
		rig.policy.onThinkingLevel("max", { provider: "p", id: "A" });
		expect(rig.data.last["p/A"]).toBeUndefined();
		expect(rig.data.policies["p/A"]).toEqual({ mode: "fixed", level: "low" });
	});

	it("restores the remembered level on the way back, and ignores a late switch event", () => {
		const rig = memory();
		rig.data.policies["p/A"] = { mode: "last" };
		rig.data.last["p/A"] = "high";
		rig.policy.onSessionStart("resume", { provider: "p", id: "B" }, true, rig.setLevel);
		rig.policy.onModelSelect({ provider: "p", id: "A" }, rig.setLevel);
		// A thinking event queued by stock before model_select arrives after we settled A.
		rig.policy.onThinkingLevel("medium", { provider: "p", id: "A" });
		expect(rig.applied).toEqual(["high"]);
		expect(rig.data.last["p/A"]).toBe("high");
		rig.flush();
		rig.policy.onThinkingLevel("xhigh", { provider: "p", id: "A" });
		expect(rig.data.last["p/A"]).toBe("xhigh");
	});

	it("does not override a continued startup session", () => {
		const rig = memory();
		rig.data.policies["p/A"] = { mode: "fixed", level: "low" };
		rig.policy.onSessionStart("startup", { provider: "p", id: "A" }, true, rig.setLevel);
		expect(rig.applied).toEqual([]);
	});

	it("snapshots the current level when last is set on the active model", () => {
		const rig = memory();
		rig.policy.onSessionStart("new", { provider: "p", id: "A" }, false, rig.setLevel);
		rig.policy.setLast("p/A", "p/A", "medium");
		expect(rig.data.policies["p/A"]).toEqual({ mode: "last" });
		expect(rig.data.last["p/A"]).toBe("medium");
	});

	it("does not snapshot another model's current level", () => {
		const rig = memory();
		rig.policy.onSessionStart("new", { provider: "p", id: "A" }, false, rig.setLevel);
		rig.policy.setLast("p/B", "p/A", "medium");
		expect(rig.data.policies["p/B"]).toEqual({ mode: "last" });
		expect(rig.data.last["p/B"]).toBeUndefined();
	});
});

describe("session pins", () => {
	it("wins over the policy on the active model and on the way back", () => {
		const rig = memory();
		rig.data.policies["p/A"] = { mode: "fixed", level: "low" };
		rig.policy.onSessionStart("new", { provider: "p", id: "A" }, false, rig.setLevel);
		rig.applied.length = 0;

		rig.policy.setSessionPin("p/A", "high", true, rig.setLevel);
		rig.policy.onModelSelect({ provider: "p", id: "B" }, rig.setLevel);
		rig.policy.onModelSelect({ provider: "p", id: "A" }, rig.setLevel);

		expect(rig.applied).toEqual(["high", "high"]);
		expect(rig.saved).toEqual([]);
		expect(rig.data.policies["p/A"]).toEqual({ mode: "fixed", level: "low" });
	});

	it("does not leak an in-session cycle into the last memory", () => {
		const rig = memory();
		rig.data.policies["p/A"] = { mode: "last" };
		rig.data.last["p/A"] = "medium";
		rig.policy.onSessionStart("new", { provider: "p", id: "A" }, false, rig.setLevel);
		rig.policy.setSessionPin("p/A", "high", true, rig.setLevel);
		rig.policy.onThinkingLevel("max", { provider: "p", id: "A" });

		expect(rig.data.last["p/A"]).toBe("medium");
		expect(rig.saved).toEqual([]);
	});

	it("does not touch other models", () => {
		const rig = memory();
		rig.data.policies["p/B"] = { mode: "fixed", level: "low" };
		rig.policy.onSessionStart("new", { provider: "p", id: "A" }, false, rig.setLevel);
		rig.policy.setSessionPin("p/A", "high", true, rig.setLevel);
		rig.applied.length = 0;

		rig.policy.onModelSelect({ provider: "p", id: "B" }, rig.setLevel);

		expect(rig.applied).toEqual(["low"]);
		expect(rig.policy.sessionPin("p/A")).toBe("high");
		expect(rig.policy.sessionPin("p/B")).toBeUndefined();
	});

	it("session clear restores the policy and forgets the pin", () => {
		const rig = memory();
		rig.data.policies["p/A"] = { mode: "last" };
		rig.data.last["p/A"] = "medium";
		rig.policy.onSessionStart("new", { provider: "p", id: "A" }, false, rig.setLevel);
		rig.policy.setSessionPin("p/A", "high", true, rig.setLevel);
		rig.applied.length = 0;

		expect(rig.policy.clearSessionPin("p/A")).toBe(true);
		rig.policy.reapply("p/A", rig.setLevel);

		expect(rig.applied).toEqual(["medium"]);
		expect(rig.policy.sessionPin("p/A")).toBeUndefined();
		expect(rig.policy.clearSessionPin("p/A")).toBe(false);
	});

	it("is dropped together with the policy", () => {
		const rig = memory();
		rig.data.policies["p/A"] = { mode: "fixed", level: "low" };
		rig.policy.setSessionPin("p/A", "high", false, rig.setLevel);
		expect(rig.policy.clear("p/A")).toBe(true);
		expect(rig.policy.sessionPin("p/A")).toBeUndefined();
	});

	it("is gone on a new session", () => {
		const rig = memory();
		rig.policy.setSessionPin("p/A", "high", false, rig.setLevel);
		rig.policy.onSessionStart("new", { provider: "p", id: "A" }, false, rig.setLevel);
		expect(rig.policy.sessionPin("p/A")).toBe("high");
		rig.policy.onSessionStart("reload", { provider: "p", id: "A" }, false, rig.setLevel);
		expect(rig.policy.sessionPin("p/A")).toBe("high");
	});
});

describe("parseCommand", () => {
	it("parses show, list, current-model actions, and a model key", () => {
		expect(parseCommand("")).toEqual({ kind: "show" });
		expect(parseCommand("list")).toEqual({ kind: "list" });
		expect(parseCommand("HIGH")).toEqual({ kind: "set-fixed", key: undefined, level: "high" });
		expect(parseCommand("zai/glm-5.4 last")).toEqual({ kind: "set-last", key: "zai/glm-5.4" });
		expect(parseCommand("nope")).toEqual({ kind: "error", message: expect.stringContaining("/model-thinking") });
	});

	it("parses a session pin for the current model, for a named model, and its clear form", () => {
		expect(parseCommand("session high")).toEqual({ kind: "set-session", key: undefined, level: "high" });
		expect(parseCommand("session")).toEqual({ kind: "set-session", key: undefined, level: undefined });
		expect(parseCommand("session clear")).toEqual({ kind: "set-session", key: undefined, level: undefined });
		expect(parseCommand("zai/glm-5.4 session low")).toEqual({ kind: "set-session", key: "zai/glm-5.4", level: "low" });
		expect(parseCommand("zai/glm-5.4 session clear")).toEqual({ kind: "set-session", key: "zai/glm-5.4", level: undefined });
		expect(parseCommand("session nope")).toMatchObject({ kind: "error" });
		expect(parseCommand("zai/glm-5.4 session nope")).toMatchObject({ kind: "error" });
	});
});

describe("formatters", () => {
	it("describes an empty list and a last policy with no memory", () => {
		const data = emptyStore();
		expect(formatList(data)).toBe("No model thinking policies.");
		data.policies["p/A"] = { mode: "last" };
		expect(formatShow("p/A", data, "max")).toContain("nothing remembered yet");
		expect(formatList(data)).toBe("p/A: last");
	});

	it("shows an active session pin next to the policy", () => {
		const data = emptyStore();
		data.policies["p/A"] = { mode: "fixed", level: "low" };
		expect(formatShow("p/A", data, "high", "high")).toContain("Session pin high.");
		expect(formatShow("p/A", data, "low")).not.toContain("Session pin");
	});
});

describe("shouldRemember", () => {
	it("rejects our own write and a switch onto a different model", () => {
		expect(
			shouldRemember({
				applying: true,
				suppressKey: undefined,
				settledKey: "p/A",
				eventModelKey: "p/A",
				policy: { mode: "last" },
			}),
		).toBe(false);
		expect(
			shouldRemember({
				applying: false,
				suppressKey: undefined,
				settledKey: "p/A",
				eventModelKey: "p/B",
				policy: { mode: "last" },
			}),
		).toBe(false);
	});
});
