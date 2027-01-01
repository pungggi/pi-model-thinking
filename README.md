# pi-model-thinking

Per-model thinking policy for [pi](https://pi.dev).

Stock pi can pin one thinking level per model (`/settings` → **Default thinking level per model**). It cannot remember the last level you set on that model. This package adds that choice.

## Why

On a model switch, stock applies its fixed per-model level, or the global default. An in-session `/thinking` change is not kept for the next time you pick that model.

That is the wrong default when one model should always start at `high` and another should come back to whatever you last chose.

## What it does

- **Fixed:** that model always gets this level on a new session and on a switch.
- **Last:** that model gets the last level you set while it was the active model.
- **Session pin:** one level for this session only. The stored policy is untouched and applies again when the pin is removed.
- **No policy:** stock pi decides, as it does today.

The policy is stored in `<agent-dir>/pi-model-thinking.json` (`~/.pi/agent/` unless `--agent-dir` or `PI_CODING_AGENT_DIR` moved it). It is not written into `settings.json`. A session pin lives in memory and is gone when the session ends.

On a switch, stock runs first. This package runs after, so a policy here wins for that model. Do not also set stock's `modelThinkingLevels` for the same model, or the two will fight and this package will win.

## Install

```bash
pi install npm:pi-model-thinking
```

Then `/reload`. For development, install the local checkout instead:

```bash
pi install ~/source/pi/packages/pi-model-thinking
```

## Menu

`/model-thinking` without arguments opens a picker. It filters while you type, like pi's own `/model`.

- **Root:** the active model on top, then every model with a policy, then **List all policies**.
- **Model row:** opens that model. **Session** rows pin a level for this session. **Fixed** rows and **Last used** change the stored policy. **Clear policy** removes it.
- **Type** to narrow the list. `session hi` leaves the session rows, with `high` above `xhigh`. **Enter** picks the first row. **Esc** clears the filter, then goes back one level, then closes.

In RPC mode the picker falls back to pi's flat select, one step per level.

## Commands

With arguments, `/model-thinking` is a plain command, for keybindings and scripts.

- **`/model-thinking high`:** pin the current model to `high`. Same for `off`, `minimal`, `low`, `medium`, `xhigh`, `max`.
- **`/model-thinking last`:** restore the last level you set on this model. The current level is stored as that memory.
- **`/model-thinking session high`:** pin `high` for this session on the current model.
- **`/model-thinking session clear`:** remove the session pin. The stored policy applies again.
- **`/model-thinking clear`:** remove the policy. The remembered level stays, so `last` can be turned on again.
- **`/model-thinking list`:** show every policy.
- **`/model-thinking zai/glm-5.4 low`:** set another model without switching to it. The key is `provider/modelId`, the same form stock uses. `zai/glm-5.4 session low` pins it for this session.

A session pin belongs to one model. Switching away does not remove it: come back to that model in the same session and the pin applies again. Other models follow their own policy.

An in-session cycle on a **fixed** model is temporary. The pin comes back on the next switch. A cycle on a **last** model is the new memory. A cycle on a **session-pinned** model changes nothing that outlives the session.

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
