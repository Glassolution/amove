"use strict";

const main = document.querySelector("#admin-main");
const states = { encaminhado: "Encaminhado", confirmado: "Venda confirmada", cancelado: "Cancelado" };
const formatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dates = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Belem" });
const shortDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
const money = cents => formatter.format(cents / 100);
const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const editorPath = location.pathname.match(/^\/painel\/pecas\/([a-z0-9-]+)\/editar$/);
const newPiece = location.pathname === "/painel/pecas/nova";
const currentView = location.pathname.endsWith("/pedidos") ? "orders" : location.pathname.endsWith("/loja") ? "store" : "catalog";
const catalogUrl = "/painel";
const editUrl = id => `/painel/pecas/${id}/editar`;
const categoryPresets = ["Blusas", "Jaquetas Fitness"];
let dirty = false;

document.querySelector(`[data-view="${currentView}"]`).setAttribute("aria-current", "page");

function draftKey(page) {
  return `amove.admin.draft.v1.${page}`;
}

function readDraft(page) {
  try {
    return JSON.parse(sessionStorage.getItem(draftKey(page)));
  } catch {
    return null;
  }
}

function trackDraft(page, snapshot) {
  const key = draftKey(page);
  const persist = () => {
    if (!dirty) return;
    try {
      sessionStorage.setItem(key, JSON.stringify(snapshot()));
    } catch {
      // Some browser settings disable storage in a tab.
    }
  };
  window.addEventListener("pagehide", persist);
  return () => {
    dirty = false;
    try { sessionStorage.removeItem(key); } catch { /* Browser storage is unavailable. */ }
  };
}

function setStatus(target, text, error = false) {
  target.textContent = text;
  target.hidden = !text;
  target.toggleAttribute("data-error", error);
}

async function api(path, options = {}) {
  const { body, ...rest } = options;
  const response = await fetch("/api/admin/" + path, {
    ...rest,
    ...(body instanceof FormData ? { body } : body ? {
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    } : {})
  });
  const result = await response.json();
  if (!response.ok) throw new Error(response.status === 403 ? "Abra novamente seu link administrativo." : result.error);
  return result;
}

document.querySelector("#sign-out").addEventListener("click", async () => {
  try { await api("sair", { method: "POST" }); } finally { location.replace("/"); }
});

function cents(value, optional = false) {
  const typed = String(value).trim().replace(/^R\$\s*/i, "");
  if (!typed && optional) return null;
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:[,.]\d{1,2})?$/.test(typed)) throw new Error("Confira o preço. Use um valor como 169,90.");
  const decimal = typed.includes(",") ? typed.replaceAll(".", "").replace(",", ".") : typed.replace(/\.(?=\d{3}(?:\.|$))/g, "");
  const number = Math.round(Number(decimal) * 100);
  if (!Number.isSafeInteger(number) || number <= 0) throw new Error("Informe um preço maior que zero.");
  return number;
}

function pieceCard(piece) {
  const stock = piece.variants.reduce((total, variant) => total + variant.stock, 0);
  const name = escape(piece.name);
  const state = piece.active ? (stock ? "Publicada" : "Esgotada") : "Oculta";
  const tone = piece.active ? (stock ? "" : "warn") : "muted";
  return `<article class="piece">
    ${piece.images[0] ? `<img src="${escape(piece.images[0].url)}" alt="">` : '<div class="piece-placeholder"></div>'}
    <div>
      <h2><a href="${editUrl(piece.id)}">${name}</a></h2>
      <div class="piece-details">
        <span class="secondary">${escape(piece.category)} · ${money(piece.sale ?? piece.price)} · ${stock} em estoque</span>
        <span class="badge ${tone}">${state}</span>
        ${piece.sale !== null ? '<span class="badge">Promoção</span>' : ""}
        ${piece.demo ? '<span class="badge muted">Exemplo</span>' : ""}
      </div>
    </div>
    <div class="row-actions">
      <a class="button soft" href="${editUrl(piece.id)}" aria-label="Editar ${name}">Editar</a>
      <button class="quiet" data-toggle="${piece.id}" aria-label="${piece.active ? "Ocultar" : "Publicar"} ${name}" type="button">${piece.active ? "Ocultar da vitrine" : "Publicar na vitrine"}</button>
    </div>
  </article>`;
}

async function showCatalog() {
  let catalog = await api("catalogo");
  main.innerHTML = `<header class="page-heading"><div><h1>Peças</h1><p class="secondary">Gerencie catálogo, preços e disponibilidade.</p></div><a class="button" href="/painel/pecas/nova">Nova peça</a></header>
    <section class="card" aria-label="Catálogo">
      <div class="toolbar">
        <label class="search-field">Buscar peças<input id="piece-search" type="search" placeholder="Nome ou categoria"></label>
        <label>Status<select id="piece-filter"><option value="">Todas</option><option value="active">Publicadas</option><option value="hidden">Ocultas</option><option value="sold">Esgotadas</option><option value="sale">Em promoção</option></select></label>
        <label>Categoria<select id="piece-category"><option value="">Todas</option>
          ${[...new Set(catalog.map(piece => piece.category))].sort().map(name => `<option>${escape(name)}</option>`).join("")}
        </select></label>
      </div>
      <p id="catalog-message" class="message" role="status" hidden></p>
      <div id="pieces" class="list"></div>
    </section>`;
  const list = main.querySelector("#pieces");
  const search = main.querySelector("#piece-search");
  const filter = main.querySelector("#piece-filter");
  const category = main.querySelector("#piece-category");
  function paint() {
    const term = search.value.toLocaleLowerCase("pt-BR").trim();
    const mode = filter.value;
    const filtered = catalog.filter(piece => {
      if (!`${piece.name} ${piece.category}`.toLocaleLowerCase("pt-BR").includes(term)) return false;
      if (category.value && category.value !== piece.category) return false;
      if (mode === "active") return piece.active;
      if (mode === "hidden") return !piece.active;
      if (mode === "sold") return piece.variants.every(variant => variant.stock === 0);
      if (mode === "sale") return piece.sale !== null;
      return true;
    });
    list.innerHTML = filtered.length ? filtered.map(pieceCard).join("") : '<p class="empty">Nenhuma peça encontrada com esses filtros.</p>';
  }
  search.addEventListener("input", paint);
  filter.addEventListener("change", paint);
  category.addEventListener("change", paint);
  list.addEventListener("click", async event => {
    const button = event.target.closest("[data-toggle]");
    if (!button) return;
    const piece = catalog.find(item => item.id === button.dataset.toggle);
    if (!piece) return;
    button.disabled = true;
    const message = main.querySelector("#catalog-message");
    try {
      const saved = await api(`pecas/${piece.id}`, { method: "PUT", body: { ...piece, active: !piece.active } });
      catalog = catalog.map(item => item.id === saved.id ? saved : item);
      paint();
      setStatus(message, saved.active ? "Peça publicada." : "Peça ocultada da vitrine.");
    } catch (error) {
      setStatus(message, error.message, true);
    } finally {
      button.disabled = false;
    }
  });
  paint();
  if (new URLSearchParams(location.search).get("salva") === "1") {
    setStatus(main.querySelector("#catalog-message"), "Peça salva.");
    history.replaceState(null, "", catalogUrl);
  }
}

function photoRow(photo) {
  return `<div class="photo-row" data-url="${escape(photo.url)}">
    <div class="photo-preview"><img src="${escape(photo.url)}" alt="Foto da peça"><span class="badge" data-cover-badge hidden>Capa</span></div>
    <label>Legenda<input class="photo-label" value="${escape(photo.label)}" maxlength="55"></label>
    <label>Cor da foto<input class="photo-color" value="${escape(photo.color)}" placeholder="Todas" list="photo-colors" maxlength="35"></label>
    <div class="row-photo-actions"><button class="quiet" type="button" data-cover>Usar como capa</button>
    <button class="quiet" type="button" data-remove-photo>Remover foto</button></div>
  </div>`;
}

async function upload(file) {
  const body = new FormData();
  body.set("image", file);
  return api("fotos", { method: "POST", body });
}

function prepareInventory(editor, piece, draft) {
  const presets = ["PP", "P", "M", "G", "GG", "XG"];
  const rows = new Map();
  const sizes = new Set(piece.variants.length ? [] : presets.slice(0, 5));
  for (const variant of piece.variants) {
    sizes.add(variant.size);
    if (!rows.has(variant.color)) rows.set(variant.color, {
      name: variant.color, swatch: variant.swatch ?? piece.swatch ?? "#806352", stock: new Map()
    });
    rows.get(variant.color).stock.set(variant.size, String(variant.stock));
  }
  const colors = draft ? draft.colors.map(row => ({ ...row, stock: new Map(row.stock) })) : [...rows.values()];
  if (draft) {
    sizes.clear();
    draft.sizes.forEach(size => sizes.add(size));
  }
  const chips = editor.querySelector("#size-chips");
  const table = editor.querySelector("#variants");
  const photos = editor.querySelector("#photos");
  const inventoryStatus = editor.querySelector("#inventory-status");
  const colorInput = editor.querySelector("#new-color");
  const swatch = editor.querySelector("#new-swatch");
  const sizeInput = editor.querySelector("#new-size");
  if (draft) {
    colorInput.value = draft.colorInput;
    swatch.value = draft.swatch;
    sizeInput.value = draft.sizeInput;
  }
  function updatePhotoColors() {
    editor.querySelector("#photo-colors").innerHTML = colors.map(row => `<option value="${escape(row.name)}"></option>`).join("");
  }
  function render() {
    const order = [...presets.filter(size => sizes.has(size)), ...[...sizes].filter(size => !presets.includes(size))];
    const visibleChips = [...new Set([...presets, ...order])];
    chips.innerHTML = visibleChips.map(size => `<button class="size-chip" type="button" aria-pressed="${sizes.has(size)}" data-size="${escape(size)}">${escape(size)}</button>`).join("");
    updatePhotoColors();
    if (!colors.length || !order.length) {
      const missing = !colors.length && !order.length ? "Adicione uma cor e selecione um tamanho" : !colors.length ? "Adicione uma cor" : "Selecione um tamanho";
      table.innerHTML = `<p class="stock-empty">${missing} para preencher as quantidades.</p>`;
      return;
    }
    table.innerHTML = `<div class="matrix-wrap" tabindex="0" role="region" aria-label="Grade de estoque">
      <table class="matrix">
        <thead><tr><th scope="col">Cor</th>${order.map(size => `<th scope="col">${escape(size)}</th>`).join("")}<th scope="col"><span class="secondary">Ações</span></th></tr></thead>
        <tbody>${colors.map((row, index) => `<tr data-row="${index}">
          <th scope="row"><div class="matrix-color">
            <input type="color" value="${escape(row.swatch)}" class="row-swatch" aria-label="Tom de ${escape(row.name)}">
            <input value="${escape(row.name)}" class="row-color" maxlength="35" aria-label="Nome da cor ${escape(row.name)}" required>
          </div></th>
          ${order.map(size => `<td class="stock-cell">
            <span class="stock-size-label" aria-hidden="true">${escape(size)}</span>
            <input type="number" class="stock-input" min="0" max="99999" step="1" placeholder="Qtd." value="${escape(row.stock.get(size) ?? "")}" data-stock-size="${escape(size)}" aria-label="Quantidade de peças da cor ${escape(row.name)}, tamanho ${escape(size)}">
          </td>`).join("")}
          <td><button type="button" class="quiet" data-remove-color aria-label="Remover cor ${escape(row.name)}">Remover cor</button></td>
        </tr>`).join("")}</tbody>
      </table></div>`;
  }
  function toggleSize(size) {
    if (sizes.has(size)) {
      if (colors.some(row => Number(row.stock.get(size)) > 0) && !window.confirm(`Remover o tamanho ${size} e suas quantidades desta peça?`)) return;
      sizes.delete(size);
      colors.forEach(row => row.stock.delete(size));
    } else {
      sizes.add(size);
    }
    dirty = true;
    setStatus(inventoryStatus, "");
    render();
    [...chips.querySelectorAll("button")].find(button => button.dataset.size === size)?.focus();
  }
  function addColor() {
    const name = colorInput.value.trim();
    if (!name || colors.some(row => row.name.toLowerCase() === name.toLowerCase())) {
      setStatus(inventoryStatus, name ? "Essa cor já está na grade." : "Digite o nome da cor.", true);
      colorInput.focus();
      return;
    }
    colors.push({ name, swatch: swatch.value, stock: new Map() });
    colorInput.value = "";
    dirty = true;
    setStatus(inventoryStatus, "");
    render();
    colorInput.focus();
  }
  function addSize() {
    const size = sizeInput.value.trim().toUpperCase();
    if (!size || [...sizes].some(value => value.toUpperCase() === size)) {
      setStatus(inventoryStatus, size ? "Esse tamanho já está selecionado." : "Digite o tamanho que deseja adicionar.", true);
      sizeInput.focus();
      return;
    }
    sizeInput.value = "";
    toggleSize(size);
  }
  editor.querySelector("#add-color").addEventListener("click", addColor);
  editor.querySelector("#add-size").addEventListener("click", addSize);
  for (const [field, action] of [[colorInput, addColor], [sizeInput, addSize]]) {
    field.addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault(); action(); }
    });
  }
  chips.addEventListener("click", event => {
    const chip = event.target.closest("[data-size]");
    if (chip) toggleSize(chip.dataset.size);
  });
  table.addEventListener("input", event => {
    const row = event.target.closest("[data-row]");
    if (!row) return;
    const color = colors[Number(row.dataset.row)];
    if (event.target.hasAttribute("data-stock-size")) {
      color.stock.set(event.target.dataset.stockSize, event.target.value);
    } else if (event.target.classList.contains("row-swatch")) {
      color.swatch = event.target.value;
    }
  });
  table.addEventListener("change", event => {
    if (!event.target.classList.contains("row-color")) return;
    const field = event.target;
    const row = colors[Number(field.closest("[data-row]").dataset.row)];
    const name = field.value.trim();
    if (!name || colors.some(other => other !== row && other.name.toLowerCase() === name.toLowerCase())) {
      field.setCustomValidity(name ? "Já existe uma cor com esse nome." : "Informe o nome da cor.");
      field.reportValidity();
      return;
    }
    field.setCustomValidity("");
    for (const photo of photos.querySelectorAll(".photo-color")) {
      if (photo.value === row.name) photo.value = name;
    }
    row.name = name;
    field.value = name;
    field.setAttribute("aria-label", `Nome da cor ${name}`);
    const tr = field.closest("[data-row]");
    tr.querySelector(".row-swatch").setAttribute("aria-label", `Tom de ${name}`);
    tr.querySelector("[data-remove-color]").setAttribute("aria-label", `Remover cor ${name}`);
    tr.querySelectorAll("[data-stock-size]").forEach(input => input.setAttribute("aria-label", `Quantidade de peças da cor ${name}, tamanho ${input.dataset.stockSize}`));
    updatePhotoColors();
  });
  table.addEventListener("click", event => {
    const button = event.target.closest("[data-remove-color]");
    if (!button) return;
    const index = Number(button.closest("[data-row]").dataset.row);
    const row = colors[index];
    if ([...row.stock.values()].some(qty => Number(qty) > 0) && !window.confirm(`Remover a cor ${row.name} e suas quantidades desta peça?`)) return;
    colors.splice(index, 1);
    for (const photo of photos.querySelectorAll(".photo-color")) {
      if (photo.value === row.name) photo.value = "";
    }
    dirty = true;
    render();
    colorInput.focus();
  });
  render();
  return {
    variants: () => colors.flatMap(row => [...sizes].flatMap(size => {
      const stock = row.stock.get(size);
      return stock === undefined || stock === "" ? [] : [{ color: row.name, swatch: row.swatch, size, stock: Number(stock) }];
    })),
    draft: () => ({
      sizes: [...sizes],
      colors: colors.map((row, index) => ({
        ...row,
        name: table.querySelector(`[data-row="${index}"] .row-color`)?.value ?? row.name,
        stock: [...row.stock]
      })),
      colorInput: colorInput.value,
      swatch: swatch.value,
      sizeInput: sizeInput.value
    })
  };
}

async function showEditor() {
  const catalog = await api("catalogo");
  const found = editorPath ? catalog.find(item => item.id === editorPath[1]) : null;
  if (editorPath && !found) throw new Error("Peça não encontrada. Volte ao catálogo e escolha outra peça.");
  const draftPage = found ? `peca.${found.id}` : "nova-peca";
  const draft = readDraft(draftPage);
  const piece = found ?? { id: draft?.id ?? crypto.randomUUID(), version: 0, name: "", category: "", price: null,
    sale: null, description: "", active: false, images: [], variants: [] };
  main.innerHTML = `<a class="back" href="${catalogUrl}">Voltar para peças</a>
    <header class="page-heading"><div><h1>${found ? "Editar peça" : "Nova peça"}</h1><p class="secondary">${found ? escape(piece.name) : "Preencha os dados, configure o estoque e adicione as fotos."}</p></div>
      <a class="button soft" href="#estoque">Ir para estoque</a>
    </header>
    ${draft ? '<div class="draft-banner"><p id="draft-notice">Rascunho recuperado nesta aba.</p><button class="quiet" type="button" id="discard-draft">Descartar rascunho</button></div>' : ""}`;
  main.append(document.querySelector("#product-template").content.cloneNode(true));
  const editor = main.querySelector("#product-editor");
  const fields = editor.elements;
  const photos = editor.querySelector("#photos");
  const status = editor.querySelector("#editor-status");
  const save = editor.querySelector('button[type="submit"]');
  let uploading = false;
  fields.name.value = draft?.fields.name ?? piece.name;
  const categories = [...new Set([...categoryPresets, ...catalog.map(item => item.category)])]
    .sort((first, second) => first.localeCompare(second, "pt-BR"));
  fields.category.innerHTML = `<option value="" disabled>Selecione uma categoria</option>
    ${categories.map(category => `<option value="${escape(category)}">${escape(category)}</option>`).join("")}
    <option value="nova-categoria" data-custom>Nova categoria…</option>`;
  fields.category.value = draft?.fields.category ?? piece.category;
  fields.customCategory.value = draft?.fields.customCategory ?? "";
  const customCategory = () => fields.category.selectedOptions[0]?.hasAttribute("data-custom");
  const syncCustomCategory = () => {
    const show = Boolean(customCategory());
    editor.querySelector("#custom-category-field").hidden = !show;
    fields.customCategory.disabled = !show;
    fields.customCategory.required = show;
  };
  syncCustomCategory();
  fields.category.addEventListener("change", syncCustomCategory);
  fields.description.value = draft?.fields.description ?? piece.description;
  fields.price.value = draft?.fields.price ?? (piece.price === null ? "" : (piece.price / 100).toFixed(2).replace(".", ","));
  fields.sale.value = draft?.fields.sale ?? (piece.sale === null ? "" : (piece.sale / 100).toFixed(2).replace(".", ","));
  fields.active.checked = draft?.fields.active ?? piece.active;
  photos.innerHTML = (draft?.images ?? piece.images).map(photoRow).join("");
  const inventory = prepareInventory(editor, piece, draft?.inventory);
  const getPhotos = () => [...photos.querySelectorAll(".photo-row")].map(row => ({
    url: row.dataset.url, label: row.querySelector(".photo-label").value, color: row.querySelector(".photo-color").value
  }));
  const version = draft?.version ?? piece.version;
  const clearDraft = trackDraft(draftPage, () => ({
    id: piece.id,
    version,
    fields: {
      name: fields.name.value, category: fields.category.value, customCategory: fields.customCategory.value,
      description: fields.description.value, price: fields.price.value, sale: fields.sale.value, active: fields.active.checked
    },
    images: getPhotos(),
    inventory: inventory.draft()
  }));
  if (draft && version !== piece.version) {
    main.querySelector("#draft-notice").textContent = "A peça foi atualizada em outra aba. Este rascunho usa a versão anterior.";
  }
  main.querySelector("#discard-draft")?.addEventListener("click", () => {
    if (!window.confirm("Descartar o rascunho desta aba?")) return;
    clearDraft();
    location.reload();
  });
  function showCover() {
    photos.querySelectorAll(".photo-row").forEach((row, index) => {
      row.querySelector("[data-cover]").hidden = index === 0;
      row.querySelector("[data-cover-badge]").hidden = index !== 0;
    });
    if (!photos.querySelector(".photo-row")) {
      photos.innerHTML = '<p class="empty">Adicione a primeira foto para definir a capa.</p>';
    }
  }
  showCover();
  editor.addEventListener("input", () => { dirty = true; });
  photos.addEventListener("click", event => {
    const trigger = event.target.closest("button");
    if (!trigger) return;
    const row = trigger.closest(".photo-row");
    if (trigger.hasAttribute("data-remove-photo")) row.remove();
    if (trigger.hasAttribute("data-cover")) photos.prepend(row);
    dirty = true;
    showCover();
  });
  editor.querySelector("#product-uploads").addEventListener("change", async event => {
    if (uploading) return;
    const input = event.target;
    const files = [...input.files];
    input.value = "";
    if (!files.length) return;
    if (photos.querySelectorAll(".photo-row").length + files.length > 8) {
      setStatus(status, "Cada peça pode ter até 8 fotos.", true);
      return;
    }
    uploading = true;
    save.disabled = true;
    input.disabled = true;
    try {
      for (const [index, file] of files.entries()) {
        setStatus(status, `Enviando foto ${index + 1} de ${files.length}…`);
        const image = await upload(file);
        photos.querySelector(".empty")?.remove();
        photos.insertAdjacentHTML("beforeend", photoRow(image));
        dirty = true;
        showCover();
      }
      setStatus(status, "Fotos enviadas. Salve a peça para aplicar.");
    } catch (error) {
      setStatus(status, error.message, true);
    } finally {
      uploading = false;
      save.disabled = false;
      input.disabled = false;
    }
  });
  editor.addEventListener("submit", async event => {
    event.preventDefault();
    if (uploading || save.disabled) return;
    save.disabled = true;
    setStatus(status, "Salvando peça…");
    try {
      const input = {
        version, name: fields.name.value,
        category: customCategory() ? fields.customCategory.value : fields.category.value, description: fields.description.value,
        price: cents(fields.price.value), sale: cents(fields.sale.value, true), active: fields.active.checked,
        images: getPhotos(),
        variants: inventory.variants()
      };
      await api(`pecas/${piece.id}`, { method: "PUT", body: input });
      clearDraft();
      location.assign(catalogUrl + "?salva=1");
    } catch (error) {
      setStatus(status, error.message, true);
    } finally {
      save.disabled = false;
    }
  });
}

function orderCard(order) {
  const names = order.items.map(item => item.name);
  const text = names.slice(0, 2).join(" · ") + (names.length > 2 ? ` +${names.length - 2}` : "");
  const tone = order.status === "confirmado" ? "" : order.status === "cancelado" ? "danger" : "warn";
  return `<details class="order" data-order="${order.id}">
    <summary><span class="order-header">
      <strong>#${order.id.slice(0, 8).toUpperCase()}</strong>
      <span class="badge ${tone}">${escape(states[order.status])}</span>
      <span>${money(order.total)}</span>
      <span class="secondary">${dates.format(new Date(order.createdAt))}</span>
    </span><div class="secondary">${escape(text)} · ${escape(order.payment)}</div></summary>
    <div class="order-inner">
      <p>${escape(order.payment)} · ${order.installments}x</p>
      <ul class="order-items">${order.items.map(item => `<li>${item.qty} × <a href="/produto?item=${escape(item.id)}" target="_blank" rel="noopener">${escape(item.name)}</a> · ${escape(item.color)} · ${escape(item.size)}</li>`).join("")}</ul>
      <label>Status do pedido<select data-order-status>${Object.entries(states).map(([key, label]) =>
        `<option value="${key}" ${key === order.status ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    </div>
  </details>`;
}

const formatDay = day => shortDate.format(new Date(day + "T00:00:00Z"));
function chart(trend, period) {
  const weekly = trend.length > 40;
  const buckets = weekly ? trend.filter((_, index) => index % 7 === 0).map((day, index) => {
    const days = trend.slice(index * 7, index * 7 + 7);
    return { day: day.day, through: days.at(-1).day, total: days.reduce((sum, item) => sum + item.total, 0) };
  }) : trend;
  const start = trend[0].day;
  const end = trend.at(-1).day;
  const max = Math.max(...buckets.map(item => item.total));
  return `<section class="card chart-card" aria-labelledby="chart-title">
    <div class="section-heading"><div><h2 id="chart-title">Encaminhamentos ao WhatsApp</h2>
      <p class="secondary">${period === "all" ? "Últimos 30 dias" : `${formatDay(start)} a ${formatDay(end)}`} · ${weekly ? "Por semana" : "Por dia"}</p></div></div>
    ${max ? `<div class="chart" role="list" aria-label="Encaminhamentos por data" style="grid-template-columns:repeat(${buckets.length},minmax(0,1fr))">${buckets.map(item => {
      const label = `${formatDay(item.day)}${item.through ? ` a ${formatDay(item.through)}` : ""}, ${item.total} ${item.total === 1 ? "encaminhamento" : "encaminhamentos"}`;
      return `<div class="chart-bar ${item.total ? "" : "zero"}" role="listitem" aria-label="${escape(label)}" title="${escape(label)}" style="height:${Math.round(item.total * 100 / max)}%"></div>`;
    }).join("")}</div>
    <div class="chart-axis" aria-hidden="true"><span>${formatDay(start)}</span><span>${formatDay(end)}</span></div>`
      : '<p class="empty">Nenhum pedido encaminhado neste período.</p>'}
  </section>`;
}

async function showOrders() {
  main.innerHTML = `<header class="page-heading">
    <div><h1>Pedidos</h1><p class="secondary">Acompanhe os pedidos encaminhados ao WhatsApp e marque as vendas confirmadas na conversa.</p></div>
    <button class="button soft" type="button" id="refresh-orders">Atualizar pedidos</button>
  </header>
  <div class="toolbar single"><label>Período<select id="order-period">
    <option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option>
    <option value="90">Últimos 90 dias</option><option value="all" selected>Todo o histórico</option>
  </select></label></div>
  <div id="order-overview"></div>
  <section class="card" aria-labelledby="history-title">
    <div class="section-heading"><h2 id="history-title">Histórico</h2>
      <label>Status<select id="order-filter"><option value="">Todos os pedidos</option>${Object.entries(states).map(([key, label]) =>
        `<option value="${key}">${label}</option>`).join("")}</select></label>
    </div>
    <div id="orders" class="list"></div>
    <div id="pager" class="pager"></div>
    <p id="orders-message" role="status" class="message" hidden></p>
  </section>`;
  const overview = main.querySelector("#order-overview");
  const list = main.querySelector("#orders");
  const pager = main.querySelector("#pager");
  const status = main.querySelector("#orders-message");
  const period = main.querySelector("#order-period");
  const filter = main.querySelector("#order-filter");
  let page = 0;
  let revision = 0;
  async function refresh() {
    const request = ++revision;
    const range = period.value;
    const data = await api("pedidos?" + new URLSearchParams({ page, status: filter.value, period: range }));
    if (request !== revision) return;
    if (page > 0 && !data.orders.length) { page -= 1; await refresh(); return; }
    const openOrders = new Set([...list.querySelectorAll("details[open]")].map(row => row.dataset.order));
    const metrics = [
      ["Encaminhamentos", data.metrics.total], ["Navegadores únicos", data.metrics.browsers],
      ["Vendas confirmadas", data.metrics.confirmed], ["Cancelados", data.metrics.cancelled]
    ];
    overview.innerHTML = `<section class="metrics" aria-label="Indicadores do período">${metrics.map(([label, value]) =>
      `<article><span class="secondary">${label}</span><strong class="metric-value">${value}</strong></article>`).join("")}</section>
      ${chart(data.trend, range)}`;
    list.innerHTML = data.orders.length ? data.orders.map(orderCard).join("") : '<p class="empty">Nenhum pedido encontrado.</p>';
    list.querySelectorAll("details").forEach(row => { row.open = openOrders.has(row.dataset.order); });
    pager.hidden = page === 0 && !data.more;
    pager.innerHTML = `<button type="button" class="button soft" data-page="-1" ${page ? "" : "disabled"}>Anterior</button>
      <span class="secondary">Página ${page + 1}</span><button type="button" class="button soft" data-page="1" ${data.more ? "" : "disabled"}>Próxima</button>`;
  }
  const report = error => setStatus(status, error.message, true);
  for (const field of [period, filter]) {
    field.addEventListener("change", () => { page = 0; setStatus(status, ""); refresh().catch(report); });
  }
  main.querySelector("#refresh-orders").addEventListener("click", () => refresh().catch(report));
  pager.addEventListener("click", event => {
    const button = event.target.closest("[data-page]");
    if (button) { page += Number(button.dataset.page); refresh().catch(report); }
  });
  list.addEventListener("change", async event => {
    const field = event.target;
    if (!field.matches("[data-order-status]")) return;
    const order = field.closest("[data-order]");
    field.disabled = true;
    try {
      await api(`pedidos/${order.dataset.order}`, { method: "PATCH", body: { status: field.value } });
      await refresh();
      setStatus(status, "Status atualizado.");
    } catch (error) {
      report(error);
    } finally {
      field.disabled = false;
    }
  });
  await refresh();
}

async function showStore() {
  let published = await api("loja");
  const draft = readDraft("loja");
  const value = { ...published, ...draft };
  let banner = value.banner;
  main.innerHTML = `<header class="page-heading">
    <div><h1>Loja</h1><p class="secondary">Personalize a vitrine e gerencie os contatos e o acesso ao painel.</p></div>
    <a class="button soft" href="/" target="_blank" rel="noopener">Ver vitrine</a>
    </header>
    ${draft ? '<div class="draft-banner"><p>Rascunho recuperado nesta aba.</p><button class="quiet" type="button" id="discard-store-draft">Descartar rascunho</button></div>' : ""}
  <form id="store-form">
    <div class="store-grid">
      <section class="card settings-card">
        <div><h2>Textos da vitrine</h2><p class="secondary">O que aparece na página inicial da loja.</p></div>
        <label>Chamada principal<textarea name="headline" rows="2" maxlength="105" required>${escape(value.headline)}</textarea></label>
        <label>Texto da campanha<textarea name="intro" rows="2" maxlength="250" required>${escape(value.intro)}</textarea></label>
        <label>Sobre a Move<textarea name="about" rows="3" maxlength="1200" required>${escape(value.about)}</textarea></label>
      </section>
      <section class="card settings-card">
        <div><h2>Imagem da campanha</h2><p class="secondary">Prefira uma foto horizontal para o banner.</p></div>
        <img class="settings-preview" src="${escape(value.banner)}" alt="Prévia do banner">
        <div><label class="button soft upload-button">Trocar imagem<input id="banner-upload" type="file" accept="image/jpeg,image/png,image/webp,image/avif"></label></div>
      </section>
      <section class="card settings-card span-grid">
        <h2>Contatos</h2>
        <div class="editor-grid">
          <label>WhatsApp<input name="whatsapp" value="${escape(value.whatsapp)}" inputmode="numeric" required><span class="secondary">Use país e DDD, só com números.</span></label>
          <label>Instagram<input name="instagram" value="${escape(value.instagram)}" required><span class="secondary">Informe o usuário sem @.</span></label>
        </div>
      </section>
    </div>
    <div class="card editor-footer store-footer">
      <p id="store-status" class="message" role="status" hidden></p>
      <div class="footer-actions span-grid"><button class="button" type="submit">Salvar vitrine e contatos</button></div>
    </div>
  </form>
  <section class="card settings-card">
    <div><h2>Acesso ao painel</h2><p class="secondary">Quem tiver o link secreto pode editar a loja. Ao gerar um novo, você revoga o anterior e encerra as outras sessões.</p></div>
    <div><button class="button soft" type="button" id="rotate-link">Gerar novo link secreto</button></div>
    <div class="invite-output" id="invite-output" hidden></div><p id="invite-message" class="message" role="status" hidden></p>
  </section>`;
  const form = main.querySelector("#store-form");
  const status = main.querySelector("#store-status");
  const save = form.querySelector('button[type="submit"]');
  const imageInput = main.querySelector("#banner-upload");
  const storeValues = () => ({ ...Object.fromEntries(new FormData(form)), banner });
  const clearDraft = trackDraft("loja", () => Object.fromEntries(
    Object.entries(storeValues()).filter(([key, field]) => published[key] !== field)
  ));
  main.querySelector("#discard-store-draft")?.addEventListener("click", () => {
    if (!window.confirm("Descartar o rascunho desta aba?")) return;
    clearDraft();
    location.reload();
  });
  form.addEventListener("input", event => { if (event.target !== imageInput) dirty = true; });
  imageInput.addEventListener("change", async () => {
    const file = imageInput.files[0];
    if (!file) return;
    save.disabled = true;
    imageInput.disabled = true;
    setStatus(status, "Enviando imagem…");
    try {
      banner = (await upload(file)).url;
      form.querySelector("img").src = banner;
      dirty = true;
      setStatus(status, "Imagem pronta. Salve para atualizar a vitrine.");
    } catch (error) {
      setStatus(status, error.message, true);
    } finally {
      imageInput.disabled = false;
      save.disabled = false;
      imageInput.value = "";
    }
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    setStatus(status, "Salvando…");
    try {
      published = await api("loja", { method: "PUT", body: storeValues() });
      clearDraft();
      setStatus(status, "Vitrine e contatos atualizados.");
    } catch (error) {
      setStatus(status, error.message, true);
    } finally {
      save.disabled = false;
    }
  });
  main.querySelector("#rotate-link").addEventListener("click", async event => {
    if (!window.confirm("Gerar um novo link e revogar o link anterior?")) return;
    const button = event.currentTarget;
    button.disabled = true;
    const status = main.querySelector("#invite-message");
    try {
      const { link } = await api("novo-link", { method: "POST" });
      const output = main.querySelector("#invite-output");
      output.hidden = false;
      output.innerHTML = '<input aria-label="Novo link secreto" readonly><button type="button" class="button soft">Copiar link</button>';
      const input = output.querySelector("input");
      input.value = link;
      output.querySelector("button").addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(link); setStatus(status, "Link copiado."); }
        catch { input.select(); setStatus(status, "Selecione e copie o link."); }
      });
      setStatus(status, "Novo link gerado. Guarde este endereço.");
    } catch (error) {
      setStatus(status, error.message, true);
    } finally {
      button.disabled = false;
    }
  });
}

const view = newPiece || editorPath ? showEditor : { catalog: showCatalog, orders: showOrders, store: showStore }[currentView];
view().catch(error => {
  main.innerHTML = `<h1>Painel AMOVE</h1><p class="message" role="status" data-error>${escape(error.message)}</p><a class="back" href="/painel">Voltar para peças</a>`;
});
