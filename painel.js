"use strict";

const dados = window.painelCdc;
const publico = dados?.publico === true;
const porId = (id) => document.getElementById(id);
const diaBrasilia = new Intl.DateTimeFormat("en-CA", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Sao_Paulo",
});
const POR_PAGINA = 15;
const CHAVE_IDIOMA = "painel-cdc-idioma";
const semanas = new Map();
let idioma = "pt-BR";
let numero;
let horario;
let semana;
let sentido = "";
let pagina = 1;
let filtrados = [];
let exportacaoPublica = [];

try {
  if (localStorage.getItem(CHAVE_IDIOMA) === "zh-CN") idioma = "zh-CN";
} catch {
  // O painel também abre como arquivo local, onde o navegador pode bloquear o armazenamento.
}

function traduzir(chave, valores = {}) {
  return IDIOMAS[idioma][chave].replace(/\{(\w+)\}/g, (_, nome) => valores[nome]);
}

function aplicarIdioma() {
  document.documentElement.lang = idioma;
  document.title = traduzir("titulo");
  document.querySelector('meta[name="description"]').content = traduzir("descricao");
  numero = new Intl.NumberFormat(idioma);
  horario = new Intl.DateTimeFormat(idioma, {
    dateStyle: "short", timeStyle: "medium", timeZone: "America/Sao_Paulo",
  });
  for (const elemento of document.querySelectorAll("[data-i18n]")) {
    const chave = elemento.dataset.i18n;
    elemento.textContent = traduzir(publico && chave === "rodape" ? "rodapePublico" : chave);
  }
  const outro = idioma === "pt-BR" ? "zh-CN" : "pt-BR";
  const botao = porId("idioma");
  botao.lang = outro;
  botao.textContent = IDIOMAS[outro].nome;
  botao.title = IDIOMAS[outro].trocarIdioma;
  porId("busca").placeholder = traduzir("dicaBusca");
  porId("grafico").setAttribute("aria-label", traduzir("graficoRotulo"));
  if (semana) {
    renderizarPeriodos();
    atualizarControlesSemana();
    renderizarCartoes();
    renderizarGrafico();
    renderizarTabela();
  } else if (!dados?.resumo?.length) {
    porId("status").textContent = traduzir("semDados");
    porId("status").classList.add("error");
  }
}

function texto(tag, valor, classe) {
  const elemento = document.createElement(tag);
  elemento.textContent = valor;
  if (classe) elemento.className = classe;
  return elemento;
}

function chave(linha) {
  return linha.janela_inicio + "|" + linha.janela_fim;
}

function dataCurta(iso) {
  const [, mes, dia] = iso.split("-");
  return idioma === "zh-CN" ? mes + "/" + dia : dia + "/" + mes;
}

function dataPeriodo(iso, comAno) {
  const [ano, mes, dia] = iso.split("-");
  if (idioma === "zh-CN") {
    return (comAno ? ano + "年" : "") + Number(mes) + "月" + Number(dia) + "日";
  }
  return dataCurta(iso) + (comAno ? "/" + ano : "");
}

function emBrasilia(iso) {
  const partes = Object.fromEntries(diaBrasilia.formatToParts(new Date(iso))
    .map(({ type, value }) => [type, value]));
  return [partes.year, partes.month, partes.day].join("-");
}

function direcao(linha, destino = linha.outro_cdc) {
  return traduzir("direcao", { origem: linha.destino_registrado, destino });
}

function mudarSentido(novo) {
  sentido = novo;
  pagina = 1;
  porId("sentido").value = sentido;
  renderizarCartoes();
  renderizarGrafico();
  renderizarTabela();
}

function renderizarCartoes() {
  const cartoes = semana.resumo.map((linha, indice) => {
    const codigo = linha.destino_registrado;
    const cartao = texto("button", "", "card");
    cartao.type = "button";
    cartao.setAttribute("aria-pressed", String(sentido === codigo));
    cartao.setAttribute("aria-controls", publico ? "grafico lista-publica" : "detalhes");

    const metrica = texto("span", "", "card-metric");
    metrica.append(texto("strong", numero.format(linha.desvios), "card-number"),
      texto("span", traduzir(linha.desvios === 1 ? "umDesvio" : "desvios")));

    cartao.append(texto("span", direcao(linha), "card-direction"), metrica);
    if (!publico) {
      const legenda = texto("span", "", "card-caption");
      legenda.append(texto("b", numero.format(linha.registrados)), " " + traduzir("registrados") + " · ",
        texto("b", numero.format(linha.sem_chegada)), " " + traduzir("semChegada"));
      cartao.append(legenda);
    }
    cartao.addEventListener("click", () => {
      porId("busca").value = "";
      mudarSentido(sentido === codigo ? "" : codigo);
      if (publico) porId("cartoes").children[indice].focus();
      else porId("titulo-lista").focus();
    });
    return cartao;
  });
  porId("cartoes").replaceChildren(...cartoes);
}

function renderizarGrafico() {
  const valores = new Map();
  for (const item of semana.dias) {
    if (sentido && item.destino_registrado !== sentido) continue;
    valores.set(item.dia, (valores.get(item.dia) || 0) + item.quantidade);
  }
  const escala = Math.max(1, ...valores.values()) * 1.12;
  const barras = [];
  for (const iso of diasDaSemana()) {
    const total = valores.get(iso) || 0;
    const barra = texto("div", "", "bar");
    barra.setAttribute("role", "listitem");
    barra.setAttribute("aria-label", traduzir("graficoDia", {
      dia: dataCurta(iso), total: numero.format(total),
    }));
    const trilho = texto("div", "", "bar-track");
    trilho.style.setProperty("--ratio", (100 * total / escala) + "%");
    trilho.append(texto("div", "", "bar-fill"), texto("div", numero.format(total), "bar-value"));
    barra.append(trilho, texto("span", dataCurta(iso), "bar-date"));
    barras.push(barra);
  }
  porId("grafico").replaceChildren(...barras);
  const selecionado = semana.resumo.find((linha) => linha.destino_registrado === sentido);
  porId("contexto-grafico").textContent = selecionado ? direcao(selecionado) : traduzir("todosSentidos");
}

function diasDaSemana() {
  const inicio = Date.parse(semana.inicio + "T00:00:00Z");
  return Array.from({ length: 7 }, (_, dias) =>
    new Date(inicio + dias * 86_400_000).toISOString().slice(0, 10));
}

function renderizarListaPublica() {
  const rotas = semana.resumo.filter((linha) => !sentido || linha.destino_registrado === sentido);
  const porDiaESentido = new Map(semana.dias.map((linha) => [
    linha.dia + "|" + linha.destino_registrado, linha.quantidade,
  ]));
  const cabecalho = [traduzir("diaRegistro"), ...rotas.map((linha) => direcao(linha))];
  if (rotas.length > 1) cabecalho.push(traduzir("total"));
  porId("cabecalho-publico").replaceChildren(...cabecalho.map((valor) => {
    const campo = texto("th", valor);
    campo.scope = "col";
    return campo;
  }));

  const totais = Array(cabecalho.length - 1).fill(0);
  exportacaoPublica = [cabecalho];
  const linhas = diasDaSemana().map((dia) => {
    const quantidades = rotas.map((linha) =>
      porDiaESentido.get(dia + "|" + linha.destino_registrado) || 0);
    if (rotas.length > 1) quantidades.push(quantidades.reduce((total, qtd) => total + qtd, 0));
    quantidades.forEach((qtd, indice) => { totais[indice] += qtd; });
    exportacaoPublica.push([dia, ...quantidades]);
    const linha = document.createElement("tr");
    linha.append(texto("td", dataPeriodo(dia, true)),
      ...quantidades.map((qtd) => texto("td", numero.format(qtd))));
    return linha;
  });
  porId("linhas-publicas").replaceChildren(...linhas);
  const rotuloTotal = texto("th", traduzir("total"));
  rotuloTotal.scope = "row";
  porId("totais-publicos").replaceChildren(rotuloTotal,
    ...totais.map((qtd) => texto("th", numero.format(qtd))));
}

function renderizarTabela() {
  if (publico) renderizarListaPublica();
  else renderizarLista();
}

function colunas(item) {
  return [
    item.waybill_no, item.destino_registrado, item.cdc_chegada,
    horario.format(new Date(item.primeiro_registro_com_desvio_em)),
    horario.format(new Date(item.primeira_chegada_ao_outro_cdc_em)),
  ];
}

function renderizarLista() {
  const busca = porId("busca").value.trim().toLowerCase();
  filtrados = semana.lista.filter((item) =>
    (!sentido || item.destino_registrado === sentido) &&
    (!busca || item.waybill_no.toLowerCase().includes(busca)));
  const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  pagina = Math.min(pagina, paginas);
  const inicio = (pagina - 1) * POR_PAGINA;
  const linhas = filtrados.slice(inicio, inicio + POR_PAGINA).map((item) => {
    const linha = document.createElement("tr");
    linha.append(...colunas(item).map((valor) => texto("td", valor)));
    return linha;
  });
  if (!linhas.length) {
    const linha = document.createElement("tr");
    const vazio = texto("td", traduzir(busca ? "semBusca" : "semDesvios"), "empty");
    vazio.colSpan = 5;
    linha.append(vazio);
    linhas.push(linha);
  }
  porId("linhas").replaceChildren(...linhas);
  const rotulo = filtrados.length === 0 ? "listaVazia" : filtrados.length === 1 ? "resultadoUnico" : "resultado";
  porId("resultado").textContent = traduzir(rotulo, {
    de: numero.format(inicio + 1),
    ate: numero.format(Math.min(inicio + POR_PAGINA, filtrados.length)),
    total: numero.format(filtrados.length),
  });
  porId("pagina").textContent = traduzir("pagina", {
    atual: numero.format(pagina), total: numero.format(paginas),
  });
  porId("anterior").disabled = pagina === 1;
  porId("proxima").disabled = pagina === paginas;
  porId("csv").disabled = !filtrados.length;
  porId("limpar").disabled = !sentido && !busca;
}

function atualizarControlesSemana() {
  porId("sentido").replaceChildren(new Option(traduzir("todosSentidos"), ""), ...semana.resumo
    .map((linha) => new Option(direcao(linha), linha.destino_registrado)));
  porId("sentido").value = sentido;
  const atualizacao = semana.resumo.map((linha) => Date.parse(linha.extraido_em));
  porId("status").textContent = traduzir("atualizado", {
    horario: horario.format(new Date(Math.max(...atualizacao))),
  });
}

function selecionarSemana() {
  semana = semanas.get(porId("semana").value);
  porId("busca").value = "";
  atualizarControlesSemana();
  mudarSentido("");
}

function renderizarPeriodos() {
  const controle = porId("semana");
  const atual = controle.value;
  const periodos = [...semanas.entries()].sort(([, a], [, b]) => b.fim.localeCompare(a.fim));
  controle.replaceChildren(...periodos.map(([periodo, dadosSemana]) => {
    const incluiAno = idioma === "zh-CN" || dadosSemana.inicio.slice(0, 4) !== dadosSemana.fim.slice(0, 4);
    return new Option(traduzir("periodo", {
      inicio: dataPeriodo(dadosSemana.inicio, incluiAno), fim: dataPeriodo(dadosSemana.fim, true),
    }), periodo);
  }));
  if (semanas.has(atual)) controle.value = atual;
}

function baixarCsv(linhas, nome) {
  const escapar = (valor) => {
    const literal = String(valor);
    const seguro = /^[=+\-@\t\r]/.test(literal) ? "'" + literal : literal;
    return '"' + seguro.replaceAll('"', '""') + '"';
  };
  const csv = linhas.map((linha) => linha.map(escapar).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = nome + "_" + semana.inicio + "_a_" + semana.fim + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function inicializar() {
  for (const linha of dados.resumo) {
    const periodo = chave(linha);
    if (!semanas.has(periodo)) {
      semanas.set(periodo, { inicio: linha.janela_inicio, fim: linha.janela_fim, resumo: [], lista: [], dias: [] });
    }
    semanas.get(periodo).resumo.push(linha);
  }
  for (const item of dados.lista ?? []) {
    const periodo = semanas.get(chave(item));
    periodo.lista.push(item);
    periodo.dias.push({ destino_registrado: item.destino_registrado,
      dia: emBrasilia(item.primeiro_registro_com_desvio_em), quantidade: 1 });
  }
  for (const item of dados.dias ?? []) semanas.get(chave(item)).dias.push(item);
  porId("detalhes").hidden = publico;
  porId("lista-publica").hidden = !publico;
  for (const dadosSemana of semanas.values()) {
    dadosSemana.resumo.sort((a, b) => a.destino_registrado.localeCompare(b.destino_registrado));
    dadosSemana.lista.sort((a, b) => b.primeira_chegada_ao_outro_cdc_em
      .localeCompare(a.primeira_chegada_ao_outro_cdc_em) || a.waybill_no.localeCompare(b.waybill_no));
  }
  renderizarPeriodos();
  porId("semana").addEventListener("change", selecionarSemana);
  porId("sentido").addEventListener("change", (evento) => mudarSentido(evento.target.value));
  porId("busca").addEventListener("input", () => { pagina = 1; renderizarLista(); });
  porId("limpar").addEventListener("click", () => {
    porId("busca").value = "";
    mudarSentido("");
  });
  porId("anterior").addEventListener("click", () => { pagina--; renderizarLista(); });
  porId("proxima").addEventListener("click", () => { pagina++; renderizarLista(); });
  porId("csv").addEventListener("click", () => {
    const cabecalho = ["waybill", "destinoRegistrado", "cdcChegada", "registroDesvio", "chegadaOutro"]
      .map((chave) => traduzir(chave));
    baixarCsv([cabecalho, ...filtrados.map(colunas)], "desvios_cdc");
  });
  porId("csv-publico").addEventListener("click", () => baixarCsv(exportacaoPublica, "desvios_cdc_por_dia"));
  selecionarSemana();
  porId("conteudo").hidden = false;
}

porId("idioma").addEventListener("click", () => {
  idioma = idioma === "pt-BR" ? "zh-CN" : "pt-BR";
  try {
    localStorage.setItem(CHAVE_IDIOMA, idioma);
  } catch {
    // O botão continua funcionando sem guardar a preferência.
  }
  aplicarIdioma();
});

aplicarIdioma();
if (dados?.resumo?.length) inicializar();
