/**
 * Per-model thinking policy.
 *
 * Stock pi already stores a fixed level in `modelThinkingLevels` and applies it
 * on a switch, before `model_select`. It has no "last user setting" mode.
 * This module decides what to apply after that, and which thinking changes are
 * a user choice worth remembering.
 *
 * Handlers that call these functions must stay synchronous. Pi emits
 * `thinking_level_select` without awaiting it, and that handler runs before
 * `model_select` only when it does not return a promise.
 */

export const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;

export type ThinkingLevel = (typeof THINKING_LEVELS)[number];

export type Policy = { mode: "fixed"; level: ThinkingLevel } | { mode: "last" };

export type StoreData = {
	policies: Record<string, Policy>;
	last: Record<string, ThinkingLevel>;
};

export type ModelRef = { provider: string; id: string };

export function emptyStore(): StoreData {
	return { policies: {}, last: {} };
}

export function modelKey(model: ModelRef | undefined): string | undefined {
	if (!model?.provider || !model.id) return undefined;
	return `${model.provider}/${model.id}`;
}

export function isThinkingLevel(value: string): value is ThinkingLevel {
	return (THINKING_LEVELS as readonly string[]).includes(value);
}

/** Level to force after stock has already applied its own default. Undefined means leave stock alone. */
export function levelToApply(data: StoreData, key: string): ThinkingLevel | undefined {
	const policy = data.policies[key];
	if (!policy) return undefined;
	if (policy.mode === "fixed") return policy.level;
	return data.last[key];
}

/**
 * A continued session already restored the thinking level the user left.
 * Overwriting it on launch would fight the session file.
 * A new session has no such choice, so the policy should win over the global default.
 */
export function shouldApplyOnStart(reason: string, hasConversation: boolean): boolean {
	if (reason === "new") return true;
	if (reason === "startup") return !hasConversation;
	return false;
}

export function sessionHasConversation(entries: readonly unknown[]): boolean {
	return entries.some((entry) => {
		if (!entry || typeof entry !== "object") return false;
		const candidate = entry as { type?: string; message?: { role?: string } };
		return candidate.type === "message" && (candidate.message?.role === "user" || candidate.message?.role === "assistant");
	});
}

export function shouldRemember(input: {
	applying: boolean;
	suppressKey: string | undefined;
	settledKey: string | undefined;
	eventModelKey: string | undefined;
	policy: Policy | undefined;
}): boolean {
	if (input.applying) return false;
	if (!input.eventModelKey) return false;
	if (input.suppressKey && input.eventModelKey === input.suppressKey) return false;
	// Stock changes the model, then emits thinking_level_select, then model_select.
	// A mismatch means this event is the switch, not a user choice on the settled model.
	if (input.eventModelKey !== input.settledKey) return false;
	return input.policy?.mode === "last";
}

export type Command =
	| { kind: "show" }
	| { kind: "list" }
	| { kind: "clear"; key: string | undefined }
	| { kind: "set-last"; key: string | undefined }
	| { kind: "set-fixed"; key: string | undefined; level: ThinkingLevel }
	| { kind: "set-session"; key: string | undefined; level: ThinkingLevel | undefined }
	| { kind: "error"; message: string };

/** `key` undefined means the current model. A model key is `provider/modelId`. */
export function parseCommand(args: string): Command {
	const parts = args.trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) return { kind: "show" };
	if (parts.length === 1) {
		const token = parts[0]!.toLowerCase();
		if (token === "list") return { kind: "list" };
		if (token === "clear") return { kind: "clear", key: undefined };
		if (token === "last") return { kind: "set-last", key: undefined };
		if (token === "session") return { kind: "set-session", key: undefined, level: undefined };
		if (isThinkingLevel(token)) return { kind: "set-fixed", key: undefined, level: token };
		return { kind: "error", message: usage() };
	}
	if (parts.length === 2) {
		const key = parts[0]!;
		const action = parts[1]!.toLowerCase();
		if (!key.includes("/")) {
			// `session <level>` and `session clear` act on the current model.
			if (key.toLowerCase() === "session") {
				if (action === "clear") return { kind: "set-session", key: undefined, level: undefined };
				if (isThinkingLevel(action)) return { kind: "set-session", key: undefined, level: action };
			}
			return { kind: "error", message: usage() };
		}
		if (action === "clear") return { kind: "clear", key };
		if (action === "last") return { kind: "set-last", key };
		if (isThinkingLevel(action)) return { kind: "set-fixed", key, level: action };
		return { kind: "error", message: usage() };
	}
	if (parts.length === 3) {
		const key = parts[0]!;
		const verb = parts[1]!.toLowerCase();
		const action = parts[2]!.toLowerCase();
		if (key.includes("/") && verb === "session") {
			if (action === "clear") return { kind: "set-session", key, level: undefined };
			if (isThinkingLevel(action)) return { kind: "set-session", key, level: action };
		}
	}
	return { kind: "error", message: usage() };
}

export function usage(): string {
	return "Usage: /model-thinking [provider/modelId] last|<level>|clear|list | session <level> | session clear";
}

export function formatShow(
	key: string | undefined,
	data: StoreData,
	currentLevel: string | undefined,
	sessionPin?: ThinkingLevel | undefined,
): string {
	if (!key) return "No model selected.";
	const sessionText = sessionPin ? ` Session pin ${sessionPin}.` : "";
	const levelText = `Session level ${currentLevel ?? "unknown"}.`;
	const policy = data.policies[key];
	const remembered = data.last[key];
	if (!policy) {
		return `${key}: no policy (stock default).${sessionText} ${levelText}`;
	}
	if (policy.mode === "fixed") {
		return `${key}: fixed ${policy.level}.${sessionText} ${levelText}`;
	}
	const rememberedText = remembered ? `remembered ${remembered}` : "nothing remembered yet";
	return `${key}: last user setting (${rememberedText}).${sessionText} ${levelText}`;
}

export function formatList(data: StoreData): string {
	const keys = Object.keys(data.policies).sort();
	if (keys.length === 0) return "No model thinking policies.";
	return keys
		.map((key) => {
			const policy = data.policies[key]!;
			if (policy.mode === "fixed") return `${key}: fixed ${policy.level}`;
			const remembered = data.last[key];
			return `${key}: last${remembered ? ` (${remembered})` : ""}`;
		})
		.join("\n");
}

export type LevelSink = (level: ThinkingLevel) => void;

/**
 * Owns the settled model, the "we just wrote this" flag and the session pins.
 * Call the methods in the order pi emits the events.
 *
 * A session pin lives in memory and belongs to one model. It wins over the stored
 * policy for that model until it is cleared. The other models keep their policy.
 */
export class ThinkingPolicy {
	settledKey: string | undefined;
	private applying = false;
	private suppressKey: string | undefined;
	private readonly sessionPins = new Map<string, ThinkingLevel>();

	constructor(
		private readonly data: StoreData,
		private readonly save: () => void,
		private readonly schedule: (fn: () => void) => void = queueMicrotask,
	) {}

	onSessionStart(
		reason: string,
		model: ModelRef | undefined,
		hasConversation: boolean,
		setLevel: LevelSink,
	): void {
		const key = modelKey(model);
		this.settledKey = key;
		if (!key || !shouldApplyOnStart(reason, hasConversation)) return;
		this.apply(key, setLevel);
	}

	onModelSelect(model: ModelRef, setLevel: LevelSink): void {
		const key = modelKey(model);
		if (!key) return;
		// Cover a thinking_level_select that pi queued before this handler and delivers after it.
		this.suppressKey = key;
		this.apply(key, setLevel);
		this.settledKey = key;
		this.schedule(() => {
			if (this.suppressKey === key) this.suppressKey = undefined;
		});
	}

	/** A pin is a user choice for this session. It must not leak into the stored memory. */
	private hasSessionPin(key: string | undefined): boolean {
		return !!key && this.sessionPins.has(key);
	}

	onThinkingLevel(level: string, model: ModelRef | undefined): void {
		const key = modelKey(model);
		if (!isThinkingLevel(level)) return;
		if (this.hasSessionPin(key)) return;
		if (
			!shouldRemember({
				applying: this.applying,
				suppressKey: this.suppressKey,
				settledKey: this.settledKey,
				eventModelKey: key,
				policy: key ? this.data.policies[key] : undefined,
			})
		) {
			return;
		}
		if (!key || this.data.last[key] === level) return;
		this.data.last[key] = level;
		this.save();
	}

	setFixed(key: string, level: ThinkingLevel, applyNow: boolean, setLevel: LevelSink): void {
		this.data.policies[key] = { mode: "fixed", level };
		this.save();
		if (applyNow) this.apply(key, setLevel);
	}

	setLast(key: string, currentKey: string | undefined, currentLevel: string | undefined): void {
		this.data.policies[key] = { mode: "last" };
		if (key === currentKey && currentLevel && isThinkingLevel(currentLevel)) {
			this.data.last[key] = currentLevel;
		}
		this.save();
	}

	/** Level pinned for this session on `key`, or undefined. */
	sessionPin(key: string | undefined): ThinkingLevel | undefined {
		if (!key) return undefined;
		return this.sessionPins.get(key);
	}

	/** Pins `key` for this session. Nothing is saved to disk. */
	setSessionPin(key: string, level: ThinkingLevel, applyNow: boolean, setLevel: LevelSink): void {
		this.sessionPins.set(key, level);
		if (applyNow) this.apply(key, setLevel);
	}

	/** Removes the session pin on `key`. Returns true when a pin existed. */
	clearSessionPin(key: string): boolean {
		return this.sessionPins.delete(key);
	}

	clear(key: string): boolean {
		this.sessionPins.delete(key);
		if (!this.data.policies[key]) return false;
		delete this.data.policies[key];
		this.save();
		return true;
	}

	/** Applies pin or policy for `key` now. Used when a pin is removed by hand. */
	reapply(key: string, setLevel: LevelSink): void {
		this.apply(key, setLevel);
	}

	private apply(key: string, setLevel: LevelSink): void {
		const level = this.sessionPins.get(key) ?? levelToApply(this.data, key);
		if (!level) return;
		this.applying = true;
		try {
			setLevel(level);
		} finally {
			this.applying = false;
		}
	}
}
