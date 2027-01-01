import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { emptyStore, isThinkingLevel, type Policy, type StoreData, type ThinkingLevel } from "./policy.js";

export type LoadedStore = {
	data: StoreData;
	/** False when the file exists but is not JSON we understand. Save must not overwrite it. */
	writable: boolean;
};

export function loadStore(text: string | undefined): LoadedStore {
	if (text === undefined) return { data: emptyStore(), writable: true };
	try {
		return { data: normalize(JSON.parse(text)), writable: true };
	} catch {
		return { data: emptyStore(), writable: false };
	}
}

export function serializeStore(data: StoreData): string {
	return `${JSON.stringify({ policies: data.policies, last: data.last }, null, 2)}\n`;
}

export class FileStore {
	readonly data: StoreData;
	private writable: boolean;

	constructor(
		private readonly path: string,
		loaded: LoadedStore,
	) {
		this.data = loaded.data;
		this.writable = loaded.writable;
	}

	static open(path: string): FileStore {
		let text: string | undefined;
		try {
			text = readFileSync(path, "utf8");
		} catch (error) {
			if (!isMissing(error)) throw error;
		}
		return new FileStore(path, loadStore(text));
	}

	get canSave(): boolean {
		return this.writable;
	}

	save(): void {
		if (!this.writable) return;
		const body = serializeStore(this.data);
		mkdirSync(dirname(this.path), { recursive: true });
		const temp = `${this.path}.${process.pid}.tmp`;
		writeFileSync(temp, body, "utf8");
		renameSync(temp, this.path);
	}
}

function normalize(value: unknown): StoreData {
	const data = emptyStore();
	if (!value || typeof value !== "object") return data;
	const record = value as { policies?: unknown; last?: unknown };
	if (record.policies && typeof record.policies === "object") {
		for (const [key, policy] of Object.entries(record.policies)) {
			const parsed = parsePolicy(policy);
			if (parsed) data.policies[key] = parsed;
		}
	}
	if (record.last && typeof record.last === "object") {
		for (const [key, level] of Object.entries(record.last)) {
			if (typeof level === "string" && isThinkingLevel(level)) data.last[key] = level;
		}
	}
	return data;
}

function parsePolicy(value: unknown): Policy | undefined {
	if (!value || typeof value !== "object") return undefined;
	const policy = value as { mode?: unknown; level?: unknown };
	if (policy.mode === "last") return { mode: "last" };
	if (policy.mode === "fixed" && typeof policy.level === "string" && isThinkingLevel(policy.level)) {
		return { mode: "fixed", level: policy.level };
	}
	return undefined;
}

function isMissing(error: unknown): boolean {
	return !!error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "ENOENT";
}

export type { ThinkingLevel };
