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
const paymentMethods = [
  { id: "pix", label: "Pix", installments: 1 },
  { id: "cash", label: "Dinheiro", installments: 1 },
  { id: "debit", label: "Cartão de débito", choice: "Débito", installments: 1 },
  {
    id: "credit", label: "Cartão de crédito", choice: "Crédito", installments: 10,
    terms: "As taxas do crédito seguem as condições da InfinitePay."
  }
];
const categories = ["Todos", ...new Set(products.map(product => product.category))];
const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const money = cents => currency.format(cents / 100);
const icon = name => `<svg class="icon" aria-hidden="true"><use href="assets/icones.svg#${name}"/></svg>`;
const photo = (product, suffix = "") => `assets/${product.id}${suffix}.webp`;
const productUrl = product => `produto.html?item=${product.id}`;
const normalize = text => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const params = new URLSearchParams(location.search);
const catalog = document.querySelector("#catalog");
const sort = document.querySelector("#sort");
const detail = document.querySelector("#product-detail");
const drawer = document.querySelector("#drawer");
const body = document.querySelector("#drawer-body");
const panelTitle = document.querySelector("#panel-title");
const closeButton = drawer.querySelector("[data-close]");
const whatsapp = document.querySelector('a[href^="https://wa.me/"]').href;
const titles = { menu: "Menu", search: "Buscar produtos", favorites: "Favoritos" };
const favoriteKey = "amove.favorites";

let category = categories.includes(params.get("categoria")) ? params.get("categoria") : "Todos";
let panel = "";
let trigger;

function readFavorites() {
  try {
    const value = JSON.parse(localStorage.getItem(favoriteKey));
    return new Set(Array.isArray(value) ? value.filter(id => byId.has(id)) : []);
  } catch {
    return new Set();
  }
}

const favorites = readFavorites();

function favoriteLabel(product, pressed) {
  return `${pressed ? "Remover dos favoritos" : "Adicionar aos favoritos"}: ${product.name}`;
}

function favoriteButton(product) {
  const pressed = favorites.has(product.id);
  return `<button class="icon-button favorite" aria-label="${favoriteLabel(product, pressed)}" aria-pressed="${pressed}" data-favorite="${product.id}">${icon("heart")}</button>`;
}

function renderCatalog() {
  document.querySelectorAll(".filter").forEach(button =>
    button.setAttribute("aria-pressed", String(button.dataset.category === category))
  );
  const visible = products.filter(product => category === "Todos" || category === product.category);
  if (sort.value === "ascending") visible.sort((a, b) => a.price - b.price);
  if (sort.value === "descending") visible.sort((a, b) => b.price - a.price);
  document.querySelector("#catalog-count").textContent = `${visible.length} ${visible.length === 1 ? "produto" : "produtos"}`;
  catalog.innerHTML = visible.map(product => `
    <article class="product">
      <div class="product-image">
        <a class="product-photo" href="${productUrl(product)}" aria-label="Ver ${product.name}">
          <img src="${photo(product)}" alt="${product.name} na cor ${product.color}" width="621" height="621" loading="lazy">
        </a>
        ${favoriteButton(product)}
      </div>
      <div class="product-info">
        <h3><a href="${productUrl(product)}">${product.name}</a></h3>
        <p><span class="swatch" style="background:${product.swatch}" aria-hidden="true"></span> ${product.color}</p>
        <p class="price">${money(product.price)}</p>
      </div>
    </article>`).join("");
}

function resultItem(product, action = "") {
  const url = productUrl(product);
  return `<article class="result">
    <a class="result-photo" href="${url}" aria-label="Ver ${product.name}"><img src="${photo(product)}" alt=""></a>
    <div class="result-details">
      <a href="${url}">${product.name}</a>
      <p>${product.color} · ${money(product.price)}</p>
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
    ? results.map(product => resultItem(product)).join("")
    : "<p>Nenhum produto encontrado.</p>";
}

function collectionUrl(filter) {
  return catalog ? "#colecao" : `./?categoria=${filter}#colecao`;
}

function openPanel(name, source) {
  if (!drawer.open) trigger = source;
  panel = name;
  panelTitle.textContent = titles[name];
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
          const product = byId.get(id);
          return resultItem(product, favoriteButton(product));
        }).join("")
        : `<p class="panel-text">Você ainda não salvou nenhuma peça.</p>
           <a href="${collectionUrl("Todos")}" class="button button-dark" data-category="Todos">Explorar coleção</a>`;
      break;
    case "menu":
      body.innerHTML = `<nav class="drawer-menu" aria-label="Menu">
        ${categories.map(label => `<a href="${collectionUrl(label)}" data-category="${label}">${label === "Todos" ? "Lançamentos" : label}</a>`).join("")}
        <a href="${catalog ? "" : "./"}#sobre" data-close>Sobre a Move</a>
        <button data-panel="favorites">Favoritos</button>
      </nav>`;
      break;
  }
  if (!drawer.open) drawer.showModal();
  (name === "search" ? body.querySelector("#search-box") : closeButton).focus();
}

function purchaseMessage(product, { color, size, quantity, payment, installments }) {
  const pieceLink = new URL(productUrl(product), location.href);
  return [
    "Olá! Gostaria de fazer este pedido.",
    "",
    "*Resumo do pedido AMOVE*",
    `*Peça* · ${product.name}`,
    `*Quantidade* · ${quantity}`,
    `*Cor* · ${color}`,
    `*Tamanho* · ${size}`,
    `*Pagamento* · ${payment.label}`,
    `*Parcelas* · ${installments === 1 ? "1x (à vista)" : `${installments}x`}`,
    ...(payment.terms ? [payment.terms] : []),
    "",
    "*Link da peça*",
    pieceLink.href,
    "",
    "Podem confirmar a disponibilidade e o valor final?"
  ].join("\n");
}

function renderProduct() {
  const product = byId.get(params.get("item"));
  if (!product) {
    document.title = "Produto indisponível | AMOVE";
    detail.innerHTML = `<div class="product-missing">
      <h1>Produto indisponível</h1>
      <p>Confira as outras peças da coleção.</p>
      <a class="button button-dark" href="./#colecao">Ver coleção</a>
    </div>`;
    return;
  }

  const views = [
    { label: "Frente", description: "vista de frente", suffix: "" },
    { label: "Lateral", description: "vista lateral", suffix: "-lateral" },
    { label: "Detalhe", description: "detalhe da peça", suffix: "-detalhe" }
  ];
  document.title = `${product.name} | AMOVE`;
  document.querySelector('meta[name="description"]').content = product.description;
  detail.innerHTML = `
    <nav class="breadcrumbs" aria-label="Caminho do produto">
      <a href="./#colecao">Coleção</a><span aria-hidden="true">/</span>
      <a href="${collectionUrl(product.category)}">${product.category}</a><span aria-hidden="true">/</span>
      <span aria-current="page">${product.name}</span>
    </nav>
    <div class="product-layout">
      <section class="gallery" aria-label="Fotos de ${product.name}">
        <img class="gallery-main" id="gallery-main" src="${photo(product)}"
          alt="${product.name} na cor ${product.color}, ${views[0].description}">
        <div class="gallery-thumbnails" role="group" aria-label="Escolher foto">
          ${views.map((view, index) => `<button class="thumbnail" data-view="${index}" aria-pressed="${index === 0}">
            <img src="${photo(product, view.suffix)}" alt="" width="84" height="84">
            <span>${view.label}</span>
          </button>`).join("")}
        </div>
      </section>
      <section class="product-summary" aria-labelledby="product-name">
        <p class="eyebrow"><span></span> COLEÇÃO ESSÊNCIA</p>
        <div class="product-heading">
          <h1 id="product-name">${product.name}</h1>
          ${favoriteButton(product)}
        </div>
        <p class="detail-price">${money(product.price)}</p>
        <form class="purchase-form" action="${whatsapp}" method="get" target="_blank" rel="noopener noreferrer">
          <fieldset class="product-choice">
            <legend>Cor</legend>
            <div class="choice-options">
              <label class="color-choice">
                <input class="sr-only" type="radio" name="color" value="${product.color}" required>
                <span class="swatch" style="background:${product.swatch}" aria-hidden="true"></span>
                ${product.color}
              </label>
            </div>
          </fieldset>
          <fieldset class="product-choice">
            <legend>Tamanho</legend>
            <div class="choice-options">${product.sizes.map(size =>
              `<label><input class="sr-only" type="radio" name="size" value="${size}" required>${size}</label>`
            ).join("")}</div>
          </fieldset>
          <label class="quantity-field">
            Quantidade
            <input name="quantity" type="number" min="1" step="1" value="1" required>
          </label>
          <fieldset class="product-choice payment-choice">
            <legend>Pagamento</legend>
            <div class="choice-options payment-options">
              ${paymentMethods.map(method => `<label>
                <input class="sr-only" type="radio" name="payment" value="${method.id}" required>
                ${method.choice ?? method.label}
              </label>`).join("")}
            </div>
          </fieldset>
          <fieldset class="product-choice installments-choice" aria-describedby="payment-terms" hidden disabled>
            <legend>Parcelas</legend>
            <div class="choice-options installment-options"></div>
            <p class="payment-terms" id="payment-terms"></p>
          </fieldset>
          <button class="button button-dark whatsapp-purchase" type="submit" aria-describedby="purchase-hint">
            ${icon("whatsapp")} Comprar pelo WhatsApp
          </button>
          <p class="purchase-hint" id="purchase-hint">Confirme o pedido com a AMOVE pelo WhatsApp.</p>
        </form>
        <div class="product-description">
          <h2>Sobre a peça</h2>
          <p>${product.description}</p>
          <p class="product-note">Imagens e preço ilustrativos.</p>
        </div>
      </section>
    </div>`;

  const form = detail.querySelector(".purchase-form");
  const paymentField = form.querySelector(".payment-choice");
  const installmentsField = form.querySelector(".installments-choice");
  const installmentOptions = installmentsField.querySelector(".installment-options");
  const paymentTerms = form.querySelector("#payment-terms");
  const getMethod = () => paymentMethods.find(method => method.id === form.elements.payment.value);
  paymentField.addEventListener("change", () => {
    const method = getMethod();
    const showInstallments = method.installments > 1;
    paymentTerms.textContent = method.terms ?? "";
    installmentsField.hidden = !showInstallments;
    installmentsField.disabled = !showInstallments;
    installmentOptions.innerHTML = showInstallments
      ? Array.from({ length: method.installments }, (_, index) => {
        const count = index + 1;
        return `<label>
          <input class="sr-only" type="radio" name="installments" value="${count}" required>
          ${count}x
        </label>`;
      }).join("")
      : "";
  });
  form.addEventListener("formdata", ({ formData }) => {
    const order = {
      color: formData.get("color"),
      size: formData.get("size"),
      quantity: Number(formData.get("quantity")),
      payment: getMethod(),
      installments: Number(formData.get("installments") ?? 1)
    };
    ["color", "size", "quantity", "payment", "installments"].forEach(field => formData.delete(field));
    formData.set("text", purchaseMessage(product, order));
  });
  const mainImage = detail.querySelector("#gallery-main");
  const thumbnails = detail.querySelectorAll("[data-view]");
  detail.querySelector(".gallery-thumbnails").addEventListener("click", event => {
    const selected = event.target.closest("[data-view]");
    if (!selected) return;
    const view = views[Number(selected.dataset.view)];
    mainImage.src = photo(product, view.suffix);
    mainImage.alt = `${product.name} na cor ${product.color}, ${view.description}`;
    thumbnails.forEach(button => button.setAttribute("aria-pressed", String(button === selected)));
  });
}

sort?.addEventListener("change", renderCatalog);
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

document.addEventListener("click", event => {
  const action = event.target.closest("[data-panel], [data-close], [data-category], [data-favorite]");
  if (!action) return;
  const { category: filter, favorite } = action.dataset;
  if (filter && catalog) {
    category = filter;
    renderCatalog();
    if (drawer.open) drawer.close();
  } else if (action.hasAttribute("data-close")) {
    drawer.close();
  } else if (action.dataset.panel) {
    openPanel(action.dataset.panel, action);
  } else if (favorite) {
    if (favorites.has(favorite)) favorites.delete(favorite);
    else favorites.add(favorite);
    try {
      localStorage.setItem(favoriteKey, JSON.stringify([...favorites]));
    } catch {
      // Favorites remain available in the current document.
    }
    const pressed = favorites.has(favorite);
    const product = byId.get(favorite);
    document.querySelectorAll(`[data-favorite="${favorite}"]`).forEach(button => {
      button.setAttribute("aria-pressed", String(pressed));
      button.setAttribute("aria-label", favoriteLabel(product, pressed));
    });
    document.querySelector("#announcement").textContent = pressed
      ? `${product.name} foi adicionado aos favoritos.`
      : `${product.name} foi removido dos favoritos.`;
    if (panel === "favorites") openPanel("favorites");
  }
});

if (catalog) renderCatalog();
if (detail) renderProduct();
