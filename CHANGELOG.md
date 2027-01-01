# Changelog

## [0.2.0] - 2027-01-01

- Add `/model-thinking` without arguments: a picker that filters while you type. Root list of models, one submenu per model. RPC falls back to pi's flat select.
- Add session pins: `/model-thinking session <level>` holds one level for the current model in this session. The stored policy stays untouched. `session clear` removes the pin.
- `@earendil-works/pi-tui` is now a peer dependency, for the picker.

## [0.1.1] - 2027-01-01

- First CI publish through npm Trusted Publishing (OIDC) with provenance. No code change.

## [0.1.0] - 2027-01-01

- Add `/model-thinking` to pin a thinking level per model, or to restore the last level you set on that model.
- Apply the policy after a model switch, so it wins over stock pi's global default. Stock has no "last setting" mode.
