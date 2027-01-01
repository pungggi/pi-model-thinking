# pi-model-thinking

Per-model thinking policy for [pi](https://pi.dev).

Stock pi can pin one thinking level per model (`/settings` → **Default thinking level per model**). It cannot remember the last level you set on that model. This package adds that choice.

## Why

On a model switch, stock applies its fixed per-model level, or the global default. An in-session `/thinking` change is not kept for the next time you pick that model.

That is the wrong default when one model should always start at `high` and another should come back to whatever you last chose.

## What it does

- **Fixed:** that model always gets this level on a new session and on a switch.
- **Last:** that model gets the last level you set while it was the active model.
- **No policy:** stock pi decides, as it does today.

The policy is stored in `<agent-dir>/pi-model-thinking.json` (`~/.pi/agent/` unless `--agent-dir` or `PI_CODING_AGENT_DIR` moved it). It is not written into `settings.json`.

On a switch, stock runs first. This package runs after, so a policy here wins for that model. Do not also set stock's `modelThinkingLevels` for the same model, or the two will fight and this package will win.

## Install

From npm, once `0.1.0` is published:

```bash
pi install npm:pi-model-thinking
```

From the local checkout before that:

```bash
pi install ~/source/pi/packages/pi-model-thinking
```

Then `/reload`.

## Commands

`/model-thinking` shows the policy for the current model.

- **`/model-thinking high`:** pin the current model to `high`. Same for `off`, `minimal`, `low`, `medium`, `xhigh`, `max`.
- **`/model-thinking last`:** restore the last level you set on this model. The current level is stored as that memory.
- **`/model-thinking clear`:** remove the policy. The remembered level stays, so `last` can be turned on again.
- **`/model-thinking list`:** show every policy.
- **`/model-thinking zai/glm-5.4 low`:** set another model without switching to it. The key is `provider/modelId`, the same form stock uses.

An in-session cycle on a **fixed** model is temporary. The pin comes back on the next switch. A cycle on a **last** model is the new memory.

## What it does not do

- **Resume and continue:** a session that already has messages keeps the thinking level stored in that session. Overwriting it on launch would fight the session file.
- **Reload:** `/reload` does not re-apply the policy.
- **Non-reasoning models:** pi clamps the level to `off`. The policy is still stored.

## File

```json
{
  "policies": {
    "zai/glm-5.4": { "mode": "fixed", "level": "high" },
    "xai/grok-4.7": { "mode": "last" }
  },
  "last": {
    "xai/grok-4.7": "medium"
  }
}
```

If the file is not valid JSON, the extension warns and refuses to overwrite it.
