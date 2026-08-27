<img width="1872" height="894" alt="Screenshot from 2026-08-26 20-48-14" src="https://github.com/user-attachments/assets/9d2c5564-dbc5-49a0-ad3c-767467b7634e" />
<img width="1872" height="904" alt="Screenshot from 2026-08-26 20-48-44" src="https://github.com/user-attachments/assets/5c072cbd-a98d-4e0d-b6a7-fed28737742c" />
# Config Map for Home Assistant

A custom Home Assistant integration that gives you a single unified panel listing every automation, script, scene, helper, and template entity — with their real associations (what calls what) pulled straight from Home Assistant's own `search/related` API, and safe in-panel editing for anything stored via the HA UI.

[![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=lyntoo&repository=config-map-ha&category=integration)

---

## Why

Automations, scripts, and helpers in Home Assistant live in separate menus (Settings → Automations, → Scripts, → Devices & services → Helpers), with no single view showing how they relate to each other. Config Map concentrates all of it into one sidebar panel.

---

## Features

- **Unified catalog** — automations, scripts, scenes, all 7 helper domains (`input_boolean`, `input_number`, `input_text`, `input_select`, `input_datetime`, `counter`, `timer`), and UI-created template entities, in one filterable list
- **Real associations** — click any item to see what calls it / what it calls, using Home Assistant's own internal `search/related` command (the same one behind the native "Related" tab)
- **Source badge** — flags whether an item is backed by HA's UI storage or defined in YAML/packages
- **Safe in-panel editing** — edit automations, scripts, scenes, and helpers as JSON directly from the panel, through Home Assistant's own config API (the same endpoints the native editors use). Items only defined in YAML/packages are never touched — the panel verifies an item actually exists in HA's storage before offering an editor, so it can never create a duplicate entry in a YAML file.
- **Zero configuration** — no credentials, no setup form

---

## Requirements

- Home Assistant Core (tested on 2026.8) — needs `panel_custom` and the `search/related` / storage-collection WebSocket APIs, both stable for several years
- No extra Python dependencies (uses only Home Assistant's own stdlib APIs)

---

## Installation

### Via HACS (custom repository)

1. Click the badge above, or go to **HACS → Integrations → ⋮ → Custom repositories**
2. Add `https://github.com/lyntoo/config-map-ha` as an **Integration**
3. Search for **Config Map** and install
4. Restart Home Assistant

### Manual

1. Copy the `custom_components/config_map` folder into your HA `config/custom_components/` directory
2. Restart Home Assistant

---

## Setup

Config Map has nothing to configure — no accounts, no credentials, no options. After installing (HACS or manual) and restarting:

1. Go to **Settings → Devices & services → Add Integration**
2. Search for **Config Map** and confirm

The panel appears in the sidebar immediately — this is a config-flow-only integration, no YAML setup needed or supported (matching the direction Home Assistant itself has been moving for years). Only a single instance can ever be created.

---

## Editing — what's safe and what isn't

Config Map can write, but only through Home Assistant's own validated config API — never by touching a YAML file directly.

| Item type | Editable in-panel? | How |
|---|---|---|
| Automations / scripts / scenes stored via the native UI editor (`automations.yaml` / `scripts.yaml` / `scenes.yaml`) | ✅ | `GET`/`POST /api/config/<domain>/config/<id>` — same REST endpoint the native "Edit in YAML" mode uses |
| Helpers created via **Settings → Devices & services → Helpers** | ✅ | `<domain>/update` WebSocket command — same one the native Helpers UI uses |
| Anything defined directly in `configuration.yaml` or a package | ❌ | The panel checks for real existence in HA's storage before showing an editor, and shows "Not editable here" instead of risking a write |
| Template entities created via the UI (config-entry based) | ❌ | Different multi-step config-flow mechanism, not yet supported |

No autosave — every write requires an explicit click on **Save**, and a failed save never discards what you typed.

---

## How it works

- **Frontend:** a single self-contained vanilla JS file (no build step, no external dependency), registered as a `panel_custom` sidebar panel.
- **Catalog:** built client-side from `hass.states` + `config/entity_registry/list` + `config/device_registry/list` + `config/area_registry/list`.
- **Associations:** Home Assistant's own `search/related` WebSocket command — no custom YAML-parsing logic.
- **Editing:** Home Assistant's own config REST/WebSocket APIs — the same ones its native editors use.

---

## Disclaimer

This project is not affiliated with or endorsed by Home Assistant / Nabu Casa. It only uses Home Assistant's own public frontend/WebSocket/REST APIs.
