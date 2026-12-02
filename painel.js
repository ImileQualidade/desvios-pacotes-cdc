"use strict";

const dados = window.painelCdc;
const porId = (id) => document.getElementById(id);
const periodos = dados?.metodo === "evento_300" ? dados.semanas : [];
const indicadores = ["corrigidos", "sem_correcao", "em_andamento"];
const camposDiarios = ["diaRegistro", "corrigidos", "sem_correcao", "total"];
const chaveIdioma = "painel-cdc-idioma";

let idioma = "pt-BR";
let semana;
let numero;
let horario;

try {
  if (localStorage.getItem(chaveIdioma) === "zh-CN") idioma = "zh-CN";
} catch {
  // O painel também pode ser aberto como arquivo local.
}

function traduzir(chave, valores = {}) {
  return IDIOMAS[idioma][chave].replace(/\{(\w+)\}/g, (_, nome) => valores[nome]);
}

function elemento(tag, texto = "", classe) {
  const node = document.createElement(tag);
  node.textContent = texto;
  if (classe) node.className = classe;
  return node;
}

function data(iso, ano = true) {
  const [y, m, d] = iso.split("-");
  if (idioma === "zh-CN") return (ano ? y + "年" : "") + Number(m) + "月" + Number(d) + "日";
  return d + "/" + m + (ano ? "/" + y : "");
}

function renderizarPeriodos() {
  const controle = porId("semana");
  controle.replaceChildren(...periodos.map((item, index) => new Option(traduzir("periodo", {
    inicio: data(item.janela_inicio), fim: data(item.janela_fim),
  }), String(index))));
  controle.value = String(periodos.indexOf(semana));
}

function renderizarSemana() {
  porId("status").textContent = traduzir("atualizado", {
    horario: horario.format(new Date(semana.extraido_em)),
  });
  const qualidade = porId("qualidade");
  qualidade.hidden = semana.sem_historico === 0;
  qualidade.textContent = traduzir("semHistorico", { total: numero.format(semana.sem_historico) });
  porId("total-desvios").textContent = traduzir("totalDesvios", {
    total: numero.format(semana.desvios),
  });
  porId("cartoes").replaceChildren(...indicadores.map((chave) => {
    const card = elemento("article", "", "card card-" + chave);
    card.append(elemento("h3", traduzir(chave), "card-direction"),
      elemento("strong", numero.format(semana[chave]), "card-number"),
      elemento("p", traduzir(chave + "_descricao"), "card-caption"));
    return card;
  }));
  const escala = Math.max(1, ...semana.dias.map((dia) => dia.desvios)) * 1.12;
  porId("grafico").replaceChildren(...semana.dias.map((dia) => {
    const barra = elemento("div", "", "bar");
    const total = numero.format(dia.desvios);
    const dataDoDia = data(dia.dia, false);
    barra.setAttribute("role", "listitem");
    barra.setAttribute("aria-label", traduzir("graficoDia", { dia: dataDoDia, total }));
    const trilho = elemento("div", "", "bar-track");
    trilho.style.setProperty("--ratio", (100 * dia.desvios / escala) + "%");
    trilho.append(elemento("div", "", "bar-fill"), elemento("span", total, "bar-value"));
    barra.append(trilho, elemento("span", dataDoDia, "bar-date"));
    return barra;
  }));

  porId("cabecalho-publico").replaceChildren(...camposDiarios.map((chave) => {
    const th = elemento("th", traduzir(chave));
    th.scope = "col";
    return th;
  }));
  porId("linhas-publicas").replaceChildren(...semana.dias.map((dia) => {
    const tr = elemento("tr");
    tr.append(elemento("td", data(dia.dia)), ...["corrigidos", "sem_correcao", "desvios"]
      .map((chave) => elemento("td", numero.format(dia[chave]))));
    return tr;
  }));
  const total = elemento("th", traduzir("total"));
  total.scope = "row";
  porId("totais-publicos").replaceChildren(total, ...["corrigidos", "sem_correcao", "desvios"]
    .map((chave) => elemento("td", numero.format(semana[chave]))));
}

function aplicarIdioma() {
  document.documentElement.lang = idioma;
  document.title = traduzir("titulo");
  document.querySelector('meta[name="description"]').content = traduzir("descricao");
  numero = new Intl.NumberFormat(idioma);
  horario = new Intl.DateTimeFormat(idioma, {
    dateStyle: "short", timeStyle: "medium", timeZone: "America/Sao_Paulo",
  });
  for (const node of document.querySelectorAll("[data-i18n]")) {
    node.textContent = traduzir(node.dataset.i18n);
  }
  const outro = idioma === "pt-BR" ? "zh-CN" : "pt-BR";
  const botao = porId("idioma");
  botao.lang = outro;
  botao.textContent = IDIOMAS[outro].nome;
  botao.title = IDIOMAS[outro].trocarIdioma;
  porId("grafico").setAttribute("aria-label", traduzir("graficoRotulo"));

  if (semana) {
    renderizarPeriodos();
    renderizarSemana();
  } else {
    porId("status").textContent = traduzir("semDados");
  }
}

function baixarCsv() {
  const linhas = [camposDiarios.map((chave) => traduzir(chave)),
    ...semana.dias.map((d) => [d.dia, d.corrigidos, d.sem_correcao, d.desvios])];
  const csv = linhas.map((linha) => linha.map((valor) => '"' + String(valor)
    .replaceAll('"', '""') + '"').join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "desvios_cdc_por_dia_" + semana.janela_inicio + "_a_" + semana.janela_fim + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

porId("idioma").addEventListener("click", () => {
  idioma = idioma === "zh-CN" ? "pt-BR" : "zh-CN";
  try {
    localStorage.setItem(chaveIdioma, idioma);
  } catch {
    // O botão continua funcionando sem guardar a preferência.
  }
  aplicarIdioma();
});

porId("semana").addEventListener("change", () => {
  semana = periodos[Number(porId("semana").value)];
  renderizarSemana();
});
porId("csv-publico").addEventListener("click", baixarCsv);

semana = periodos[0];
aplicarIdioma();
porId("conteudo").hidden = !semana;
