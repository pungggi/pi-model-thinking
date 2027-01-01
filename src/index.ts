/**
 * pi-model-thinking: per model, a fixed thinking level or the last level the user set.
 *
 * Stock applies its own default before `model_select`. This extension applies after
 * that, so a policy here wins for that model. Event handlers stay synchronous on
 * purpose: pi does not await `thinking_level_select`, and a promise would let that
 * event land after the switch and overwrite the remembered level.
 */

import { join } from "node:path";
import { getAgentDir, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	formatList,
	formatShow,
	modelKey,
	parseCommand,
	sessionHasConversation,
	THINKING_LEVELS,
	ThinkingPolicy,
	type ModelRef,
} from "./policy.js";
import { FileStore } from "./store.js";

const FILE_NAME = "pi-model-thinking.json";

function asModel(model: { provider: string; id: string } | undefined): ModelRef | undefined {
	if (!model) return undefined;
	return { provider: model.provider, id: model.id };
}

function notify(ctx: ExtensionContext, message: string, kind: "info" | "warning" | "error" = "info"): void {
	ctx.ui.notify(message, kind);
}

export default function (pi: ExtensionAPI): void {
	const store = FileStore.open(join(getAgentDir(), FILE_NAME));
	const policy = new ThinkingPolicy(store.data, () => store.save());

	const setLevel = (level: Parameters<ExtensionAPI["setThinkingLevel"]>[0]): void => {
		pi.setThinkingLevel(level);
	};

	pi.on("session_start", (event, ctx) => {
		policy.onSessionStart(event.reason, asModel(ctx.model), sessionHasConversation(ctx.sessionManager.getBranch()), setLevel);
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
		description: "Set a fixed thinking level per model, or restore the last level you set on that model",
		getArgumentCompletions: (prefix) => {
			const tokens = ["list", "clear", "last", ...THINKING_LEVELS];
			const items = tokens
				.filter((token) => token.startsWith(prefix))
				.map((token) => ({ value: token, label: token }));
			return items.length > 0 ? items : null;
		},
		handler: async (args, ctx) => {
			const command = parseCommand(args);
			const current = modelKey(asModel(ctx.model));
			if (command.kind === "error") {
				notify(ctx, command.message, "error");
				return;
			}
			if (command.kind === "list") {
				notify(ctx, formatList(store.data));
				return;
			}
			if (command.kind === "show") {
				notify(ctx, formatShow(current, store.data, pi.getThinkingLevel()));
				return;
			}
			const key = command.key ?? current;
			if (!key) {
				notify(ctx, "No model selected.", "error");
				return;
			}
			if (!store.canSave) {
				notify(ctx, `${FILE_NAME} is not valid JSON. Fix or delete it before changing policies.`, "error");
				return;
			}
			if (command.kind === "clear") {
				const removed = policy.clear(key);
				notify(ctx, removed ? `${key}: policy cleared. Stock default applies on the next switch.` : `${key}: no policy.`);
				return;
			}
			if (command.kind === "set-last") {
				policy.setLast(key, current, pi.getThinkingLevel());
				notify(ctx, `${key}: will restore the last thinking level you set on this model.`);
				return;
			}
			policy.setFixed(key, command.level, key === current, setLevel);
			notify(ctx, `${key}: fixed thinking level ${command.level}.`);
		},
	});
}
