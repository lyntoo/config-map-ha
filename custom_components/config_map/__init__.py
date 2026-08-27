"""Intégration Config Map — panneau unifié automations/scripts/helpers/associations."""

from __future__ import annotations

import hashlib
from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.typing import ConfigType

from .const import (
    DOMAIN,
    PANEL_ICON,
    PANEL_TITLE,
    PANEL_URL_PATH,
    URL_BASE,
    WEBCOMPONENT_NAME,
)

FRONTEND_PATH = Path(__file__).parent / "frontend"
PANEL_JS_PATH = FRONTEND_PATH / "config-map-panel.js"


def _panel_js_version() -> str:
    """Hash du JS du panneau — cache-busting automatique du module_url à chaque déploiement."""
    return hashlib.md5(PANEL_JS_PATH.read_bytes()).hexdigest()[:8]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Auto-provisionne l'entrée de configuration au démarrage — zéro configuration requise,
    donc pas d'étape manuelle "Ajouter une intégration" nécessaire après un clone/déploiement."""
    if not hass.config_entries.async_entries(DOMAIN):
        hass.async_create_task(
            hass.config_entries.flow.async_init(
                DOMAIN, context={"source": SOURCE_IMPORT}, data={}
            )
        )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Enregistrer le panneau Config Map depuis une entrée de configuration."""
    await hass.http.async_register_static_paths(
        [StaticPathConfig(URL_BASE, str(FRONTEND_PATH), cache_headers=True)]
    )

    version = await hass.async_add_executor_job(_panel_js_version)

    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL_PATH,
        webcomponent_name=WEBCOMPONENT_NAME,
        sidebar_title=PANEL_TITLE,
        sidebar_icon=PANEL_ICON,
        module_url=f"{URL_BASE}/config-map-panel.js?v={version}",
        embed_iframe=False,
        require_admin=True,
    )

    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Retirer le panneau Config Map."""
    frontend.async_remove_panel(hass, PANEL_URL_PATH)
    return True
