"""Config flow pour l'intégration Config Map."""

from __future__ import annotations

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import DOMAIN


class ConfigMapConfigFlow(ConfigFlow, domain=DOMAIN):
    """Flow de configuration pour Config Map (instance unique)."""

    VERSION = 1

    async def async_step_user(self, user_input: dict | None = None) -> ConfigFlowResult:
        """Étape initiale — aucune donnée à saisir, juste confirmer l'ajout."""
        self._async_abort_entries_match({})

        if user_input is not None:
            return self.async_create_entry(title="Config Map", data={})

        return self.async_show_form(step_id="user")

    async def async_step_import(self, import_data: dict | None = None) -> ConfigFlowResult:
        """Auto-provisionnement au démarrage de HA — aucune saisie utilisateur nécessaire."""
        self._async_abort_entries_match({})
        return self.async_create_entry(title="Config Map", data={})
