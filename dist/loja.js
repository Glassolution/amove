"use strict";

const products = [
  {
    id: "legging-cacau", name: "Legging Essencial", category: "Leggings", color: "Cacau",
    swatch: "#593b2c", price: 16990, sizes: ["PP", "P", "M", "G", "GG"],
    description: "Legging de cintura alta em marrom cacau. Combine com um top do mesmo tom para um look monocromático."
  },
  {
    id: "top-areia", name: "Top Aura", category: "Tops", color: "Areia",
    swatch: "#ceb398", price: 9990, sizes: ["PP", "P", "M", "G"],
    description: "Top esportivo com decote quadrado e alças largas em tom areia."
  },
  {
    id: "short-oliva", name: "Short Movimento", category: "Shorts", color: "Oliva",
    swatch: "#51533a", price: 11990, sizes: ["P", "M", "G", "GG"],
    description: "Short ciclista de cintura alta em verde-oliva. Use com um top esportivo ou uma camiseta ampla."
  },
  {
    id: "conjunto-preto", name: "Conjunto Studio", category: "Conjuntos", color: "Preto",
    swatch: "#292626", price: 23990, sizes: ["PP", "P", "M", "G", "GG"],
    description: "Conjunto preto com top de decote redondo e legging de cintura alta."
  }
];

const byId = new Map(products.map(product => [product.id, product]));
const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const money = cents => currency.format(cents / 100);
const icon = name => `<svg class="icon" aria-hidden="true"><use href="#${name}"/></svg>`;
const photo = product => `assets/${product.id}.webp`;
const normalize = text => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

function getSaved(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The active session still works when browser storage is disabled.
  }
}

let category = "Todos";
let cart = getSaved("amove.cart").filter(item =>
  item && byId.get(item.id)?.sizes.includes(item.size) && Number.isSafeInteger(item.qty) && item.qty > 0 && item.qty <= 99
);
const favorites = new Set(getSaved("amove.favorites").filter(id => byId.has(id)));
const catalog = document.querySelector("#catalog");
const sort = document.querySelector("#sort");
const drawer = document.querySelector("#drawer");
const body = document.querySelector("#drawer-body");
const panelTitle = document.querySelector("#panel-title");
const closeButton = drawer.querySelector("[data-close]");
const titles = { menu: "Menu", search: "Buscar produtos", favorites: "Favoritos", cart: "Sua sacola", checkout: "Revisar sacola" };
let panel = "";
let trigger;

function announce(message) {
  document.querySelector("#announcement").textContent = message;
}

function updateCount() {
  const count = cart.reduce((total, item) => total + item.qty, 0);
  document.querySelector("#bag-count").textContent = count;
  document.querySelector(".bag-button").setAttribute("aria-label", `Sacola, ${count} ${count === 1 ? "item" : "itens"}`);
}

function favoriteButton(product) {
  const pressed = favorites.has(product.id);
  return `<button class="icon-button favorite" aria-label="${pressed ? "Remover dos favoritos" : "Adicionar aos favoritos"}: ${product.name}" aria-pressed="${pressed}" data-favorite="${product.id}">${icon("heart")}</button>`;
}

function renderCatalog() {
  const visible = products.filter(product => category === "Todos" || category === product.category);
  if (sort.value === "ascending") visible.sort((a, b) => a.price - b.price);
  if (sort.value === "descending") visible.sort((a, b) => b.price - a.price);
  document.querySelector("#catalog-count").textContent = `${visible.length} ${visible.length === 1 ? "produto" : "produtos"}`;
  catalog.innerHTML = visible.map(product => `
    <article class="product">
      <div class="product-image">
        <button class="product-photo" data-product="${product.id}" aria-label="Ver ${product.name}">
          <img src="${photo(product)}" alt="${product.name} na cor ${product.color}" width="621" height="621" loading="lazy">
        </button>
        ${favoriteButton(product)}
        <button class="icon-button quick-buy" data-product="${product.id}" aria-label="Escolher tamanho de ${product.name}">${icon("plus")}</button>
      </div>
      <div class="product-info">
        <h3><button data-product="${product.id}">${product.name}</button></h3>
        <p><span class="swatch" style="background:${product.swatch}" aria-hidden="true"></span> ${product.color}</p>
        <p class="price">${money(product.price)}</p>
      </div>
    </article>`).join("");
}

function resultItem(product, details, action = "") {
  return `<article class="result">
    <button class="result-photo" data-product="${product.id}" aria-label="Ver ${product.name}"><img src="${photo(product)}" alt=""></button>
    <div class="result-details">
      <button data-product="${product.id}">${product.name}</button>
      ${details}
    </div>
    ${action}
  </article>`;
}

function renderSearch(term) {
  const query = normalize(term);
  const results = products.filter(product =>
    normalize(`${product.name} ${product.category} ${product.color}`).includes(query)
  );
  body.querySelector("#search-results").innerHTML = results.length
    ? results.map(product => resultItem(product, `<p>${product.color} · ${money(product.price)}</p>`)).join("")
    : "<p>Nenhum produto encontrado.</p>";
}

function renderCart(review) {
  if (!cart.length) {
    body.innerHTML = `<p class="panel-text">Sua sacola está vazia.</p><a href="#colecao" class="button button-dark" data-category="Todos">Explorar coleção</a>`;
    return;
  }
  const items = cart.map((item, index) => {
    const product = byId.get(item.id);
    const quantity = review ? `<p>Quantidade ${item.qty}</p>` : `<div class="qty">
      <button class="icon-button" data-quantity="${index}" data-step="-1" aria-label="Diminuir quantidade de ${product.name} tamanho ${item.size}">${icon("minus")}</button>
      <span>${item.qty}</span>
      <button class="icon-button" data-quantity="${index}" data-step="1" aria-label="Aumentar quantidade de ${product.name} tamanho ${item.size}" ${item.qty >= 99 ? "disabled" : ""}>${icon("plus")}</button>
      <button class="remove" data-remove="${index}" aria-label="Remover ${product.name} tamanho ${item.size}">Remover</button>
    </div>`;
    return resultItem(product, `<p>${product.color} · ${item.size} · ${money(product.price * item.qty)}</p>${quantity}`);
  });
  const subtotal = cart.reduce((total, item) => total + byId.get(item.id).price * item.qty, 0);
  const followup = review
    ? `<p class="checkout-note">Esta é uma vitrine demonstrativa. O envio de pedidos e o pagamento ainda não estão disponíveis.</p>
       <button class="button button-dark full" data-panel="cart">Voltar à sacola</button>`
    : `<button class="button button-dark full" data-panel="checkout">Revisar sacola</button>`;
  body.innerHTML = `${items.join("")}<div class="total"><span>Subtotal</span><span>${money(subtotal)}</span></div>${followup}`;
}

function openPanel(name, source, product) {
  if (!drawer.open) trigger = source;
  panel = name;
  panelTitle.textContent = product?.name ?? titles[name];
  switch (name) {
    case "search":
      body.innerHTML = `<label for="search-box">Nome, categoria ou cor</label>
        <input class="search-input" id="search-box" type="search" placeholder="Ex. legging ou cacau" autocomplete="off">
        <div id="search-results" aria-live="polite"></div>`;
      renderSearch("");
      break;
    case "favorites":
      body.innerHTML = favorites.size
        ? [...favorites].map(id => {
          const item = byId.get(id);
          return resultItem(item, `<p>${item.color} · ${money(item.price)}</p>`, favoriteButton(item));
        }).join("")
        : `<p class="panel-text">Você ainda não salvou nenhuma peça.</p>
           <a href="#colecao" class="button button-dark" data-category="Todos">Explorar coleção</a>`;
      break;
    case "cart":
    case "checkout":
      renderCart(name === "checkout");
      break;
    case "product":
      body.innerHTML = `<img class="product-detail-photo" src="${photo(product)}" alt="${product.name} na cor ${product.color}">
        <p class="detail-price">${money(product.price)} · ${product.color}</p>
        <p>${product.description}</p>
        <form id="add-form" data-id="${product.id}">
          <fieldset class="sizes">
            <legend>Escolha o tamanho</legend>
            <div class="size-options">${product.sizes.map(size =>
              `<label><input class="sr-only" type="radio" name="size" value="${size}" required>${size}</label>`
            ).join("")}</div>
          </fieldset>
          <button class="button button-dark full" type="submit">Adicionar à sacola</button>
        </form>`;
      break;
    case "menu":
      body.innerHTML = `<nav class="drawer-menu" aria-label="Menu">
        <a href="#colecao" data-category="Todos">Lançamentos</a>
        ${["Leggings", "Tops", "Shorts", "Conjuntos"].map(label => `<a href="#colecao" data-category="${label}">${label}</a>`).join("")}
        <a href="#sobre" data-close>Sobre a AMOVE</a>
        <button data-panel="favorites">Favoritos</button>
      </nav>`;
      break;
  }
  if (!drawer.open) drawer.showModal();
  (name === "search" ? body.querySelector("#search-box") : closeButton).focus();
}

function updateCart(focusSelector) {
  save("amove.cart", cart);
  updateCount();
  renderCart(false);
  (body.querySelector(focusSelector) ?? body.querySelector(".button") ?? closeButton).focus();
}

sort.addEventListener("change", renderCatalog);
drawer.addEventListener("click", event => {
  if (event.target === drawer) drawer.close();
});
drawer.addEventListener("close", () => {
  panel = "";
  if (trigger?.isConnected) trigger.focus({ preventScroll: true });
});
body.addEventListener("input", event => {
  if (event.target.id === "search-box") renderSearch(event.target.value);
});

body.addEventListener("submit", event => {
  if (event.target.id !== "add-form") return;
  event.preventDefault();
  const product = byId.get(event.target.dataset.id);
  const size = new FormData(event.target).get("size");
  if (!product?.sizes.includes(size)) return;
  const item = cart.find(line => line.id === product.id && line.size === size);
  if (item && item.qty >= 99) {
    announce("A quantidade máxima deste item é 99.");
    return;
  }
  if (item) item.qty += 1;
  else cart.push({ id: product.id, size, qty: 1 });
  save("amove.cart", cart);
  updateCount();
  announce(`${product.name} adicionada à sacola.`);
  openPanel("cart");
});

document.addEventListener("click", event => {
  const action = event.target.closest("[data-panel], [data-close], [data-category], [data-product], [data-favorite], [data-quantity], [data-remove]");
  if (!action) return;
  const { category: filter, product, favorite, quantity, step, remove } = action.dataset;
  if (filter) {
    category = filter;
    document.querySelectorAll(".filter").forEach(button =>
      button.setAttribute("aria-pressed", String(button.dataset.category === category))
    );
    renderCatalog();
    if (drawer.open) drawer.close();
  } else if (action.hasAttribute("data-close")) {
    drawer.close();
  } else if (action.dataset.panel) {
    openPanel(action.dataset.panel, action);
  } else if (product) {
    openPanel("product", action, byId.get(product));
  } else if (favorite) {
    if (favorites.has(favorite)) favorites.delete(favorite);
    else favorites.add(favorite);
    save("amove.favorites", [...favorites]);
    const pressed = favorites.has(favorite);
    const name = byId.get(favorite).name;
    catalog.querySelectorAll(`[data-favorite="${favorite}"]`).forEach(button => {
      button.setAttribute("aria-pressed", String(pressed));
      button.setAttribute("aria-label", `${pressed ? "Remover dos favoritos" : "Adicionar aos favoritos"}: ${name}`);
    });
    announce(pressed ? `${name} salvo em favoritos.` : `${name} removido dos favoritos.`);
    if (panel === "favorites") openPanel("favorites");
  } else if (remove !== undefined) {
    cart.splice(Number(remove), 1);
    updateCart(`[data-remove="${remove}"]`);
  } else if (quantity !== undefined) {
    const item = cart[Number(quantity)];
    item.qty += Number(step);
    if (item.qty === 0) cart.splice(Number(quantity), 1);
    updateCart(`[data-quantity="${quantity}"][data-step="${step}"]:not(:disabled)`);
  }
});

renderCatalog();
updateCount();
