"use strict";

const main = document.querySelector("#admin-main");
const dialog = document.querySelector("#editor");
const editor = document.querySelector("#product-editor");
const photos = document.querySelector("#photos");
const variants = document.querySelector("#variants");
const editorStatus = document.querySelector("#editor-status");
const states = { encaminhado: "Encaminhado", confirmado: "Venda confirmada", cancelado: "Cancelado" };
const formatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const dates = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const money = cents => formatter.format(cents / 100);
const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
let catalog = [];
let editing;
let uploads = false;
let storeBanner = "";
let orderPage = 0;
let orderFilter = "";
let restoring;

function setStatus(target, text, error = false) {
  target.textContent = text;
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

const currentView = location.pathname.endsWith("/pedidos") ? "orders" : location.pathname.endsWith("/loja") ? "store" : "catalog";
document.querySelector(`[data-view="${currentView}"]`).setAttribute("aria-current", "page");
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
  const text = piece.active ? (stock ? "Publicada" : "Publicada · esgotada") : "Oculta";
  return `<article class="piece">
    ${piece.images[0] ? `<img src="${escape(piece.images[0].url)}" alt="">` : '<div class="piece-placeholder"></div>'}
    <div><h2>${name}</h2><p class="secondary">${escape(piece.category)} · ${money(piece.sale ?? piece.price)} · ${stock} em estoque · ${text}${piece.demo ? " · exemplo" : ""}</p></div>
    <div class="row-actions">
      <button class="button soft" data-edit="${piece.id}" aria-label="Editar ${name}" type="button">Editar</button>
      <button class="quiet" data-toggle="${piece.id}" aria-label="${piece.active ? "Ocultar" : "Publicar"} ${name}" type="button">${piece.active ? "Ocultar" : "Publicar"}</button>
    </div>
  </article>`;
}

async function showCatalog() {
  main.innerHTML = `<header class="page-heading"><div><h1>Peças</h1><p class="secondary">Gerencie catálogo, preços e disponibilidade.</p></div><button class="button" type="button" id="new-piece">Nova peça</button></header>
    <div class="toolbar"><input id="piece-search" aria-label="Buscar peças" type="search" placeholder="Buscar por nome ou categoria">
    <select id="piece-filter" aria-label="Filtrar peças"><option value="">Todas</option><option value="active">Publicadas</option><option value="hidden">Ocultas</option><option value="sold">Esgotadas</option><option value="sale">Em promoção</option></select></div>
    <p id="catalog-message" class="message" role="status"></p><div id="pieces" class="list"></div>`;
  const list = main.querySelector("#pieces");
  const search = main.querySelector("#piece-search");
  const filter = main.querySelector("#piece-filter");
  function paint() {
    const term = search.value.toLocaleLowerCase("pt-BR").trim();
    const mode = filter.value;
    const filtered = catalog.filter(piece => {
      if (!`${piece.name} ${piece.category}`.toLocaleLowerCase("pt-BR").includes(term)) return false;
      if (mode === "active") return piece.active;
      if (mode === "hidden") return !piece.active;
      if (mode === "sold") return piece.variants.every(variant => variant.stock === 0);
      if (mode === "sale") return piece.sale !== null;
      return true;
    });
    list.innerHTML = filtered.length ? filtered.map(pieceCard).join("") : '<p class="empty">Nenhuma peça encontrada.</p>';
  }
  restoring = paint;
  search.addEventListener("input", paint);
  filter.addEventListener("change", paint);
  main.querySelector("#new-piece").addEventListener("click", () => openEditor());
  list.addEventListener("click", async event => {
    const button = event.target.closest("button");
    if (!button) return;
    const piece = catalog.find(item => item.id === (button.dataset.edit ?? button.dataset.toggle));
    if (!piece) return;
    if (button.dataset.edit) { openEditor(piece); return; }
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
  catalog = await api("catalogo");
  paint();
}

function photoRow(photo) {
  return `<div class="photo-row" data-url="${escape(photo.url)}">
    <img src="${escape(photo.url)}" alt="Foto da peça">
    <label>Legenda<input class="photo-label" value="${escape(photo.label)}" maxlength="55"></label>
    <label>Cor da foto<input class="photo-color" value="${escape(photo.color)}" placeholder="Todas" maxlength="35"></label>
    <div><button class="quiet" type="button" data-cover>Usar como capa</button>
    <button class="quiet" type="button" data-remove-row>Remover</button></div>
  </div>`;
}
function variantRow(item) {
  return `<div class="variant-row">
    <label>Cor<input class="variant-color" value="${escape(item.color)}" placeholder="Cacau" maxlength="35" required></label>
    <label>Tom<input class="variant-swatch" type="color" value="${escape(item.swatch ?? "#806352")}" aria-label="Cor da amostra"></label>
    <label>Tamanho<input class="variant-size" value="${escape(item.size)}" placeholder="M" maxlength="16" required></label>
    <label>Estoque<input class="variant-stock" type="number" min="0" max="99999" value="${item.stock}" required></label>
    <button class="quiet" type="button" data-remove-row>Remover</button>
  </div>`;
}
function openEditor(piece) {
  editing = piece ?? { id: crypto.randomUUID(), version: 0, name: "", category: "", price: null,
    sale: null, description: "", active: false, images: [], variants: [] };
  document.querySelector("#editor-title").textContent = piece ? "Editar peça" : "Nova peça";
  editor.reset();
  const fields = editor.elements;
  fields.name.value = editing.name;
  fields.category.value = editing.category;
  fields.description.value = editing.description;
  fields.price.value = editing.price === null ? "" : (editing.price / 100).toFixed(2).replace(".", ",");
  fields.sale.value = editing.sale === null ? "" : (editing.sale / 100).toFixed(2).replace(".", ",");
  fields.active.checked = editing.active;
  photos.innerHTML = editing.images.map(photoRow).join("");
  variants.innerHTML = editing.variants.map(item => variantRow({ ...item, swatch: item.swatch ?? editing.swatch })).join("");
  editor.querySelector("datalist").innerHTML = [...new Set(catalog.map(item => item.category))]
    .map(category => `<option value="${escape(category)}"></option>`).join("");
  setStatus(editorStatus, "");
  dialog.showModal();
}

document.querySelector("#close-editor").addEventListener("click", () => dialog.close());
document.querySelector("#add-variant").addEventListener("click", () => {
  variants.insertAdjacentHTML("beforeend", variantRow({ color: "", size: "", stock: 0 }));
  variants.lastElementChild.querySelector("input").focus();
});
editor.addEventListener("click", event => {
  const trigger = event.target.closest("button");
  if (trigger?.hasAttribute("data-remove-row")) trigger.closest(".photo-row, .variant-row").remove();
  if (trigger?.hasAttribute("data-cover")) {
    photos.prepend(trigger.closest(".photo-row"));
    setStatus(editorStatus, "Capa atualizada. Salve para aplicar.");
  }
});
async function upload(file) {
  const body = new FormData();
  body.set("image", file);
  return api("fotos", { method: "POST", body });
}
document.querySelector("#product-uploads").addEventListener("change", async event => {
  if (uploads) return;
  const input = event.target;
  const files = [...input.files];
  input.value = "";
  if (!files.length) return;
  if (photos.children.length + files.length > 8) {
    setStatus(editorStatus, "Cada peça pode ter até 8 fotos.", true);
    return;
  }
  uploads = true;
  const activeEditor = editing;
  const save = editor.querySelector('button[type="submit"]');
  save.disabled = true;
  try {
    for (const [index, file] of files.entries()) {
      setStatus(editorStatus, `Enviando foto ${index + 1} de ${files.length}…`);
      const photo = await upload(file);
      if (editing === activeEditor) photos.insertAdjacentHTML("beforeend", photoRow(photo));
    }
    if (editing === activeEditor) setStatus(editorStatus, "Fotos enviadas. Salve a peça para publicar.");
  } catch (error) {
    setStatus(editorStatus, error.message, true);
  } finally {
    uploads = false;
    save.disabled = false;
  }
});
editor.addEventListener("submit", async event => {
  event.preventDefault();
  if (uploads) return;
  const button = editor.querySelector('button[type="submit"]');
  button.disabled = true;
  const fields = editor.elements;
  try {
    const input = {
      version: editing.version, name: fields.name.value, category: fields.category.value, description: fields.description.value,
      price: cents(fields.price.value), sale: cents(fields.sale.value, true), active: fields.active.checked,
      images: [...photos.children].map(row => ({ url: row.dataset.url, label: row.querySelector(".photo-label").value,
        color: row.querySelector(".photo-color").value })),
      variants: [...variants.children].map(row => ({ color: row.querySelector(".variant-color").value,
        swatch: row.querySelector(".variant-swatch").value, size: row.querySelector(".variant-size").value,
        stock: row.querySelector(".variant-stock").valueAsNumber }))
    };
    const saved = await api(`pecas/${editing.id}`, { method: "PUT", body: input });
    const existing = catalog.some(item => item.id === saved.id);
    catalog = existing ? catalog.map(item => item.id === saved.id ? saved : item) : [saved, ...catalog];
    restoring();
    dialog.close();
    setStatus(main.querySelector("#catalog-message"), "Peça salva.");
  } catch (error) {
    setStatus(editorStatus, error.message, true);
  } finally {
    button.disabled = false;
  }
});

function orderCard(order) {
  return `<details class="order" data-order="${order.id}">
    <summary><span class="order-summary"><strong>#${order.id.slice(0, 8).toUpperCase()}</strong> · ${dates.format(new Date(order.createdAt))}
      · ${escape(states[order.status])} · ${money(order.total)}</span></summary>
    <div class="order-inner">
      <p>${escape(order.payment)} · ${order.installments}x</p>
      <ul class="order-items">${order.items.map(item => `<li>${item.qty} × <a href="/produto?item=${escape(item.id)}" target="_blank" rel="noopener">${escape(item.name)}</a> · ${escape(item.color)} · ${escape(item.size)}</li>`).join("")}</ul>
      <label>Status<select data-order-status>${Object.entries(states).map(([key, label]) =>
        `<option value="${key}" ${key === order.status ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    </div>
  </details>`;
}
async function showOrders() {
  const data = await api("pedidos?" + new URLSearchParams({ page: orderPage, status: orderFilter }));
  const openOrders = new Set([...main.querySelectorAll("details[open]")].map(row => row.dataset.order));
  const metrics = [
    ["Encaminhamentos", data.metrics.total], ["Navegadores únicos", data.metrics.browsers],
    ["Vendas confirmadas", data.metrics.confirmed], ["Cancelados", data.metrics.cancelled]
  ];
  main.innerHTML = `<header class="page-heading"><div><h1>Pedidos</h1><p class="secondary">A loja registra o encaminhamento. Confirme a venda após conferir a conversa no WhatsApp.</p></div><button class="button soft" type="button" id="refresh-orders">Atualizar</button></header>
    <section class="metrics" aria-label="Indicadores">${metrics.map(([label, value]) =>
      `<article class="metric"><span class="secondary">${label}</span><strong>${value}</strong></article>`).join("")}</section>
    <div class="toolbar"><select id="order-filter" aria-label="Filtrar por status"><option value="">Todos os pedidos</option>${Object.entries(states).map(([key, label]) =>
      `<option value="${key}" ${key === orderFilter ? "selected" : ""}>${label}</option>`).join("")}</select></div>
    <div class="list">${data.orders.length ? data.orders.map(orderCard).join("") : '<p class="empty">Nenhum pedido neste filtro.</p>'}</div>
    <div class="pager"><button class="button soft" data-page="-1" ${orderPage === 0 ? "disabled" : ""}>Anterior</button>
    <button class="button soft" data-page="1" ${data.more ? "" : "disabled"}>Próxima</button></div>
    <p id="orders-message" role="status" class="message"></p>`;
  main.querySelectorAll("details").forEach(row => { row.open = openOrders.has(row.dataset.order); });
}
function orderError(error) {
  const status = main.querySelector("#orders-message");
  if (status) setStatus(status, error.message, true);
}
main.addEventListener("change", async event => {
  const field = event.target;
  try {
    if (field.id === "order-filter") {
      orderFilter = field.value;
      orderPage = 0;
      await showOrders();
    } else if (field.hasAttribute("data-order-status")) {
      const order = field.closest("[data-order]");
      field.disabled = true;
      try {
        await api(`pedidos/${order.dataset.order}`, { method: "PATCH", body: { status: field.value } });
      } finally {
        field.disabled = false;
      }
      await showOrders();
      setStatus(main.querySelector("#orders-message"), "Status atualizado.");
    }
  } catch (error) { orderError(error); }
});
main.addEventListener("click", async event => {
  const button = event.target.closest("#refresh-orders, [data-page]");
  if (!button) return;
  if (button.dataset.page) orderPage += Number(button.dataset.page);
  try { await showOrders(); } catch (error) { orderError(error); }
});

async function showStore() {
  const value = await api("loja");
  storeBanner = value.banner;
  main.innerHTML = `<header class="page-heading"><div><h1>Loja</h1><p class="secondary">Edite a vitrine e os canais de contato.</p></div></header>
    <section class="settings-card">
      <h2>Vitrine</h2>
      <form id="store-form">
        <label>Chamada principal<textarea name="headline" rows="2" maxlength="105" required>${escape(value.headline)}</textarea></label>
        <label>Texto da campanha<input name="intro" value="${escape(value.intro)}" maxlength="250" required></label>
        <label>Sobre a Move<textarea name="about" rows="3" maxlength="1200" required>${escape(value.about)}</textarea></label>
        <img class="settings-preview" src="${escape(value.banner)}" alt="Imagem da campanha">
        <label>Trocar imagem da campanha<input id="banner-upload" type="file" accept="image/jpeg,image/png,image/webp,image/avif"></label>
        <label>WhatsApp com país e DDD<input name="whatsapp" value="${escape(value.whatsapp)}" inputmode="numeric" required></label>
        <label>Usuário do Instagram<input name="instagram" value="${escape(value.instagram)}" required></label>
        <button class="button" type="submit">Salvar vitrine</button>
        <p id="store-status" class="message" role="status"></p>
      </form>
    </section>
    <section class="settings-card">
      <h2>Acesso ao painel</h2>
      <p class="secondary">Quem tiver o link secreto poderá editar a loja. Um novo link revoga o anterior e encerra as outras sessões. Guarde o novo endereço ao gerar.</p>
      <button class="button soft" type="button" id="rotate-link">Gerar novo link secreto</button>
      <div class="invite-output" id="invite-output"></div><p id="invite-message" class="message" role="status"></p>
    </section>`;
  const form = main.querySelector("#store-form");
  const status = main.querySelector("#store-status");
  const save = form.querySelector('button[type="submit"]');
  main.querySelector("#banner-upload").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    save.disabled = true;
    setStatus(status, "Enviando imagem…");
    try {
      storeBanner = (await upload(file)).url;
      form.querySelector("img").src = storeBanner;
      setStatus(status, "Imagem enviada. Salve para aplicar.");
    } catch (error) {
      setStatus(status, error.message, true);
    } finally {
      save.disabled = false;
    }
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    try {
      const body = Object.fromEntries(new FormData(form));
      await api("loja", { method: "PUT", body: { ...body, banner: storeBanner } });
      setStatus(status, "Vitrine atualizada.");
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
const views = { catalog: showCatalog, orders: showOrders, store: showStore };
views[currentView]().catch(error => {
  main.innerHTML = `<h1>Painel AMOVE</h1><p class="message" role="status" data-error>${escape(error.message)}</p>`;
});
