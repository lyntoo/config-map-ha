// Config Map — panneau unifié automations/scripts/aides/entités template + associations.
// (labels UI en anglais — ce panneau pourrait être partagé publiquement un jour)
// Vanilla JS, aucune dépendance externe, aucune étape de build.
//
// Édition (2026-08-26) : uniquement pour les items stockés via l'UI HA (storage),
// jamais pour du YAML/package brut — mêmes endpoints que les éditeurs natifs HA
// (REST /api/config/<domaine>/config/<id> pour automation/script/scene, WS
// <domaine>/update pour les helpers). L'existence en storage est vérifiée avant
// d'afficher un éditeur ; sinon on affiche juste "non éditable ici", jamais
// d'écriture à l'aveugle qui risquerait de créer un doublon dans un fichier YAML.

const HELPER_DOMAINS = new Set([
  "input_boolean",
  "input_number",
  "input_text",
  "input_select",
  "input_datetime",
  "counter",
  "timer",
]);

// Domaines éditables via l'API REST de config (automations.yaml/scripts.yaml/scenes.yaml,
// jamais les items définis directement en YAML — voir _loadEditorValue).
const REST_EDIT_DOMAINS = new Set(["automation", "script", "scene"]);

// Les rejets HA (WS ou REST) ne sont pas toujours des Error avec .message (souvent de
// simples objets {code, message}, parfois autre chose selon l'état de la connexion) —
// String(err) sur un objet donne "[object Object]", donc on tente plusieurs formes avant.
function errMsg(err) {
  if (!err) return "Unknown error";
  if (typeof err === "string") return err;
  if (err.message) return err.message;
  if (err.error && err.error.message) return err.error.message;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

class ConfigMapPanel extends HTMLElement {
  constructor() {
    super();
    this._hass = null;
    this._catalog = null;
    this._loading = false;
    this._error = null;
    this._filter = "";
    this._filterTimer = null;
    this._categoryExpanded = new Set(); // catégories dépliées manuellement — repliées par défaut
    this._expanded = new Set();
    this._relatedCache = new Map();
    this._editorCache = new Map();
    this.attachShadow({ mode: "open" });
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) {
      this._loadCatalog();
    }
  }

  get hass() {
    return this._hass;
  }

  // Propriétés fournies par HA (panel_custom) — acceptées mais pas utilisées en v1.
  set narrow(v) {
    this._narrow = v;
  }

  set route(v) {
    this._route = v;
  }

  set panel(v) {
    this._panel = v;
  }

  async _loadCatalog() {
    this._loading = true;
    this._render();
    try {
      const [entityRegistry, deviceRegistry, areaRegistry] = await Promise.all([
        this._hass.connection.sendMessagePromise({ type: "config/entity_registry/list" }),
        this._hass.connection.sendMessagePromise({ type: "config/device_registry/list" }),
        this._hass.connection.sendMessagePromise({ type: "config/area_registry/list" }),
      ]);

      const deviceById = new Map(deviceRegistry.map((d) => [d.id, d]));
      const areaById = new Map(areaRegistry.map((a) => [a.area_id, a]));
      const registryByEntityId = new Map(entityRegistry.map((e) => [e.entity_id, e]));

      const items = [];
      for (const entityId of Object.keys(this._hass.states)) {
        const domain = entityId.split(".")[0];
        const reg = registryByEntityId.get(entityId);
        const isTemplate = !!reg && reg.platform === "template";
        const isAutomation = domain === "automation";
        const isScript = domain === "script";
        const isScene = domain === "scene";
        const isHelper = HELPER_DOMAINS.has(domain);

        if (!(isAutomation || isScript || isScene || isHelper || isTemplate)) continue;

        let category;
        if (isAutomation) category = "Automations";
        else if (isScript) category = "Scripts";
        else if (isScene) category = "Scenes";
        else if (isHelper) category = "Helpers — " + domain;
        else category = "Template entities";

        // Source fiable : une entrée registry avec config_entry_id vient d'une intégration
        // configurée via l'UI (helper créé dans Paramètres, ou Template UI) ; sans registry
        // ou sans config_entry_id = très probablement défini en YAML/package.
        let source = "yaml";
        if (reg && reg.config_entry_id) source = "ui";

        let areaName = null;
        if (reg) {
          let areaId = reg.area_id;
          if (!areaId && reg.device_id) {
            const dev = deviceById.get(reg.device_id);
            areaId = dev ? dev.area_id : null;
          }
          if (areaId) {
            const a = areaById.get(areaId);
            areaName = a ? a.name : null;
          }
        }

        const state = this._hass.states[entityId];
        const friendlyName =
          (state && state.attributes && state.attributes.friendly_name) || entityId;

        let searchItemType = "entity";
        if (isAutomation) searchItemType = "automation";
        else if (isScript) searchItemType = "script";
        else if (isScene) searchItemType = "scene";

        // Édition disponible seulement pour du storage UI HA — jamais pour le YAML
        // brut (voir commentaire d'en-tête). L'existence réelle en storage est
        // re-vérifiée à la demande dans _loadEditorValue avant d'afficher un éditeur.
        let editKind = null;
        let editKey = null;
        if (REST_EDIT_DOMAINS.has(domain)) {
          editKind = "rest";
          editKey =
            domain === "script"
              ? entityId.split(".")[1]
              : (state && state.attributes && state.attributes.id) || null;
        } else if (isHelper) {
          editKind = "helper";
          editKey = entityId.split(".")[1];
        }

        items.push({
          entity_id: entityId,
          domain,
          name: friendlyName,
          category,
          source,
          area: areaName,
          search_item_type: searchItemType,
          disabled: !!(reg && reg.disabled_by),
          edit_kind: editKind,
          edit_key: editKey,
        });
      }

      items.sort(
        (a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)
      );
      this._catalog = items;
      this._error = null;
    } catch (err) {
      this._error = "Loading error: " + errMsg(err);
    }
    this._loading = false;
    this._render();
  }

  _toggleExpand(entityId, itemType) {
    if (this._expanded.has(entityId)) {
      this._expanded.delete(entityId);
      this._render();
      return;
    }
    this._expanded.add(entityId);
    this._render();
    this._loadRowDetails(entityId, itemType);
  }

  // Une entrée en cache marquée __error n'est pas considérée comme "déjà chargée" —
  // ça permet de réessayer (repli/dépli de la ligne, ou lien "Retry") sans devoir
  // recharger toute la page (ex. bug de délai de connexion au tout premier chargement).
  _loadRowDetails(entityId, itemType) {
    const cachedRelated = this._relatedCache.get(entityId);
    if (!cachedRelated || cachedRelated.__error) {
      this._relatedCache.set(entityId, "loading");
      this._hass.connection
        .sendMessagePromise({ type: "search/related", item_type: itemType, item_id: entityId })
        .then((result) => this._relatedCache.set(entityId, result))
        .catch((err) => this._relatedCache.set(entityId, { __error: errMsg(err) }))
        .finally(() => this._render());
    }

    const it = (this._catalog || []).find((x) => x.entity_id === entityId);
    const cachedEditor = this._editorCache.get(entityId);
    if (it && it.edit_kind && (!cachedEditor || cachedEditor.__error)) {
      this._editorCache.set(entityId, "loading");
      this._loadEditorValue(it).finally(() => this._render());
    }
  }

  _retry(entityId, itemType) {
    if (this._relatedCache.get(entityId)?.__error) this._relatedCache.delete(entityId);
    if (this._editorCache.get(entityId)?.__error) this._editorCache.delete(entityId);
    this._loadRowDetails(entityId, itemType);
    this._render();
  }

  // Vérifie l'existence réelle en storage HA avant d'offrir un éditeur — un GET/list
  // qui ne trouve rien = item défini en YAML/package, donc non éditable ici.
  async _loadEditorValue(it) {
    const entityId = it.entity_id;
    try {
      if (it.edit_kind === "rest") {
        if (!it.edit_key) {
          this._editorCache.set(entityId, { __notfound: true });
          return;
        }
        const value = await this._hass.callApi(
          "GET",
          `config/${it.domain}/config/${it.edit_key}`
        );
        this._editorCache.set(entityId, { value });
      } else if (it.edit_kind === "helper") {
        const list = await this._hass.connection.sendMessagePromise({
          type: `${it.domain}/list`,
        });
        const found = (list || []).find((x) => x.id === it.edit_key);
        if (found) this._editorCache.set(entityId, { value: found });
        else this._editorCache.set(entityId, { __notfound: true });
      }
    } catch (err) {
      const msg = errMsg(err);
      if (/404|not.?found/i.test(msg)) {
        this._editorCache.set(entityId, { __notfound: true });
      } else {
        this._editorCache.set(entityId, { __error: msg });
      }
    }
  }

  _renderEditor(it) {
    if (!it.edit_kind) return "";
    const cached = this._editorCache.get(it.entity_id);
    if (cached === "loading" || cached === undefined) {
      return '<div class="editor-loading">Loading config…</div>';
    }
    if (cached.__notfound) {
      return '<div class="editor-notfound">Not editable here — likely defined in YAML/package, not in UI storage.</div>';
    }
    if (cached.__error) {
      return `<div class="editor-error">Error: ${this._esc(cached.__error)} — <span class="retry-link" data-retry="${this._esc(it.entity_id)}" data-retry-item-type="${this._esc(it.search_item_type)}">Retry</span></div>`;
    }
    const jsonText =
      cached.draft !== undefined ? cached.draft : JSON.stringify(cached.value, null, 2);
    return `
      <div class="editor">
        <div class="editor-label">Edit as JSON — writes through Home Assistant's own config API, same as the native editor:</div>
        <textarea class="editor-text" data-edit-text="${this._esc(it.entity_id)}" spellcheck="false">${this._esc(jsonText)}</textarea>
        <div class="editor-actions">
          <button data-edit-save="${this._esc(it.entity_id)}">Save</button>
          <span class="editor-status">${cached.status ? this._esc(cached.status) : ""}</span>
        </div>
      </div>`;
  }

  // Sauvegarde explicite seulement (bouton Save) — jamais d'autosave. En cas
  // d'erreur, le texte tapé (draft) est préservé pour que l'utilisateur ne perde
  // pas son édition ; il n'est effacé qu'après une sauvegarde réussie.
  async _saveEditor(entityId) {
    const it = (this._catalog || []).find((x) => x.entity_id === entityId);
    const cached = this._editorCache.get(entityId);
    const textarea = this.shadowRoot.querySelector(`[data-edit-text="${entityId}"]`);
    if (!it || !cached || cached === "loading" || !textarea) return;

    cached.draft = textarea.value;

    let parsed;
    try {
      parsed = JSON.parse(textarea.value);
    } catch (err) {
      cached.status = "Invalid JSON: " + err.message;
      this._render();
      return;
    }

    cached.status = "Saving…";
    this._render();

    try {
      if (it.edit_kind === "rest") {
        await this._hass.callApi("POST", `config/${it.domain}/config/${it.edit_key}`, parsed);
      } else if (it.edit_kind === "helper") {
        const msg = { type: `${it.domain}/update`, [`${it.domain}_id`]: it.edit_key };
        for (const [k, v] of Object.entries(parsed)) {
          if (k === "id") continue;
          msg[k] = v;
        }
        await this._hass.connection.sendMessagePromise(msg);
      }
      cached.value = parsed;
      cached.draft = undefined;
      cached.status = "Saved.";
    } catch (err) {
      cached.status = "Save error: " + errMsg(err);
    }
    this._render();
  }

  _renderRelated(entityId, itemType) {
    const rel = this._relatedCache.get(entityId);
    if (rel === "loading" || rel === undefined) {
      return '<div class="related-loading">Loading…</div>';
    }
    if (rel && rel.__error) {
      return `<div class="related-error">Error: ${this._esc(rel.__error)} — <span class="retry-link" data-retry="${this._esc(entityId)}" data-retry-item-type="${this._esc(itemType)}">Retry</span></div>`;
    }
    const keys = Object.keys(rel || {});
    if (!keys.length) {
      return '<div class="related-empty">No associations found.</div>';
    }
    return keys
      .map(
        (cat) => `
        <div class="related-group">
          <span class="related-cat">${this._esc(cat)}</span>
          ${(rel[cat] || [])
            .map((id) => `<span class="related-chip" data-jump="${this._esc(id)}">${this._esc(id)}</span>`)
            .join(" ")}
        </div>`
      )
      .join("");
  }

  _esc(s) {
    return String(s).replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );
  }

  _jumpTo(entityId) {
    const el = this.shadowRoot.getElementById("filter");
    this._filter = entityId;
    if (el) el.value = entityId;
    this._render();
  }

  _renderRow(it) {
    const expanded = this._expanded.has(it.entity_id);
    return `
      <div class="row">
        <div class="row-main" data-toggle="${this._esc(it.entity_id)}" data-item-type="${this._esc(it.search_item_type)}">
          <span class="caret">${expanded ? "▾" : "▸"}</span>
          <span class="name">${this._esc(it.name)}</span>
          <span class="entity-id">${this._esc(it.entity_id)}</span>
          ${it.area ? `<span class="badge area">${this._esc(it.area)}</span>` : ""}
          ${it.disabled ? '<span class="badge disabled">disabled</span>' : ""}
          <span class="badge source-${it.source}">${it.source === "yaml" ? "YAML" : "UI"}</span>
        </div>
        ${expanded ? `<div class="related">${this._renderRelated(it.entity_id, it.search_item_type)}${this._renderEditor(it)}</div>` : ""}
      </div>`;
  }

  _render() {
    if (!this.shadowRoot) return;
    const filter = (this._filter || "").trim().toLowerCase();
    let bodyHtml;

    if (this._loading && !this._catalog) {
      bodyHtml = '<p class="status">Loading catalog…</p>';
    } else if (this._error) {
      bodyHtml = `<p class="status error">${this._esc(this._error)} — <span class="retry-link" data-retry-catalog="1">Retry</span></p>`;
    } else {
      const items = (this._catalog || []).filter((it) => {
        if (!filter) return true;
        return (
          it.entity_id.toLowerCase().includes(filter) || it.name.toLowerCase().includes(filter)
        );
      });
      const groups = new Map();
      for (const it of items) {
        if (!groups.has(it.category)) groups.set(it.category, []);
        groups.get(it.category).push(it);
      }
      const sections = [...groups.entries()]
        .map(([cat, catItems]) => {
          // Repliées par défaut ; un filtre actif force l'ouverture pour voir les résultats
          // tout de suite, sans modifier l'état mémorisé (this._categoryExpanded).
          const isOpen = !!filter || this._categoryExpanded.has(cat);
          return `
        <details class="category" data-category="${this._esc(cat)}"${isOpen ? " open" : ""}>
          <summary>${this._esc(cat)} <span class="count">(${catItems.length})</span></summary>
          <div class="rows">${catItems.map((it) => this._renderRow(it)).join("")}</div>
        </details>`;
        })
        .join("");
      bodyHtml = sections || '<p class="status">No results for this filter.</p>';
    }

    this.shadowRoot.innerHTML = `
      <style>${this._styles()}</style>
      <div class="wrap">
        <div class="toolbar">
          <input type="text" placeholder="Filter by name or entity_id…" value="${this._esc(this._filter)}" id="filter" />
          <span class="total">${this._catalog ? this._catalog.length + " objects" : ""}</span>
        </div>
        ${bodyHtml}
      </div>`;

    const filterInput = this.shadowRoot.getElementById("filter");
    if (filterInput) {
      filterInput.addEventListener("input", (e) => {
        const value = e.target.value;
        clearTimeout(this._filterTimer);
        this._filterTimer = setTimeout(() => {
          this._filter = value;
          this._render();
          const el = this.shadowRoot.getElementById("filter");
          if (el) {
            el.focus();
            el.setSelectionRange(el.value.length, el.value.length);
          }
        }, 150);
      });
    }

    this.shadowRoot.querySelectorAll("details.category").forEach((el) => {
      el.addEventListener("toggle", () => {
        const cat = el.dataset.category;
        if (el.open) this._categoryExpanded.add(cat);
        else this._categoryExpanded.delete(cat);
      });
    });
    this.shadowRoot.querySelectorAll("[data-toggle]").forEach((el) => {
      el.addEventListener("click", () =>
        this._toggleExpand(el.dataset.toggle, el.dataset.itemType)
      );
    });
    this.shadowRoot.querySelectorAll("[data-jump]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        this._jumpTo(el.dataset.jump);
      });
    });
    this.shadowRoot.querySelectorAll("[data-edit-save]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        this._saveEditor(el.dataset.editSave);
      });
    });
    this.shadowRoot.querySelectorAll("[data-retry]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        this._retry(el.dataset.retry, el.dataset.retryItemType);
      });
    });
    const retryCatalog = this.shadowRoot.querySelector("[data-retry-catalog]");
    if (retryCatalog) {
      retryCatalog.addEventListener("click", () => this._loadCatalog());
    }
  }

  _styles() {
    return `
      :host { display: block; padding: 16px; font-family: var(--paper-font-body1_-_font-family, sans-serif); color: var(--primary-text-color, #000); }
      .wrap { max-width: 1100px; margin: 0 auto; }
      .toolbar { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
      #filter { flex: 1; padding: 8px 10px; border-radius: 6px; border: 1px solid var(--divider-color, #ccc); background: var(--card-background-color, #fff); color: inherit; font-size: 14px; }
      .total { color: var(--secondary-text-color, #888); font-size: 12px; white-space: nowrap; }
      .status { color: var(--secondary-text-color, #888); }
      .status.error { color: var(--error-color, #c00); }
      details.category { margin-bottom: 10px; border: 1px solid var(--divider-color, #e0e0e0); border-radius: 8px; background: var(--card-background-color, #fff); }
      details.category summary { padding: 10px 14px; cursor: pointer; font-weight: 600; list-style: none; }
      details.category summary::-webkit-details-marker { display: none; }
      .count { color: var(--secondary-text-color, #888); font-weight: 400; }
      .rows { border-top: 1px solid var(--divider-color, #e0e0e0); }
      .row { border-bottom: 1px solid var(--divider-color, #f0f0f0); }
      .row:last-child { border-bottom: none; }
      .row-main { display: flex; align-items: center; gap: 10px; padding: 8px 14px; cursor: pointer; flex-wrap: wrap; }
      .row-main:hover { background: var(--secondary-background-color, #f5f5f5); }
      .caret { width: 14px; color: var(--secondary-text-color, #888); }
      .name { min-width: 200px; }
      .entity-id { color: var(--secondary-text-color, #888); font-family: monospace; font-size: 12px; flex: 1; }
      .badge { font-size: 11px; padding: 2px 7px; border-radius: 10px; background: var(--secondary-background-color, #eee); color: var(--secondary-text-color, #555); white-space: nowrap; }
      .badge.source-yaml { background: #fde9c8; color: #8a5a00; }
      .badge.source-ui { background: #d9ecff; color: #0a5ca8; }
      .badge.disabled { background: #f3d0d0; color: #8a0000; }
      .related { padding: 10px 14px 14px 38px; background: var(--secondary-background-color, #fafafa); }
      .related-group { margin-bottom: 6px; font-size: 13px; }
      .related-cat { font-weight: 600; margin-right: 8px; text-transform: capitalize; }
      .related-chip { display: inline-block; font-family: monospace; font-size: 12px; background: var(--card-background-color, #fff); border: 1px solid var(--divider-color, #ddd); border-radius: 4px; padding: 1px 6px; margin: 2px; cursor: pointer; }
      .related-chip:hover { border-color: var(--primary-color, #03a9f4); }
      .related-loading, .related-empty, .related-error { font-size: 13px; color: var(--secondary-text-color, #888); }
      .related-error { color: var(--error-color, #c00); }
      .editor { margin-top: 12px; padding-top: 10px; border-top: 1px dashed var(--divider-color, #ddd); }
      .editor-label { font-size: 12px; color: var(--secondary-text-color, #888); margin-bottom: 6px; }
      .editor-text { width: 100%; min-height: 140px; box-sizing: border-box; font-family: monospace; font-size: 12px; padding: 8px; border-radius: 6px; border: 1px solid var(--divider-color, #ccc); background: var(--card-background-color, #fff); color: inherit; resize: vertical; }
      .editor-actions { display: flex; align-items: center; gap: 10px; margin-top: 8px; }
      .editor-actions button { padding: 6px 14px; border-radius: 6px; border: none; background: var(--primary-color, #03a9f4); color: #fff; cursor: pointer; font-size: 13px; }
      .editor-actions button:hover { opacity: 0.9; }
      .editor-status { font-size: 12px; color: var(--secondary-text-color, #888); }
      .editor-loading, .editor-notfound, .editor-error { font-size: 13px; color: var(--secondary-text-color, #888); margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--divider-color, #ddd); }
      .editor-error { color: var(--error-color, #c00); }
      .retry-link { color: var(--primary-color, #03a9f4); cursor: pointer; text-decoration: underline; }
    `;
  }
}

// Garde contre une double définition (ex. navigation SPA sans reload complet
// après un déploiement — le tag ne peut être défini qu'une fois par page).
if (!customElements.get("config-map-panel")) {
  customElements.define("config-map-panel", ConfigMapPanel);
}
