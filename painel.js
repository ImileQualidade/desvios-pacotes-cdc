"use strict";

const dados = window.painelCdc;
const porId = (id) => document.getElementById(id);
const periodos = dados?.metodo === "evento_300" ? dados.semanas : [];
const indicadores = ["corrigidos", "sem_correcao", "em_andamento"];
const camposDiarios = ["diaRegistro", "corrigidos", "sem_correcao", "total"];
const camposLista = ["waybill", "destino", "statusPedido", "criadoEm", "primeiraGu", "ultimaGu", "chegadaDestino"];
const estadosLista = { corrigido: "listaCorrigido", sem_correcao: "listaSemCorrecao", em_andamento: "listaEmAndamento" };
const chaveIdioma = "painel-cdc-idioma";
const linhasPorPagina = 25;
const lotesEmParalelo = 4;

let idioma = "pt-BR";
let semana;
let numero;
let horario;
let lista;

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
  renderizarLista();
}

function exibirRegistro(registro, vazio = "—") {
  const [waybill, destino, status, ...instantes] = registro;
  return [waybill, destino, traduzir(estadosLista[status]),
    ...instantes.map((instante) => instante === null ? vazio : horario.format(instante))];
}

function renderizarLista() {
  if (!lista) return;
  const { registros, visiveis, pagina, estado, total } = lista;
  const pronta = estado === "pronta";
  for (const id of ["filtro-status", "busca-waybill", "csv-detalhes"]) porId(id).disabled = !pronta;
  porId("tentar-lista").hidden = estado !== "falha";
  porId("status-lista").textContent = pronta ? traduzir("horarioLista") :
    traduzir(estado === "falha" ? "falhaLista" : "carregarLista", {
      lidos: numero.format(registros.length), total: numero.format(total),
    });
  const inicio = (pagina - 1) * linhasPorPagina;
  const fim = Math.min(inicio + linhasPorPagina, visiveis.length);
  porId("linhas-detalhes").replaceChildren(...visiveis.slice(inicio, fim).map((registro) => {
    const tr = elemento("tr");
    tr.append(...exibirRegistro(registro).map((valor) => elemento("td", valor)));
    return tr;
  }));
  if (pronta && !visiveis.length) {
    const tr = elemento("tr");
    const td = elemento("td", traduzir("listaVazia"), "empty");
    td.colSpan = camposLista.length;
    tr.append(td);
    porId("linhas-detalhes").append(tr);
  }
  porId("paginacao-lista").textContent = pronta && visiveis.length ? traduzir("faixaLista", {
    inicio: numero.format(inicio + 1), fim: numero.format(fim), total: numero.format(visiveis.length),
  }) : "";
  porId("anterior").disabled = !pronta || pagina === 1;
  porId("proxima").disabled = !pronta || fim === visiveis.length;
}

async function carregarLista() {
  lista?.controle.abort();
  const controle = new AbortController();
  const registros = [];
  const atual = {
    controle, registros, visiveis: registros, pagina: 1, estado: "carregando",
    total: semana.desvios + semana.em_andamento,
  };
  lista = atual;
  porId("busca-waybill").value = "";
  porId("filtro-status").value = "";
  renderizarLista();
  try {
    const arquivos = semana.arquivos_lista;
    for (let indice = 0; indice < arquivos.length; indice += lotesEmParalelo) {
      const lotes = await Promise.all(arquivos.slice(indice, indice + lotesEmParalelo)
        .map(async ({ arquivo, quantidade }) => {
          const resposta = await fetch(arquivo, { signal: controle.signal });
          if (!resposta.ok) throw new Error("Arquivo de detalhes indisponível");
          const linhas = await resposta.json();
          if (!Array.isArray(linhas) || linhas.length !== quantidade) throw new Error("Lote incompleto");
          return linhas;
        }));
      if (lista !== atual) return;
      for (const lote of lotes) registros.push(...lote);
      renderizarLista();
    }
    atual.estado = registros.length === atual.total ? "pronta" : "falha";
  } catch {
    if (lista !== atual) return;
    controle.abort();
    atual.estado = "falha";
  }
  renderizarLista();
}

function filtrarLista() {
  const procura = porId("busca-waybill").value.trim().toUpperCase();
  const status = porId("filtro-status").value;
  lista.visiveis = procura || status
    ? lista.registros.filter((linha) => (!status || linha[2] === status)
      && (!procura || linha[0].toUpperCase().includes(procura)))
    : lista.registros;
  lista.pagina = 1;
  renderizarLista();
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

function linhaCsv(linha) {
  return linha.map((valor) => '"' + String(valor).replaceAll('"', '""') + '"').join(";");
}

function baixarCsv(partes, prefixo) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", ...partes], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = prefixo + "_" + semana.janela_inicio + "_a_" + semana.janela_fim + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function baixarResumo() {
  const linhas = [camposDiarios.map((chave) => traduzir(chave)),
    ...semana.dias.map((d) => [d.dia, d.corrigidos, d.sem_correcao, d.desvios])];
  baixarCsv([linhas.map(linhaCsv).join("\r\n") + "\r\n"], "desvios_cdc_por_dia");
}

function baixarDetalhes() {
  const blocos = [linhaCsv(camposLista.map((chave) => traduzir(chave))) + "\r\n"];
  for (let inicio = 0; inicio < lista.registros.length; inicio += 5000) {
    const linhas = lista.registros.slice(inicio, inicio + 5000).map((registro) => {
      const valores = exibirRegistro(registro, "");
      if (/^[=+\-@\t\r]/.test(valores[0])) valores[0] = "'" + valores[0];
      return linhaCsv(valores);
    });
    blocos.push(linhas.join("\r\n") + "\r\n");
  }
  baixarCsv(blocos, "desvios_cdc_lista_completa");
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
  carregarLista();
  renderizarSemana();
});
porId("csv-publico").addEventListener("click", baixarResumo);
porId("csv-detalhes").addEventListener("click", baixarDetalhes);
porId("busca-waybill").addEventListener("input", filtrarLista);
porId("filtro-status").addEventListener("change", filtrarLista);
porId("tentar-lista").addEventListener("click", carregarLista);
for (const [id, passo] of [["anterior", -1], ["proxima", 1]]) {
  porId(id).addEventListener("click", () => {
    lista.pagina += passo;
    renderizarLista();
  });
}

semana = periodos[0];
aplicarIdioma();
porId("conteudo").hidden = !semana;
if (semana) carregarLista();
