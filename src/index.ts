/**
 * pi-model-thinking: per model, a fixed thinking level or the last level the user set.
 *
 * Stock applies its own default before `model_select`. This extension applies after
 * that, so a policy here wins for that model. Event handlers stay synchronous on
 * purpose: pi does not await `thinking_level_select`, and a promise would let that
 * event land after the switch and overwrite the remembered level.
 *
 * `/model-thinking` without arguments opens a picker that filters while you type.
 * With arguments it stays a plain command, for keybindings and scripts.
 */

import { join } from "node:path";
import { getAgentDir, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { encodeMenuValue, parseMenuValue, rowsFor, type MenuAction, type MenuState } from "./menu.js";
import { ModelThinkingPicker } from "./picker.js";
import {
	formatList,
	formatShow,
	modelKey,
	parseCommand,
	sessionHasConversation,
	THINKING_LEVELS,
	ThinkingPolicy,
	type ModelRef,
	type StoreData,
	type ThinkingLevel,
} from "./policy.js";
import { FileStore } from "./store.js";

const FILE_NAME = "pi-model-thinking.json";

type SetLevel = (level: ThinkingLevel) => void;
type Choice = { kind: "action"; value: string } | { kind: "cancelled" };

function asModel(model: { provider: string; id: string } | undefined): ModelRef | undefined {
	if (!model) return undefined;
	return { provider: model.provider, id: model.id };
}

function notify(ctx: ExtensionContext, message: string, kind: "info" | "warning" | "error" = "info"): void {
	ctx.ui.notify(message, kind);
}

/** Everything a change needs, shared by the text command and the picker. */
interface Target {
	current: string | undefined;
	pi: ExtensionAPI;
	policy: ThinkingPolicy;
	data: StoreData;
	canSave: boolean;
	setLevel: SetLevel;
	ctx: ExtensionContext;
}

export default function (pi: ExtensionAPI): void {
	const store = FileStore.open(join(getAgentDir(), FILE_NAME));
	const policy = new ThinkingPolicy(store.data, () => store.save());

	const setLevel: SetLevel = (level) => {
		pi.setThinkingLevel(level);
	};

	pi.on("session_start", (event, ctx) => {
		policy.onSessionStart(
			event.reason,
			asModel(ctx.model),
			sessionHasConversation(ctx.sessionManager.getBranch()),
			setLevel,
		);
		if (!store.canSave) {
			notify(ctx, `${FILE_NAME} is not valid JSON. Policies will not be saved until the file is fixed.`, "warning");
		}
	});

	pi.on("model_select", (event) => {
		policy.onModelSelect(event.model, setLevel);
	});

	pi.on("thinking_level_select", (event, ctx) => {
		policy.onThinkingLevel(event.level, asModel(ctx.model));
	});

	pi.registerCommand("model-thinking", {
		description: "Set a fixed thinking level per model, restore the last one, or pin one for this session",
		getArgumentCompletions: (prefix) => {
			const tokens = ["list", "clear", "last", "session", ...THINKING_LEVELS];
			const items = tokens
				.filter((token) => token.startsWith(prefix))
				.map((token) => ({ value: token, label: token }));
			return items.length > 0 ? items : null;
		},
		handler: async (args, ctx) => {
			const target: Target = {
				current: modelKey(asModel(ctx.model)),
				pi,
				policy,
				data: store.data,
				canSave: store.canSave,
				setLevel,
				ctx,
			};
			if (args.trim()) {
				runCommand(parseCommand(args), target);
				return;
			}
			await runMenu(target);
		},
	});
}

// ---------------------------------------------------------------------------
// Text command
// ---------------------------------------------------------------------------

function runCommand(command: ReturnType<typeof parseCommand>, target: Target): void {
	const { ctx } = target;
	if (command.kind === "error") {
		notify(ctx, command.message, "error");
		return;
	}
	if (command.kind === "list") {
		notify(ctx, formatList(target.data));
		return;
	}
	if (command.kind === "show") {
		notify(ctx, formatShow(target.current, target.data, target.pi.getThinkingLevel(), target.policy.sessionPin(target.current)));
		return;
	}
	const key = command.key ?? target.current;
	if (!key) {
		notify(ctx, "No model selected.", "error");
		return;
	}
	switch (command.kind) {
		case "clear":
			apply({ kind: "clear", key }, target);
			return;
		case "set-session":
			apply(command.level ? { kind: "set-session", key, level: command.level } : { kind: "clear-session", key }, target);
			return;
		case "set-last":
			apply({ kind: "set-last", key }, target);
			return;
		case "set-fixed":
			apply({ kind: "set-fixed", key, level: command.level }, target);
			return;
	}
}

// ---------------------------------------------------------------------------
// Picker
// ---------------------------------------------------------------------------

async function runMenu(target: Target): Promise<void> {
	// Read the registry once; it can change during the menu, but not in a way that matters here.
	const levels = levelMap(target.ctx);
	let focus: string | undefined;
	const menuModel = {
		state: (): MenuState => ({
			current: target.current,
			currentLevel: target.pi.getThinkingLevel(),
			sessionPin: target.policy.sessionPin(target.current),
			data: target.data,
			levels,
			focus,
		}),
		setFocus: (key: string | undefined) => {
			focus = key;
		},
	};

	const choice =
		target.ctx.mode === "tui"
			? await tuiMenu(menuModel, target.ctx)
			: await flatMenu(menuModel, target.ctx);
	if (!choice || choice.kind === "cancelled") return;
	const action = parseMenuValue(choice.value);
	if (action?.kind === "list") {
		notify(target.ctx, formatList(target.data));
		return;
	}
	if (action) apply(action, target);
}

/** Interactive terminal: the filterable overlay. */
function tuiMenu(menuModel: { state(): MenuState; setFocus(key: string | undefined): void }, ctx: ExtensionContext): Promise<Choice> {
	return ctx.ui.custom<Choice>(
		(tui, theme) => {
			const picker = new ModelThinkingPicker(menuModel, theme);
			picker.requestRender = () => tui.requestRender();
			return picker;
		},
		{ overlay: true, overlayOptions: { width: "80%", maxHeight: "85%", anchor: "center" } },
	);
}

/**
 * RPC and other non-TUI modes: pi's flat select, one step per menu level.
 * Picking a model row opens that model's rows; the last row goes back.
 */
async function flatMenu(menuModel: { state(): MenuState; setFocus(key: string | undefined): void }, ctx: ExtensionContext): Promise<Choice> {
	for (;;) {
		const rows = rowsFor(menuModel.state());
		const labels = rows.map((row) => (row.description ? `${row.label}  ${row.description}` : row.label));
		if (menuModel.state().focus) labels.push(".. back");
		const picked = await ctx.ui.select("Model thinking", labels);
		if (picked === undefined || picked === ".. back") {
			if (picked === undefined && !menuModel.state().focus) return { kind: "cancelled" };
			if (!menuModel.state().focus) return { kind: "cancelled" };
			menuModel.setFocus(undefined);
			continue;
		}
		const row = rows[labels.indexOf(picked)];
		if (!row) continue;
		if (row.value.startsWith("model\u0000")) {
			menuModel.setFocus(row.value.slice("model\u0000".length));
			continue;
		}
		return { kind: "action", value: row.value };
	}
}

/** Levels per model, so the picker offers only what the model supports. */
function levelMap(ctx: ExtensionContext): ReadonlyMap<string, readonly ThinkingLevel[]> {
	const map = new Map<string, readonly ThinkingLevel[]>();
	for (const model of ctx.modelRegistry.getAvailable()) {
		map.set(`${model.provider}/${model.id}`, model.reasoning ? THINKING_LEVELS : ["off"]);
	}
	return map;
}

// ---------------------------------------------------------------------------
// Applying a change
// ---------------------------------------------------------------------------

function apply(action: MenuAction, target: Target): void {
	const { ctx, policy } = target;
	if (action.kind === "list" || action.kind === "show") return;
	if (!target.canSave) {
		notify(ctx, `${FILE_NAME} is not valid JSON. Fix or delete it before changing policies.`, "error");
		return;
	}
	const isCurrent = action.key === target.current;
	switch (action.kind) {
		case "set-session":
			policy.setSessionPin(action.key, action.level, isCurrent, target.setLevel);
			notify(ctx, `${action.key}: thinking level ${action.level} pinned for this session. Stored policy is untouched.`);
			return;
		case "clear-session": {
			const removed = policy.clearSessionPin(action.key);
			if (removed && isCurrent) policy.reapply(action.key, target.setLevel);
			notify(ctx, removed ? `${action.key}: session pin removed. The configured policy applies again.` : `${action.key}: no session pin.`);
			return;
		}
		case "set-fixed":
			policy.setFixed(action.key, action.level, isCurrent, target.setLevel);
			notify(ctx, `${action.key}: fixed thinking level ${action.level}.`);
			return;
		case "set-last":
			policy.setLast(action.key, target.current, target.pi.getThinkingLevel());
			notify(ctx, `${action.key}: will restore the last thinking level you set on this model.`);
			return;
		case "clear": {
			const removed = policy.clear(action.key);
			notify(ctx, removed ? `${action.key}: policy cleared. Stock default applies on the next switch.` : `${action.key}: no policy.`);
			return;
		}
	}
}

export { encodeMenuValue };
