import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadStore, serializeStore, FileStore } from "../src/store.js";

const dirs: string[] = [];

afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
	const dir = mkdtempSync(join(tmpdir(), "pi-model-thinking-"));
	dirs.push(dir);
	return dir;
}

describe("loadStore", () => {
	it("starts empty when the file is missing", () => {
		expect(loadStore(undefined)).toEqual({ data: { policies: {}, last: {} }, writable: true });
	});

	it("drops unknown policies and refuses to overwrite invalid JSON", () => {
		const loaded = loadStore(
			JSON.stringify({
				policies: {
					"p/A": { mode: "fixed", level: "high" },
					"p/B": { mode: "nope" },
					"p/C": { mode: "last" },
				},
				last: { "p/C": "low", "p/D": "nope" },
			}),
		);
		expect(loaded.writable).toBe(true);
		expect(loaded.data.policies).toEqual({
			"p/A": { mode: "fixed", level: "high" },
			"p/C": { mode: "last" },
		});
		expect(loaded.data.last).toEqual({ "p/C": "low" });
		expect(loadStore("{").writable).toBe(false);
	});
});

describe("FileStore", () => {
	it("round-trips a policy file", () => {
		const path = join(tempDir(), "agent", "pi-model-thinking.json");
		const store = FileStore.open(path);
		store.data.policies["zai/glm-5.4"] = { mode: "fixed", level: "high" };
		store.data.last["xai/grok-4.7"] = "medium";
		store.save();
		const again = FileStore.open(path);
		expect(again.data).toEqual(store.data);
		expect(readFileSync(path, "utf8")).toBe(serializeStore(store.data));
	});

	it("does not overwrite a corrupt file", () => {
		const path = join(tempDir(), "pi-model-thinking.json");
		writeFileSync(path, "{", "utf8");
		const store = FileStore.open(path);
		store.data.policies["p/A"] = { mode: "last" };
		store.save();
		expect(readFileSync(path, "utf8")).toBe("{");
		expect(store.canSave).toBe(false);
	});
});
