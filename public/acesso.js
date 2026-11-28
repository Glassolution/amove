"use strict";

async function enter() {
  const token = location.hash.slice(1);
  history.replaceState(null, "", location.pathname);
  const status = document.querySelector("#access-status");
  if (!/^[0-9a-f]{64}$/.test(token)) {
    status.textContent = "Abra o link administrativo completo.";
    return;
  }
  try {
    const response = await fetch("/api/acesso-admin", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token })
    });
    if (!response.ok) throw new Error();
    location.replace("/painel");
  } catch {
    status.textContent = "Não foi possível abrir o painel. Verifique se o link ainda é válido.";
  }
}
enter();
