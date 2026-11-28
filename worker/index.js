const DEFAULTS = {
  headline: "Movimento\ncom estilo.",
  intro: "Moda fitness em tons naturais, do treino ao dia a dia.",
  banner: "/assets/campanha.webp",
  about: "A AMOVE combina tons naturais e modelagens esportivas em peças feitas para acompanhar seu ritmo.",
  whatsapp: "5591991602131",
  instagram: "amove._fit"
};
const COOKIE = "__Host-amove_admin";
const STATES = ["encaminhado", "confirmado", "cancelado"];
const INSTALLMENTS = { pix: ["Pix", 1], cash: ["Dinheiro", 1], debit: ["Cartão de débito", 1], credit: ["Cartão de crédito", 10] };
const encoder = new TextEncoder();
const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const slug = /^[a-z0-9][a-z0-9-]{0,79}$/;
const types = {
  html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8",
  svg: "image/svg+xml", webp: "image/webp", jpg: "image/jpeg", png: "image/png", avif: "image/avif"
};
const security = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://wa.me"
};

class UserError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function check(condition, message, status = 400) {
  if (!condition) throw new UserError(status, message);
}
function response(body, headers = {}, status = 200) {
  return new Response(body, { status, headers: { ...security, "Cache-Control": "no-store", ...headers } });
}
function json(data, status = 200, headers = {}) {
  return response(JSON.stringify(data), { "Content-Type": "application/json; charset=utf-8", ...headers }, status);
}
function asset(path, cache = "no-store") {
  const encoded = FILES[path];
  if (!encoded) return response("Página não encontrada.", {}, 404);
  const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
  return response(bytes, { "Content-Type": types[path.split(".").at(-1)], "Cache-Control": cache });
}
const hex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
const hash = async value => hex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
const unix = () => Math.floor(Date.now() / 1000);
async function sign(secret, value) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}
function equal(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}
async function setting(env, id) {
  const row = await env.DB.prepare("SELECT data FROM settings WHERE id = ?").bind(id).first();
  return row ? JSON.parse(row.data) : null;
}
function writeSetting(env, id, data) {
  return env.DB.prepare("INSERT INTO settings (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data")
    .bind(id, JSON.stringify(data)).run();
}
async function activeDigest(env) {
  check(/^[0-9a-f]{64}$/.test(env.AMOVE_ADMIN_KEY ?? ""), "O acesso administrativo ainda não foi configurado.", 503);
  return (await setting(env, "admin_digest")) ?? hash(env.AMOVE_ADMIN_KEY);
}
async function cookie(env, digest) {
  const expires = unix() + 7 * 24 * 3600;
  const signature = await sign(env.AMOVE_ADMIN_KEY, `${expires}.${digest}`);
  return `${COOKIE}=${expires}.${signature}; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=Strict`;
}
async function isAdmin(request, env) {
  const raw = request.headers.get("Cookie")?.split(";").map(entry => entry.trim())
    .find(entry => entry.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
  const parts = raw?.match(/^(\d+)\.([0-9a-f]{64})$/);
  if (!parts || Number(parts[1]) <= unix()) return false;
  const digest = await activeDigest(env);
  return equal(parts[2], await sign(env.AMOVE_ADMIN_KEY, `${parts[1]}.${digest}`));
}
async function storefrontPage(request, env, file) {
  const page = await asset(file).text();
  const admin = await isAdmin(request, env).catch(() => false);
  const shortcut = admin ? `<a class="icon-button admin-shortcut" href="/painel" title="Painel administrativo" aria-label="Painel administrativo">
    <svg class="icon" aria-hidden="true"><use href="/assets/icones.svg?v=admin-shortcut#settings"/></svg>
  </a>` : "";
  return response(page.replace("<!-- admin-shortcut -->", shortcut), {
    "Content-Type": types.html, "Cache-Control": "private, no-store", "Vary": "Cookie"
  });
}
function inputString(value, max, label, optional = false) {
  check(typeof value === "string", `Preencha ${label}.`);
  const valueTrimmed = value.trim();
  check((optional || valueTrimmed.length > 0) && valueTrimmed.length <= max, `Confira ${label}.`);
  return valueTrimmed;
}
function imageUrl(value) {
  check(typeof value === "string" &&
    ((value.startsWith("/assets/") && Boolean(FILES[value])) || /^\/midia\/[0-9a-f-]{36}\.(webp|jpg|png|avif)$/.test(value)),
    "Imagem inválida. Envie um arquivo pelo painel.");
  return value;
}
function integer(value, min, max, message) {
  check(Number.isSafeInteger(value) && value >= min && value <= max, message);
  return value;
}
function validateProduct(input, id) {
  check(input && typeof input === "object", "Produto inválido.");
  const name = inputString(input.name, 90, "o nome da peça");
  const category = inputString(input.category, 32, "a categoria");
  const description = inputString(input.description, 2400, "a descrição");
  const price = integer(input.price, 1, 100000000, "Informe um preço válido.");
  const sale = input.sale === null ? null : integer(input.sale, 1, price - 1, "A promoção precisa ser menor que o preço.");
  check(typeof input.active === "boolean", "Informe se a peça está publicada.");
  check(Array.isArray(input.images) && input.images.length <= 8, "Adicione até 8 imagens.");
  check(!input.active || input.images.length > 0, "Adicione uma foto antes de publicar.");
  const images = input.images.map(item => ({
    url: imageUrl(item?.url),
    label: inputString(item.label ?? "", 55, "a descrição da foto", true),
    color: inputString(item.color ?? "", 35, "a cor da foto", true)
  }));
  check(Array.isArray(input.variants) && input.variants.length <= 120, "Confira as combinações de cor e tamanho.");
  check(!input.active || input.variants.length > 0, "Adicione uma cor e um tamanho antes de publicar.");
  const variants = input.variants.map(item => ({
    color: inputString(item?.color, 35, "a cor"),
    size: inputString(item?.size, 16, "o tamanho"),
    swatch: /^#[a-f0-9]{6}$/i.test(item?.swatch) ? item.swatch : "#806352",
    stock: integer(item?.stock, 0, 99999, "O estoque deve ser um número inteiro a partir de zero.")
  }));
  const combinations = variants.map(item => JSON.stringify([item.color.toLowerCase(), item.size.toLowerCase()]));
  check(new Set(combinations).size === variants.length, "Cada combinação de cor e tamanho deve aparecer uma vez.");
  check(images.every(image => !image.color || variants.some(variant => variant.color === image.color)), "Vincule cada foto a uma cor cadastrada na peça ou deixe a foto sem cor.");
  return { id, name, category, description, price, sale, images, variants, active: input.active, demo: false };
}
async function catalog(env) {
  const { results } = await env.DB.prepare("SELECT id,data,version FROM products").all();
  const all = new Map(BASE.map(product => [product.id, product]));
  for (const row of results) all.set(row.id, { ...JSON.parse(row.data), version: row.version });
  return [...all.values()];
}
async function storefront(env) {
  return { ...DEFAULTS, ...(await setting(env, "storefront")) };
}
async function publicCatalog(env) {
  const [products, settings] = await Promise.all([catalog(env), storefront(env)]);
  return json({
    settings,
    products: products.filter(item => item.active).map(({ version, variants, ...product }) => ({
      ...product, variants: variants.map(({ stock, ...variant }) => ({ ...variant, available: stock > 0 }))
    }))
  });
}
async function saveProduct(request, env, id) {
  check(slug.test(id), "Identificador inválido.");
  const input = await request.json();
  const version = integer(input.version, 0, Number.MAX_SAFE_INTEGER, "Versão inválida.");
  const product = validateProduct(input, id);
  const serialized = JSON.stringify(product);
  const outcome = version === 0
    ? await env.DB.prepare("INSERT OR IGNORE INTO products (id,data) VALUES (?,?)").bind(id, serialized).run()
    : await env.DB.prepare("UPDATE products SET data=?, version=version+1 WHERE id=? AND version=?")
      .bind(serialized, id, version).run();
  check(outcome.meta.changes === 1, "A peça foi editada em outra aba. Atualize o painel e tente novamente.", 409);
  return json({ ...product, version: version + 1 });
}
async function saveStorefront(request, env) {
  const input = await request.json();
  const config = {
    headline: inputString(input.headline, 105, "a chamada principal"),
    intro: inputString(input.intro, 250, "o texto da campanha"),
    about: inputString(input.about, 1200, "o texto sobre a Move"),
    banner: imageUrl(input.banner),
    whatsapp: inputString(input.whatsapp, 15, "o número do WhatsApp"),
    instagram: inputString(input.instagram, 30, "o usuário do Instagram")
  };
  check(/^\d{10,15}$/.test(config.whatsapp), "Informe o telefone com país e DDD, usando só números.");
  check(/^[\w.]{1,30}$/.test(config.instagram), "Informe apenas o usuário do Instagram, sem @.");
  await writeSetting(env, "storefront", config);
  return json(config);
}
async function upload(request, env) {
  const declared = Number(request.headers.get("Content-Length") ?? 0);
  check(declared <= 9_000_000, "Cada foto pode ter até 8 MB.", 413);
  const file = (await request.formData()).get("image");
  check(file instanceof File && file.size > 10 && file.size <= 8_000_000, "Escolha uma imagem de até 8 MB.", 413);
  const allowed = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };
  const ext = allowed[file.type];
  const bytes = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const ascii = String.fromCharCode(...bytes);
  const signature = {
    jpg: bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255,
    png: bytes[0] === 137 && ascii.slice(1, 4) === "PNG",
    webp: ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP",
    avif: ascii.slice(4, 8) === "ftyp" && /avif|avis/.test(ascii.slice(8))
  };
  check(ext && signature[ext], "Use uma foto JPEG, PNG, WebP ou AVIF.");
  const key = `${crypto.randomUUID()}.${ext}`;
  await env.BUCKET.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
  return json({ url: `/midia/${key}` }, 201);
}
async function checkout(request, env) {
  const input = await request.json();
  check(uuid.test(input.id) && uuid.test(input.visitor), "Identificador de pedido inválido.");
  check(Array.isArray(input.items) && input.items.length > 0 && input.items.length <= 120, "Confira os itens do carrinho.");
  const method = INSTALLMENTS[input.payment];
  check(Object.hasOwn(INSTALLMENTS, input.payment), "Selecione o pagamento.");
  const installments = integer(input.installments, 1, method[1], "Selecione as parcelas.");
  const prior = await env.DB.prepare("SELECT data FROM orders WHERE id=? AND visitor=?").bind(input.id, input.visitor).first();
  const settings = await storefront(env);
  if (prior) return json(makeHandoff(request, input.id, JSON.parse(prior.data), settings));
  const products = new Map((await catalog(env)).filter(item => item.active).map(item => [item.id, item]));
  const used = new Set();
  const items = input.items.map(line => {
    check(line && typeof line === "object", "Confira os itens.");
    const product = products.get(line.id);
    const variant = product?.variants.find(item => item.color === line.color && item.size === line.size);
    const qty = integer(line.qty, 1, 99999, "Confira a quantidade informada.");
    check(variant && variant.stock >= qty, `${product?.name ?? "Uma peça"} não tem estoque suficiente nessa cor e tamanho. Revise os itens.`, 409);
    const key = JSON.stringify([line.id, line.color, line.size]);
    check(!used.has(key), "Revise as peças duplicadas no carrinho.");
    used.add(key);
    return { id: product.id, name: product.name, color: variant.color, size: variant.size, qty, price: product.sale ?? product.price };
  });
  const data = { items, payment: method[0], installments, total: items.reduce((total, item) => total + item.qty * item.price, 0) };
  const saved = await env.DB.prepare("INSERT OR IGNORE INTO orders (id,visitor,data,created_at) VALUES (?,?,?,?)")
    .bind(input.id, input.visitor, JSON.stringify(data), new Date().toISOString()).run();
  if (saved.meta.changes === 0) {
    const existing = await env.DB.prepare("SELECT data FROM orders WHERE id=? AND visitor=?").bind(input.id, input.visitor).first();
    check(existing, "Não foi possível identificar o pedido.", 409);
    return json(makeHandoff(request, input.id, JSON.parse(existing.data), settings));
  }
  return json(makeHandoff(request, input.id, data, settings), 201);
}
function makeHandoff(request, id, data, settings) {
  const url = new URL(`https://wa.me/${settings.whatsapp}`);
  const message = [
    "Olá! Gostaria de fazer este pedido.",
    "",
    `*Resumo do pedido AMOVE* · ${id.slice(0, 8).toUpperCase()}`,
    ...data.items.flatMap(item => [
      "", `*Peça* · ${item.name}`,
      `*Quantidade* · ${item.qty} · *Cor* · ${item.color} · *Tamanho* · ${item.size}`,
      new URL(`/produto?item=${item.id}`, request.url).href
    ]),
    "", `*Subtotal do catálogo* · ${currency.format(data.total / 100)}`,
    `*Pagamento* · ${data.payment}`,
    `*Parcelas* · ${data.installments === 1 ? "1x (à vista)" : `${data.installments}x`}`,
    ...(data.payment === "Cartão de crédito" ? ["As taxas do crédito seguem as condições da InfinitePay."] : []),
    "", "Podem confirmar a disponibilidade e o valor final?"
  ].join("\n");
  url.searchParams.set("text", message);
  return { url: url.href };
}
async function orderList(env, url) {
  const state = url.searchParams.get("status") || "";
  check(state === "" || STATES.includes(state), "Filtro inválido.");
  const period = url.searchParams.get("period") || "all";
  check(["7", "30", "90", "all"].includes(period), "Período inválido.");
  const page = Math.max(0, Number.parseInt(url.searchParams.get("page") ?? "0", 10) || 0);
  const dayCount = period === "all" ? 30 : Number(period);
  const dayLength = 24 * 60 * 60 * 1000;
  const belemToday = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const today = Date.parse(belemToday + "T00:00:00Z");
  const days = Array.from({ length: dayCount }, (_, index) =>
    new Date(today - (dayCount - 1 - index) * dayLength).toISOString().slice(0, 10));
  const start = days[0] + "T03:00:00.000Z";
  const conditions = [];
  const values = [];
  if (period !== "all") {
    conditions.push("created_at >= ?");
    values.push(start);
  }
  const metricsFilter = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  const metricsValues = [...values];
  if (state) {
    conditions.push("status = ?");
    values.push(state);
  }
  const filter = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  const [metrics, { results }, { results: daily }] = await Promise.all([
    env.DB.prepare(`SELECT count(*) AS total, count(distinct visitor) AS browsers,
      coalesce(sum(status='confirmado'),0) AS confirmed, coalesce(sum(status='cancelado'),0) AS cancelled FROM orders ${metricsFilter}`)
      .bind(...metricsValues).first(),
    env.DB.prepare(`SELECT id,data,status,created_at FROM orders ${filter} ORDER BY created_at DESC LIMIT 31 OFFSET ?`)
      .bind(...values, page * 30).all(),
    env.DB.prepare(`SELECT date(created_at, '-3 hours') AS day, count(*) AS total
      FROM orders WHERE created_at >= ? GROUP BY day`).bind(start).all()
  ]);
  const totals = new Map(daily.map(item => [item.day, item.total]));
  return json({ metrics, trend: days.map(day => ({ day, total: totals.get(day) ?? 0 })),
    more: results.length > 30, orders: results.slice(0, 30).map(row => ({
    id: row.id, status: row.status, createdAt: row.created_at, ...JSON.parse(row.data)
  })) });
}
async function adminApi(request, env, url) {
  const { pathname: path } = url;
  const method = request.method;
  if (path === "/api/admin/loja" && method === "GET") return json(await storefront(env));
  if (path === "/api/admin/loja" && method === "PUT") return saveStorefront(request, env);
  if (path === "/api/admin/catalogo" && method === "GET") return json(await catalog(env));
  if (path === "/api/admin/pedidos" && method === "GET") return orderList(env, url);
  if (path === "/api/admin/fotos" && method === "POST") return upload(request, env);
  if (path === "/api/admin/novo-link" && method === "POST") {
    const newKey = hex(crypto.getRandomValues(new Uint8Array(32)));
    const digest = await hash(newKey);
    await writeSetting(env, "admin_digest", digest);
    return json({ link: `${url.origin}/acesso-admin#${newKey}` }, 200, { "Set-Cookie": await cookie(env, digest) });
  }
  if (path === "/api/admin/sair" && method === "POST") {
    return json({}, 200, { "Set-Cookie": `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
  }
  const productMatch = path.match(/^\/api\/admin\/pecas\/([^/]+)$/);
  if (method === "PUT" && productMatch) return saveProduct(request, env, productMatch[1]);
  const orderMatch = path.match(/^\/api\/admin\/pedidos\/([0-9a-f-]+)$/);
  if (method === "PATCH" && orderMatch) {
    const { status } = await request.json();
    check(STATES.includes(status), "Estado inválido.");
    const result = await env.DB.prepare("UPDATE orders SET status=? WHERE id=?").bind(status, orderMatch[1]).run();
    check(result.meta.changes > 0, "Pedido não encontrado.", 404);
    return json({ status });
  }
  return json({ error: "Página não encontrada." }, 404);
}
export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method;
      if (path.startsWith("/api/") && method !== "GET") {
        check(request.headers.get("Origin") === url.origin, "Origem da solicitação inválida.", 403);
      }
      if (method === "GET" && path === "/api/catalogo") return await publicCatalog(env);
      if (method === "POST" && path === "/api/pedidos") return await checkout(request, env);
      if (method === "POST" && path === "/api/acesso-admin") {
        const { token } = await request.json();
        check(typeof token === "string" && /^[0-9a-f]{64}$/.test(token), "Link inválido ou revogado.", 403);
        const digest = await activeDigest(env);
        check(equal(await hash(token), digest), "Link inválido ou revogado.", 403);
        return json({}, 200, { "Set-Cookie": await cookie(env, digest) });
      }
      if (path.startsWith("/api/admin/")) {
        check(await isAdmin(request, env), "Acesso administrativo necessário.", 403);
        return await adminApi(request, env, url);
      }
      const adminPage = ["/painel", "/painel/pedidos", "/painel/loja", "/painel/pecas/nova"].includes(path)
        || /^\/painel\/pecas\/[a-z0-9][a-z0-9-]{0,79}\/editar$/.test(path);
      if (method === "GET" && (adminPage || ["/painel.js", "/painel.css"].includes(path))) {
        if (!(await isAdmin(request, env))) return response("Página não encontrada.", {}, 404);
        return asset(path === "/painel.js" || path === "/painel.css" ? path : "/painel.html");
      }
      if (method === "GET" && path === "/acesso-admin") return asset("/acesso.html");
      if (method === "GET" && path === "/acesso.js") return asset(path);
      if (method === "GET" && (path === "/" || path === "/index.html")) return await storefrontPage(request, env, "/index.html");
      if (method === "GET" && (path === "/produto" || path === "/produto.html")) return await storefrontPage(request, env, "/produto.html");
      if (method === "GET" && /^\/midia\/[0-9a-f-]{36}\.(webp|jpg|png|avif)$/.test(path)) {
        const file = await env.BUCKET.get(path.slice(7));
        return file ? response(file.body, { "Content-Type": types[path.split(".").at(-1)], "Cache-Control": "public,max-age=31536000,immutable" })
          : response("Imagem não encontrada.", {}, 404);
      }
      if (method === "GET" && (path.startsWith("/assets/") || ["/loja.js", "/loja.css"].includes(path))) {
        return asset(path, path.startsWith("/assets/") ? "public,max-age=3600" : "no-store");
      }
      return response("Página não encontrada.", { "Content-Type": "text/plain; charset=utf-8" }, 404);
    } catch (error) {
      if (error instanceof UserError) return json({ error: error.message }, error.status);
      if (error instanceof SyntaxError) return json({ error: "Dados inválidos." }, 400);
      console.error(error.message);
      return json({ error: "Não foi possível concluir agora. Tente novamente." }, 503);
    }
  }
};
