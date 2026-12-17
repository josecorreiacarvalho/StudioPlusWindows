import { useEffect, useRef, useState, type PointerEvent as EventoPonteiro } from "react";
import {
  ArrowLeft,
  FolderOpen,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  FilePenLine,
  Save,
  Undo2,
  Redo2,
} from "lucide-react";

import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

type Props = {
  onVoltar: () => void;
};

type TextoPDF = {
  indice: number;
  texto: string;
  esquerda: number;
  inferior: number;
  direita: number;
  superior: number;
  fonte: number;
  nomeFonte: string;
  fonteDisponivel: boolean;
  linhaY?: number;
  horizontal?: boolean;
};

type Alinhamento = "automatico" | "esquerda" | "centro" | "direita";
type ModoSelecao = "palavra" | "linha" | "paragrafo";
type SelecaoBloco = { linhas: number[][]; originais: string[]; refluir?: boolean; uniformizar?: boolean };
type TextoSelecionado = TextoPDF & { bloco?: SelecaoBloco; fontesMistas?: boolean };

type TrechoPDFJS = {
  str: string;
  transform: number[];
  width: number;
  height: number;
};

function compararTexto(item: TextoPDF, trechos: TrechoPDFJS[]) {
  const largura = item.direita - item.esquerda;
  const altura = item.superior - item.inferior;
  if (largura <= 0 || altura <= 0) return item.texto;

  const candidatos = trechos.filter((trecho) => {
    const [a, b, c, d, x, y] = trecho.transform;
    if (Math.abs(b) > Math.abs(a) * 0.05 || Math.abs(c) > Math.abs(d) * 0.05 || a <= 0) return false;
    const tolerancia = Math.max(2, altura * 0.35);
    return trecho.str.trim() &&
      Math.abs(x - item.esquerda) <= tolerancia &&
      y >= item.inferior - tolerancia &&
      y <= item.superior + tolerancia &&
      Math.abs(x + trecho.width - item.direita) <= Math.max(tolerancia, largura * 0.12);
  });

  return candidatos.length === 1 ? candidatos[0].str : item.texto;
}

// Markers are separate layout objects, not part of the editable line.
function ehMarcadorTexto(texto: string) {
  return /^[•●▪◦‣∙‧·○■□◉⁃◆◇►▶\uF0B7]$/.test(texto.trim());
}

function agruparLinhas(textos: TextoPDF[], trechos: TrechoPDFJS[] = []) {
  const linhas: TextoPDF[][] = [];
  const base = (t: TextoPDF) => t.linhaY ?? t.inferior;
  const ordenados = textos.filter(t => t.horizontal !== false && !ehMarcadorTexto(t.texto) && !ehMarcadorTexto(compararTexto(t, trechos))).sort((a, b) => base(b) - base(a) || a.esquerda - b.esquerda);
  for (const t of ordenados) {
    const linha = linhas.find(l => Math.abs(base(l[0]) - base(t)) <= Math.max(1, Math.min(l[0].fonte, t.fonte) * 0.14));
    if (linha) linha.push(t);
    else linhas.push([t]);
  }
  return linhas.flatMap(linha => {
    const grupos: TextoPDF[][] = [];
    for (const t of linha.sort((a, b) => a.esquerda - b.esquerda)) {
      const grupo = grupos[grupos.length - 1];
      const anterior = grupo?.[grupo.length - 1];
      if (!anterior || t.esquerda - anterior.direita > Math.max(anterior.fonte, t.fonte) * 1.65) grupos.push([t]);
      else grupo.push(t);
    }
    return grupos;
  }).sort((a, b) => base(b[0]) - base(a[0]) || a[0].esquerda - b[0].esquerda);
}

function selecionarGrupo(item: TextoPDF, textos: TextoPDF[], modo: ModoSelecao, trechos: TrechoPDFJS[]): TextoSelecionado {
  if (modo === "palavra" || item.horizontal === false) return { ...item, texto: compararTexto(item, trechos) };
  const linhas = agruparLinhas(textos, trechos);
  const inicial = linhas.find(l => l.some(t => t.indice === item.indice));
  if (!inicial) return { ...item, texto: compararTexto(item, trechos) };
  const base = (l: TextoPDF[]) => l[0].linhaY ?? l[0].inferior;
  const direita = (l: TextoPDF[]) => Math.max(...l.map(t => t.direita));
  const combina = (a: TextoPDF[], b: TextoPDF[]) => {
    const tamanho = a[0].fonte;
    const gap = base(a) - base(b);
    const sobreposicao = Math.min(direita(a), direita(b)) - Math.max(a[0].esquerda, b[0].esquerda);
    const marcadorNaLinha = textos.some(t =>
      (ehMarcadorTexto(t.texto) || ehMarcadorTexto(compararTexto(t, trechos))) &&
      t.direita <= b[0].esquerda + 0.5 && b[0].esquerda - t.direita <= b[0].fonte * 2.5 &&
      Math.min(t.superior, b[0].superior) > Math.max(t.inferior, b[0].inferior)
    );
    // Avoid neighboring columns, headings and widely spaced paragraphs.
    return !marcadorNaLinha && gap > tamanho * 0.45 && gap <= tamanho * 1.75 &&
      Math.abs(a[0].fonte - b[0].fonte) <= tamanho * 0.15 &&
      a[0].nomeFonte === b[0].nomeFonte &&
      Math.abs(a[0].esquerda - b[0].esquerda) <= tamanho * 1.5 &&
      sobreposicao > Math.min(direita(a) - a[0].esquerda, direita(b) - b[0].esquerda) * 0.25 &&
      !/^[•●▪–-]\s/.test(b[0].texto.trim());
  };
  const grupo = [inicial];
  if (modo === "paragrafo") {
    while (grupo.length < 100) {
      const anterior = linhas.filter(l => !grupo.includes(l) && combina(l, grupo[0])).sort((a,b) => base(a)-base(b))[0];
      if (!anterior) break;
      grupo.unshift(anterior);
    }
    while (grupo.length < 100) {
      const ultimo = grupo[grupo.length - 1];
      const seguinte = linhas.filter(l => !grupo.includes(l) && combina(ultimo, l)).sort((a,b) => base(b)-base(a))[0];
      if (!seguinte) break;
      grupo.push(seguinte);
    }
  }
  const originais = grupo.map(l => l.reduce((str, t, i) => {
    const texto = compararTexto(t, trechos);
    if (i === 0) return texto.trim();
    const anterior = l[i-1];
    const espaco = /\s$/.test(anterior.texto) || /^\s/.test(texto) || t.esquerda - anterior.direita > t.fonte * 0.12;
    return str + (espaco ? " " : "") + texto.trim();
  }, ""));
  const todos = grupo.flat();
  const fontesMistas = todos.some(t => t.nomeFonte !== item.nomeFonte || Math.abs(t.fonte - item.fonte) > 0.01);
  return {
    ...item,
    texto: originais.join("\n"),
    esquerda: Math.min(...todos.map(t => t.esquerda)),
    direita: Math.max(...todos.map(t => t.direita)),
    inferior: Math.min(...todos.map(t => t.inferior)),
    superior: Math.max(...todos.map(t => t.superior)),
    fonteDisponivel: todos.every(t => t.fonteDisponivel),
    fontesMistas,
    bloco: { linhas: grupo.map(l => l.map(t => t.indice)), originais },
  };
}

type ImagemPDF = {
  indice: number;
  esquerda: number;
  inferior: number;
  direita: number;
  superior: number;
  largura: number;
  altura: number;
};

type OperacaoImagem =
  | { acao: "mover"; dx: number; dy: number }
  | { acao: "redimensionar"; escala: number; x: number; y: number }
  | { acao: "girar"; angulo: 90 | 180 | 270 }
  | { acao: "excluir" };

type VersaoPDF = { dados: Uint8Array; pagina: number };
const LIMITE_HISTORICO = 10;
const LIMITE_MEMORIA_HISTORICO = 256 * 1024 * 1024;

function guardarVersao(pilha: VersaoPDF[], versao: VersaoPDF) {
  pilha.push(versao);
  let bytes = pilha.reduce((total, item) => total + item.dados.byteLength, 0);
  while (pilha.length > 1 && (pilha.length > LIMITE_HISTORICO || bytes > LIMITE_MEMORIA_HISTORICO)) {
    bytes -= pilha.shift()!.dados.byteLength;
  }
}

type ModoImagem = OperacaoImagem["acao"] | null;
type Ponto = { x: number; y: number };
type Retangulo = Ponto & { w: number; h: number };
type ArrastoImagem = {
  id: number;
  modo: "mover" | "redimensionar";
  inicio: Ponto;
  ret: Retangulo;
  ancora: Ponto;
  canto: Ponto;
};

type PaginaPDF = {
  pagina: number;
  largura: number;
  altura: number;
  textos: TextoPDF[];
  imagens: ImagemPDF[];
};

type ApiEditor = {
  baixarFontePDF: (nome: string) => Promise<{ sucesso: boolean; erro?: string }>;
  buscarFontePDF: (nome: string) => Promise<{ sucesso: boolean; erro?: string }>;
  importarFontePDF: (nome: string) => Promise<{ sucesso: boolean; cancelado?: boolean; erro?: string }>;
  reconhecerOCR: (dados: Uint8Array, idioma: string) => Promise<{ sucesso: boolean; texto?: string; erro?: string }>;
  mapearTextosPDF: (dados: Uint8Array) => Promise<{
    sucesso: boolean;
    paginas?: PaginaPDF[];
    erro?: string;
  }>;

  editarTextoPDF: (
    dados: Uint8Array,
    pagina: number,
    indice: number | SelecaoBloco,
    texto: string,
    alinhamento: Alinhamento,
  ) => Promise<{
    sucesso: boolean;
    dados?: Uint8Array;
    erro?: string;
  }>;

  substituirImagemPDF: (
    dados: Uint8Array,
    pagina: number,
    indice: number,
    imagem: Uint8Array,
  ) => Promise<{
    sucesso: boolean;
    dados?: Uint8Array;
    erro?: string;
  }>;

  transformarImagemPDF: (
    dados: Uint8Array, pagina: number, indice: number, operacao: OperacaoImagem,
  ) => Promise<{ sucesso: boolean; dados?: Uint8Array; erro?: string }>;

  salvarPDFEditado: (
    dados: Uint8Array,
    nome: string,
  ) => Promise<{
    sucesso: boolean;
    cancelado?: boolean;
    caminho?: string;
    erro?: string;
  }>;
};

export default function EditarPDF({ onVoltar }: Props) {
  const arquivoRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dadosPDFRef = useRef<Uint8Array | null>(null);
  const desfazerRef = useRef<VersaoPDF[]>([]);
  const refazerRef = useRef<VersaoPDF[]>([]);
  const [historico, setHistorico] = useState({ desfazer: 0, refazer: 0 });

  const [documento, setDocumento] = useState<pdfjs.PDFDocumentProxy | null>(
    null,
  );

  const [nome, setNome] = useState("");
  const [pagina, setPagina] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [paginas, setPaginas] = useState<PaginaPDF[]>([]);
  const [selecionado, setSelecionado] = useState<TextoSelecionado | null>(null);
  const [alinhamento, setAlinhamento] = useState<Alinhamento>("automatico");
  const [uniformizar, setUniformizar] = useState(false);
  const [modoSelecao, setModoSelecao] = useState<ModoSelecao>("palavra");
  const [imagemSelecionada, setImagemSelecionada] = useState<ImagemPDF | null>(
    null,
  );
  const [modoImagem, setModoImagem] = useState<ModoImagem>(null);
  const [previaImagem, setPreviaImagem] = useState<Retangulo | null>(null);
  const arrastoImagem = useRef<ArrastoImagem | null>(null);
  const [novoTexto, setNovoTexto] = useState("");
  const [trechosPDFJS, setTrechosPDFJS] = useState<TrechoPDFJS[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");

  const [viewport, setViewport] = useState<ReturnType<
    pdfjs.PDFPageProxy["getViewport"]
  > | null>(null);

  const paginaAtual = paginas.find((item) => item.pagina === pagina);

  function atualizarHistorico() {
    setHistorico({ desfazer: desfazerRef.current.length, refazer: refazerRef.current.length });
  }

  function limparHistorico() {
    desfazerRef.current = [];
    refazerRef.current = [];
    atualizarHistorico();
  }

  // A versao anterior so entra no historico depois de uma edicao bem-sucedida.
  function registrarAlteracao(novosDados: Uint8Array) {
    const anteriores = dadosPDFRef.current;
    if (anteriores) guardarVersao(desfazerRef.current, { dados: anteriores, pagina });
    refazerRef.current = [];
    dadosPDFRef.current = novosDados;
    atualizarHistorico();
  }

  async function voltarHistorico(direcao: "desfazer" | "refazer") {
    if (carregando || !dadosPDFRef.current) return;
    const origem = direcao === "desfazer" ? desfazerRef.current : refazerRef.current;
    const destino = direcao === "desfazer" ? refazerRef.current : desfazerRef.current;
    const alvo = origem[origem.length - 1];
    if (!alvo) return;
    const atual = dadosPDFRef.current;
    setCarregando(true);
    setErro("");
    cancelarModoImagem();
    try {
      const api = (window as Window & { pdfstudio?: ApiEditor }).pdfstudio;
      if (!api?.mapearTextosPDF) throw new Error("Mecanismo de edição indisponível.");
      const mapa = await api.mapearTextosPDF(new Uint8Array(alvo.dados));
      if (!mapa.sucesso || !mapa.paginas) throw new Error(mapa.erro || "Não foi possível recuperar a versão.");
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(alvo.dados) }).promise;

      // So modifica as pilhas depois de carregar a versao por completo.
      origem.pop();
      guardarVersao(destino, { dados: atual, pagina: alvo.pagina });
      dadosPDFRef.current = alvo.dados;
      atualizarHistorico();
      setSelecionado(null);
      setImagemSelecionada(null);
      setNovoTexto("");
      setUniformizar(false);
      setViewport(null);
      setPagina(Math.min(alvo.pagina, pdf.numPages));
      setPaginas(mapa.paginas);
      setDocumento(pdf);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível recuperar a alteração.");
    } finally {
      setCarregando(false);
    }
  }

  function cancelarModoImagem() {
    arrastoImagem.current = null;
    setPreviaImagem(null);
    setModoImagem(null);
  }

  function retanguloImagem(item: ImagemPDF): Retangulo | null {
    if (!viewport) return null;
    const [a, b, c, d, e, f] = viewport.transform;
    const pontos = [
      [item.esquerda, item.inferior],
      [item.esquerda, item.superior],
      [item.direita, item.inferior],
      [item.direita, item.superior],
    ].map(([x, y]) => [a*x+c*y+e, b*x+d*y+f]);
    const xs = pontos.map(p => p[0]);
    const ys = pontos.map(p => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs)-x, h: Math.max(...ys)-y };
  }

  function pontoNaPagina(e: EventoPonteiro<HTMLElement>): Ponto | null {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!viewport || !rect || rect.width <= 0 || rect.height <= 0) return null;
    return { x: (e.clientX - rect.left) * viewport.width / rect.width,
      y: (e.clientY - rect.top) * viewport.height / rect.height };
  }

  function iniciarArrastoImagem(e: EventoPonteiro<HTMLElement>, canto?: [number, number]) {
    if (e.button !== 0 || carregando || arrastoImagem.current || !imagemSelecionada ||
        (modoImagem !== "mover" && modoImagem !== "redimensionar")) return;
    if (modoImagem === "redimensionar" && !canto) return;
    const ret = retanguloImagem(imagemSelecionada);
    const inicio = pontoNaPagina(e);
    if (!ret || !inicio || ret.w < 1 || ret.h < 1) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const [cx, cy] = canto ?? [1, 1];
    arrastoImagem.current = {
      id: e.pointerId, modo: modoImagem, inicio, ret,
      ancora: { x: ret.x + (1-cx)*ret.w, y: ret.y + (1-cy)*ret.h },
      canto: { x: ret.x + cx*ret.w, y: ret.y + cy*ret.h },
    };
    setPreviaImagem(ret);
  }

  function calcularArrasto(a: ArrastoImagem, ponto: Ponto) {
    const dx = ponto.x-a.inicio.x, dy = ponto.y-a.inicio.y;
    if (a.modo === "mover") return { ret: { ...a.ret, x: a.ret.x+dx, y: a.ret.y+dy }, escala: 1 };
    const vx = a.canto.x-a.ancora.x, vy = a.canto.y-a.ancora.y;
    const escala = Math.min(20, Math.max(0.05, 1+(dx*vx+dy*vy)/(vx*vx+vy*vy)));
    return { escala, ret: { x: a.ancora.x+(a.ret.x-a.ancora.x)*escala,
      y: a.ancora.y+(a.ret.y-a.ancora.y)*escala, w: a.ret.w*escala, h: a.ret.h*escala } };
  }

  function atualizarArrastoImagem(e: EventoPonteiro<HTMLElement>) {
    const a = arrastoImagem.current, ponto = pontoNaPagina(e);
    if (!a || a.id !== e.pointerId || !ponto) return;
    setPreviaImagem(calcularArrasto(a, ponto).ret);
  }

  function terminarArrastoImagem(e: EventoPonteiro<HTMLElement>) {
    const a = arrastoImagem.current, ponto = pontoNaPagina(e);
    if (!a || a.id !== e.pointerId) return;
    arrastoImagem.current = null;
    setPreviaImagem(null);
    if (!ponto || !viewport || Math.hypot(ponto.x-a.inicio.x, ponto.y-a.inicio.y) < 1) return;
    if (a.modo === "mover") {
      const p1 = viewport.convertToPdfPoint(a.inicio.x, a.inicio.y);
      const p2 = viewport.convertToPdfPoint(ponto.x, ponto.y);
      void transformarImagem({ acao: "mover", dx: p2[0]-p1[0], dy: p2[1]-p1[1] });
    } else {
      const [x,y] = viewport.convertToPdfPoint(a.ancora.x, a.ancora.y);
      const { escala } = calcularArrasto(a, ponto);
      if (Math.abs(escala-1) > 0.001) void transformarImagem({ acao: "redimensionar", escala, x, y });
    }
  }

  function cancelarArrastoImagem() {
    arrastoImagem.current = null;
    setPreviaImagem(null);
  }

  async function transformarImagem(operacao: OperacaoImagem) {
    if (!imagemSelecionada || !dadosPDFRef.current || carregando) return;
    const indice = imagemSelecionada.indice;
    setCarregando(true);
    setErro("");
    cancelarModoImagem();
    try {
      const api = (window as Window & { pdfstudio?: ApiEditor }).pdfstudio;
      if (!api?.transformarImagemPDF) throw new Error("Mecanismo de edição de imagem indisponível.");
      const resultado = await api.transformarImagemPDF(new Uint8Array(dadosPDFRef.current), pagina, indice, operacao);
      if (!resultado.sucesso || !resultado.dados) throw new Error(resultado.erro || "Não foi possível editar a imagem.");
      const dados = new Uint8Array(resultado.dados);
      const mapa = await api.mapearTextosPDF(new Uint8Array(dados));
      if (!mapa.sucesso || !mapa.paginas) throw new Error("Não foi possível atualizar o documento.");
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(dados) }).promise;
      registrarAlteracao(dados);
      setViewport(null);
      setDocumento(pdf);
      setPaginas(mapa.paginas);
      setImagemSelecionada(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível editar a imagem.");
    } finally {
      setCarregando(false);
    }
  }

  const retImagemAtiva = imagemSelecionada && (modoImagem === "mover" || modoImagem === "redimensionar")
    ? previaImagem ?? retanguloImagem(imagemSelecionada) : null;

  const estiloBotaoImagem = (ativo = false, excluir = false) => ({
    width: "100%", padding: 12, borderRadius: 12,
    border: ativo ? "1px solid #2563EB" : "1px solid #B8CFDC",
    background: ativo ? "#DBEAFE" : "#FFFFFF", color: excluir ? "#DC2626" : "#183344",
    fontFamily: "Poppins, sans-serif", fontSize: 13,
    cursor: carregando ? "wait" : "pointer",
  });


  async function abrirPDF(arquivo: File) {
    setCarregando(true);
    setErro("");
    cancelarModoImagem();
    setUniformizar(false);
    setSelecionado(null);
    setPaginas([]);
    setViewport(null);
    dadosPDFRef.current = null;
    limparHistorico();
    setDocumento(null);

    try {
      const dados = new Uint8Array(await arquivo.arrayBuffer());

      const api = (
        window as Window & {
          pdfstudio?: ApiEditor;
        }
      ).pdfstudio;

      if (!api?.mapearTextosPDF) {
        throw new Error("Abra o StudioPlus pelo Electron.");
      }

      const resultado = await api.mapearTextosPDF(new Uint8Array(dados));

      if (!resultado.sucesso || !resultado.paginas) {
        throw new Error(
          resultado.erro || "Não foi possível identificar os textos.",
        );
      }

      const pdf = await pdfjs.getDocument({
        data: new Uint8Array(dados),
      }).promise;

      dadosPDFRef.current = new Uint8Array(dados);

      setDocumento(pdf);
      setPaginas(resultado.paginas);
      setNome(arquivo.name);
      setPagina(1);
      setZoom(1);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível abrir o PDF.");
    } finally {
      setCarregando(false);
    }
  }

  async function substituirImagem() {
    if (!imagemSelecionada || !dadosPDFRef.current || carregando) {
      return;
    }

    cancelarModoImagem();
    const indice = imagemSelecionada.indice;
    const numeroPagina = pagina;
    const dadosOriginais = new Uint8Array(dadosPDFRef.current);

    const input = document.createElement("input");

    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/bmp";

    input.onchange = async () => {
      const arquivo = input.files?.[0];

      if (!arquivo) return;

      setCarregando(true);
      setErro("");

      try {
        const api = (
          window as Window & {
            pdfstudio?: ApiEditor;
          }
        ).pdfstudio;

        if (!api?.substituirImagemPDF) {
          throw new Error("Mecanismo de substituição indisponível.");
        }

        const imagem = new Uint8Array(await arquivo.arrayBuffer());

        const resultado = await api.substituirImagemPDF(
          dadosOriginais,
          numeroPagina,
          indice,
          imagem,
        );

        if (!resultado.sucesso || !resultado.dados) {
          throw new Error(
            resultado.erro || "Não foi possível substituir a imagem.",
          );
        }

        const dadosAtualizados = new Uint8Array(resultado.dados);

        const mapa = await api.mapearTextosPDF(
          new Uint8Array(dadosAtualizados),
        );

        if (!mapa.sucesso || !mapa.paginas) {
          throw new Error("Não foi possível atualizar o documento.");
        }

        const pdf = await pdfjs.getDocument({
          data: new Uint8Array(dadosAtualizados),
        }).promise;

        registrarAlteracao(dadosAtualizados);

        setViewport(null);
        setDocumento(pdf);
        setPaginas(mapa.paginas);
        setImagemSelecionada(null);
        setUniformizar(false);
        setSelecionado(null);
      } catch (e) {
        setErro(
          e instanceof Error ? e.message : "Erro ao substituir a imagem.",
        );
      } finally {
        setCarregando(false);
      }
    };

    input.click();
  }

  async function salvarPDF() {
    if (!dadosPDFRef.current || carregando) return;

    setCarregando(true);
    setErro("");

    try {
      const api = (window as Window & { pdfstudio?: ApiEditor }).pdfstudio;

      if (!api?.salvarPDFEditado) {
        throw new Error("Mecanismo de salvamento indisponível.");
      }

      const resultado = await api.salvarPDFEditado(
        new Uint8Array(dadosPDFRef.current),
        nome,
      );

      if (resultado.cancelado) return;

      if (!resultado.sucesso) {
        throw new Error(resultado.erro || "Não foi possível salvar o PDF.");
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao salvar PDF.");
    } finally {
      setCarregando(false);
    }
  }

  async function buscarFonte() {
    if (!selecionado?.nomeFonte || carregando) return;
    setErro("");
    try {
      const api = (window as Window & { pdfstudio?: ApiEditor }).pdfstudio;
      if (!api?.buscarFontePDF) throw new Error("Busca de fontes indisponível.");
      const resultado = await api.buscarFontePDF(selecionado.nomeFonte);
      if (!resultado.sucesso) throw new Error(resultado.erro || "Falha ao buscar fonte.");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao buscar fonte.");
    }
  }

  async function baixarFonte() {
    if (!selecionado || carregando || selecionado.fonteDisponivel) return;
    const nomeFonte = selecionado.nomeFonte;
    setCarregando(true);
    setErro("");
    try {
      const api = (window as Window & { pdfstudio?: ApiEditor }).pdfstudio;
      if (!api?.baixarFontePDF) throw new Error("Download de fontes indisponível.");
      const resultado = await api.baixarFontePDF(nomeFonte);
      if (!resultado.sucesso) throw new Error(resultado.erro || "Falha ao baixar fonte.");
      setPaginas(atuais => atuais.map(p => ({ ...p, textos: p.textos.map(t => t.nomeFonte === nomeFonte ? { ...t, fonteDisponivel: true } : t) })));
      setSelecionado(atual => atual?.nomeFonte === nomeFonte ? { ...atual, fonteDisponivel: true } : atual);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao baixar fonte.");
    } finally {
      setCarregando(false);
    }
  }

  async function importarFonte() {
    if (!selecionado || carregando) return;
    const nomeFonte = selecionado.nomeFonte;
    setCarregando(true);
    setErro("");
    try {
      const api = (window as Window & { pdfstudio?: ApiEditor }).pdfstudio;
      if (!api?.importarFontePDF) throw new Error("Importação indisponível.");
      const resultado = await api.importarFontePDF(nomeFonte);
      if (resultado.cancelado) return;
      if (!resultado.sucesso) throw new Error(resultado.erro || "Falha ao importar fonte.");
      setPaginas(atuais => atuais.map(p => ({ ...p, textos: p.textos.map(t => t.nomeFonte === nomeFonte ? { ...t, fonteDisponivel: true } : t) })));
      setSelecionado(atual => atual?.nomeFonte === nomeFonte ? { ...atual, fonteDisponivel: true } : atual);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao importar fonte.");
    } finally {
      setCarregando(false);
    }
  }

  async function reconhecerTextoSelecionado() {
    if (!documento || !selecionado || carregando) return;
    const alvo = selecionado;
    const numero = pagina;
    setCarregando(true);
    setErro("");
    try {
      const api = (window as Window & { pdfstudio?: ApiEditor }).pdfstudio;
      if (!api?.reconhecerOCR) throw new Error("OCR indisponível.");
      const folha = await documento.getPage(numero);
      const area = folha.getViewport({ scale: 4 });
      const [a, b, c, d, e, f] = area.transform;
      const pontos = [alvo.esquerda, alvo.direita].flatMap(x =>
        [alvo.inferior, alvo.superior].map(y => [a*x+c*y+e, b*x+d*y+f])
      );
      const x = Math.max(0, Math.floor(Math.min(...pontos.map(p => p[0])) - 4));
      const y = Math.max(0, Math.floor(Math.min(...pontos.map(p => p[1])) - 4));
      const largura = Math.min(Math.ceil(area.width), Math.ceil(Math.max(...pontos.map(p => p[0])) + 4)) - x;
      const altura = Math.min(Math.ceil(area.height), Math.ceil(Math.max(...pontos.map(p => p[1])) + 4)) - y;
      if (largura <= 0 || altura <= 0 || largura * altura > 16000000) throw new Error("Região inválida para OCR.");
      const recorte = document.createElement("canvas");
      recorte.width = largura + 48;
      recorte.height = altura + 48;
      await folha.render({ canvas: recorte, viewport: area, transform: [1, 0, 0, 1, 24-x, 24-y] }).promise;
      const imagem = document.createElement("canvas");
      imagem.width = largura + 48;
      imagem.height = altura + 48;
      const ctx = imagem.getContext("2d");
      if (!ctx) throw new Error("Não foi possível capturar o texto.");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, imagem.width, imagem.height);
      ctx.drawImage(recorte, 24, 24, largura, altura, 24, 24, largura, altura);
      const blob = await new Promise<Blob>((resolve, reject) => imagem.toBlob(b => b ? resolve(b) : reject(new Error("Falha ao gerar imagem.")), "image/png"));
      const resultado = await api.reconhecerOCR(new Uint8Array(await blob.arrayBuffer()), "por");
      const texto = resultado.texto?.trim().replace(/\s+/g, " ");
      if (!resultado.sucesso || !texto) throw new Error(resultado.erro || "Nenhum texto reconhecido.");
      setSelecionado(atual => atual === alvo ? { ...atual, texto } : atual);
      setNovoTexto(texto);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro no OCR.");
    } finally {
      setCarregando(false);
    }
  }

  async function aplicarAlteracao() {
    if (
      !selecionado ||
      !dadosPDFRef.current ||
      !novoTexto.trim() ||
      carregando
    ) {
      return;
    }

    setCarregando(true);
    setErro("");

    try {
      const api = (
        window as Window & {
          pdfstudio?: ApiEditor;
        }
      ).pdfstudio;

      if (!api?.editarTextoPDF) {
        throw new Error("Mecanismo de edição indisponível.");
      }

      const resultado = await api.editarTextoPDF(
        new Uint8Array(dadosPDFRef.current),
        pagina,
        selecionado.bloco ? { ...selecionado.bloco, refluir: modoSelecao === "paragrafo" && selecionado.bloco.linhas.length > 1, uniformizar } : selecionado.indice,
        novoTexto,
        alinhamento,
      );

      if (!resultado.sucesso || !resultado.dados) {
        throw new Error(resultado.erro || "Não foi possível alterar o texto.");
      }

      const dadosAtualizados = new Uint8Array(resultado.dados);

      const mapa = await api.mapearTextosPDF(new Uint8Array(dadosAtualizados));

      if (!mapa.sucesso || !mapa.paginas) {
        throw new Error("Não foi possível atualizar os textos.");
      }

      const pdf = await pdfjs.getDocument({
        data: new Uint8Array(dadosAtualizados),
      }).promise;

      registrarAlteracao(dadosAtualizados);

      setViewport(null);
      setDocumento(pdf);
      setPaginas(mapa.paginas);
      setUniformizar(false);
      setSelecionado(null);
      setNovoTexto("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao editar o PDF.");
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    return () => {
      if (documento) {
        void documento.cleanup().catch(() => {});
      }
    };
  }, [documento]);

  useEffect(() => {
    if (!documento) return;

    let cancelado = false;
    let tarefa: pdfjs.RenderTask | undefined;

    setUniformizar(false);

    setSelecionado(null);
    setImagemSelecionada(null);
    cancelarModoImagem();
    setTrechosPDFJS([]);
    setViewport(null);

    async function renderizar() {
      try {
        const folha = await documento!.getPage(pagina);
        const canvas = canvasRef.current;

        if (cancelado || !canvas) return;

        const area = folha.getViewport({
          scale: zoom,
        });

        const proporcao = window.devicePixelRatio || 1;

        canvas.width = Math.ceil(area.width * proporcao);

        canvas.height = Math.ceil(area.height * proporcao);

        canvas.style.width = `${area.width}px`;
        canvas.style.height = `${area.height}px`;

        tarefa = folha.render({
          canvas,
          viewport: area,
          transform:
            proporcao !== 1 ? [proporcao, 0, 0, proporcao, 0, 0] : undefined,
        });

        await tarefa.promise;

        let trechos: TrechoPDFJS[] = [];
        try {
          const conteudo = await folha.getTextContent();
          trechos = conteudo.items.flatMap((item) =>
            "str" in item ? [item] : [],
          );
        } catch {
          // Mantém a extração do PDFium se o PDF.js falhar.
        }

        if (!cancelado) {
          setTrechosPDFJS(trechos);
          setViewport(area);
        }
      } catch {
        if (!cancelado) {
          setErro("Não foi possível renderizar a página.");
        }
      }
    }

    void renderizar();

    return () => {
      cancelado = true;
      tarefa?.cancel();
    };
  }, [documento, pagina, zoom]);

  return (
    <div className="leitor-pdf">
      <header className="leitor-cabecalho">
        <button onClick={onVoltar}>
          <ArrowLeft size={22} />
        </button>

        <div className="leitor-nome">
          <h2>Editar PDF</h2>
          <p>{nome || "Selecione um documento"}</p>
        </div>

        <button
          disabled={carregando}
          onClick={() => arquivoRef.current?.click()}
        >
          <FolderOpen size={22} />
          Abrir PDF
        </button>

        <button onClick={salvarPDF} disabled={!documento || carregando}>
          <Save size={22} />
          Salvar PDF
        </button>

        <input
          ref={arquivoRef}
          type="file"
          accept=".pdf,application/pdf"
          hidden
          onChange={(e) => {
            const arquivo = e.target.files?.[0];

            if (arquivo) {
              void abrirPDF(arquivo);
            }

            e.target.value = "";
          }}
        />
      </header>

      {documento && (
        <div className="leitor-barra">
          <button disabled={carregando || pagina <= 1} onClick={() => setPagina(pagina - 1)}>
            <ChevronLeft size={22} />
          </button>

          <span>
            {pagina} / {documento.numPages}
          </span>

          <button
            disabled={carregando || pagina >= documento.numPages}
            onClick={() => setPagina(pagina + 1)}
          >
            <ChevronRight size={22} />
          </button>

          <div className="leitor-separador" />

          <button disabled={carregando} onClick={() => setZoom(Math.max(0.25, zoom - 0.25))}>
            <ZoomOut size={22} />
          </button>

          <span>{Math.round(zoom * 100)}%</span>

          <button disabled={carregando} onClick={() => setZoom(Math.min(4, zoom + 0.25))}>
            <ZoomIn size={22} />
          </button>

          <div className="leitor-separador" />

          <button title="Desfazer última alteração" aria-label="Desfazer última alteração"
            disabled={carregando || historico.desfazer === 0}
            onClick={() => void voltarHistorico("desfazer")}>
            <Undo2 size={21} /> Desfazer
          </button>
          <button title="Refazer alteração" aria-label="Refazer alteração"
            disabled={carregando || historico.refazer === 0}
            onClick={() => void voltarHistorico("refazer")}>
            <Redo2 size={21} /> Refazer
          </button>
          <div className="leitor-separador" />

          <select aria-label="Modo de seleção" value={modoSelecao} disabled={carregando} onChange={(e) => {
            setModoSelecao(e.target.value as ModoSelecao);
            setUniformizar(false);
            setSelecionado(null);
            setImagemSelecionada(null);
            cancelarModoImagem();
            setNovoTexto("");
            setErro("");
          }} style={{ padding: "8px 12px", borderRadius: 10, background: "#FFFFFF", color: "#183344", border: "1px solid #B8CFDC", fontFamily: "Poppins, sans-serif" }}>
            <option value="palavra">Palavra / trecho</option>
            <option value="linha">Linha</option>
            <option value="paragrafo">Parágrafo</option>
          </select>
        </div>
      )}

      <div
        style={{
          display: "flex",
          flex: 1,
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        <div
          className="leitor-area"
          style={{
            flex: 1,
            minWidth: 0,
            overflow: "auto",
            display: "block",
            padding: 24,
          }}
        >
          {carregando && (
            <div className="leitor-vazio">
              <p>Processando documento...</p>
            </div>
          )}

          {erro && <div className="leitor-erro">{erro}</div>}

          {!documento && !carregando && (
            <div className="leitor-vazio">
              <FilePenLine size={65} strokeWidth={1.3} />

              <h2>Editar documento PDF</h2>

              <p>Abra um PDF para selecionar seus textos.</p>

              <button onClick={() => arquivoRef.current?.click()}>
                Selecionar PDF
              </button>
            </div>
          )}

          {documento && (
            <div
              style={{
                position: "relative",
                width: "max-content",
                margin: "0 auto",
                background: "#FFFFFF",
                boxShadow: "0 4px 18px rgba(0,0,0,0.25)",
              }}
            >
              <canvas ref={canvasRef} style={{ display: "block" }} />

              {viewport &&
                paginaAtual?.imagens?.map((item) => {
                  const [a, b, c, d, e, f] = viewport.transform;

                  const x1 = a * item.esquerda + c * item.inferior + e;
                  const y1 = b * item.esquerda + d * item.inferior + f;

                  const x2 = a * item.direita + c * item.superior + e;
                  const y2 = b * item.direita + d * item.superior + f;

                  const ativo = imagemSelecionada?.indice === item.indice;

                  return (
                    <button
                      key={`imagem-${item.indice}`}
                      title="Selecionar imagem"
                      aria-label="Selecionar imagem"
                      disabled={carregando}
                      onClick={() => {
                        setErro("");
                        setUniformizar(false);
                        setSelecionado(null);
                        cancelarModoImagem();
                        setImagemSelecionada(item);
                      }}
                      style={{
                        position: "absolute",
                        left: Math.min(x1, x2),
                        top: Math.min(y1, y2),
                        width: Math.max(1, Math.abs(x2 - x1)),
                        height: Math.max(1, Math.abs(y2 - y1)),
                        padding: 0,
                        margin: 0,
                        borderRadius: 2,
                        border: ativo
                          ? "2px solid #16A34A"
                          : "1px solid rgba(22,163,74,0.45)",
                        background: ativo
                          ? "rgba(22,163,74,0.15)"
                          : "transparent",
                        cursor: "pointer",
                        boxSizing: "border-box",
                      }}
                    />
                  );
                })}

              {viewport &&
                paginaAtual?.textos.map((item) => {
                  const [a, b, c, d, e, f] = viewport.transform;

                  const x1 = a * item.esquerda + c * item.inferior + e;
                  const y1 = b * item.esquerda + d * item.inferior + f;

                  const x2 = a * item.direita + c * item.superior + e;
                  const y2 = b * item.direita + d * item.superior + f;

                  const ativo = selecionado?.bloco ? selecionado.bloco.linhas.some(l => l.includes(item.indice)) : selecionado?.indice === item.indice;

                  return (
                    <button
                      key={item.indice}
                      title={item.texto}
                      aria-label={item.texto}
                      disabled={carregando}
                      onClick={() => {
                        setImagemSelecionada(null);
                        cancelarModoImagem();
                        setErro("");
                        const alvo = selecionarGrupo(item, paginaAtual?.textos ?? [], modoSelecao, trechosPDFJS);
                        setUniformizar(false);
                        setAlinhamento("automatico");
                        setSelecionado(alvo);
                        setNovoTexto(alvo.texto);
                      }}
                      style={{
                        position: "absolute",
                        left: Math.min(x1, x2),
                        top: Math.min(y1, y2),
                        width: Math.max(1, Math.abs(x2 - x1)),
                        height: Math.max(1, Math.abs(y2 - y1)),
                        padding: 0,
                        margin: 0,
                        borderRadius: 2,
                        border: ativo
                          ? "2px solid #2563EB"
                          : "1px solid rgba(37,99,235,0.35)",
                        background: ativo
                          ? "rgba(37,99,235,0.18)"
                          : "rgba(37,99,235,0.03)",
                        cursor: "text",
                        boxSizing: "border-box",
                      }}
                    />
                  );
                })}

              {retImagemAtiva && viewport && (
                <div
                  onPointerDown={(e) => iniciarArrastoImagem(e)}
                  onPointerMove={atualizarArrastoImagem}
                  onPointerUp={terminarArrastoImagem}
                  onPointerCancel={cancelarArrastoImagem}
                  onLostPointerCapture={cancelarArrastoImagem}
                  style={{
                    position: "absolute", zIndex: 5, left: retImagemAtiva.x, top: retImagemAtiva.y,
                    width: retImagemAtiva.w, height: retImagemAtiva.h,
                    border: "2px dashed #2563EB", background: "rgba(37,99,235,0.12)",
                    boxSizing: "border-box", touchAction: "none", userSelect: "none",
                    cursor: modoImagem === "mover" ? "move" : "default",
                  }}
                >
                  {modoImagem === "redimensionar" &&
                    ([[0,0], [1,0], [0,1], [1,1]] as [number,number][]).map(([cx,cy]) => (
                      <button key={`${cx}-${cy}`} title="Arraste para redimensionar"
                        aria-label="Alça de redimensionamento"
                        onPointerDown={(e) => iniciarArrastoImagem(e, [cx,cy])}
                        style={{ position: "absolute", left: `${cx*100}%`, top: `${cy*100}%`,
                          width: 14, height: 14, margin: 0, padding: 0,
                          transform: "translate(-50%, -50%)", borderRadius: 3,
                          border: "2px solid #FFFFFF", background: "#2563EB",
                          cursor: cx === cy ? "nwse-resize" : "nesw-resize", touchAction: "none" }}
                      />
                    ))}
                </div>
              )}
            </div>
          )}
        </div>

        {documento && (
          <aside
            style={{
              width: 290,
              flexShrink: 0,
              padding: 20,
              overflow: "auto",
              background: "#EAF4FA",
              color: "#183344",
              borderLeft: "1px solid #B8CFDC",
              fontFamily: "Poppins, sans-serif",
            }}
          >
            <h3>{imagemSelecionada ? "Editar imagem" : "Editar texto"}</h3>

            {imagemSelecionada ? (
              <div style={{ display: "grid", gap: 12 }}>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: "#FFFFFF",
                    fontSize: 13,
                  }}
                >
                  <strong>Imagem selecionada</strong>

                  <p>Largura: {imagemSelecionada.largura.toFixed(1)} pt</p>

                  <p>Altura: {imagemSelecionada.altura.toFixed(1)} pt</p>
                </div>

                <button disabled={carregando} onClick={() => void substituirImagem()} style={estiloBotaoImagem()}>
                  Substituir imagem
                </button>
                {([
                  ["mover", "Movimentar imagem"],
                  ["redimensionar", "Redimensionar imagem"],
                  ["girar", "Girar imagem"],
                  ["excluir", "Excluir imagem"],
                ] as const).map(([modo, titulo]) => (
                  <button key={modo} disabled={carregando}
                    onClick={() => {
                      cancelarModoImagem();
                      setErro("");
                      setModoImagem(modoImagem === modo ? null : modo);
                    }}
                    style={estiloBotaoImagem(modoImagem === modo, modo === "excluir")}>
                    {titulo}
                  </button>
                ))}

                {(modoImagem === "mover" || modoImagem === "redimensionar") && (
                  <div style={{ background: "#FFFFFF", padding: 12, borderRadius: 12, fontSize: 12 }}>
                    <p>{modoImagem === "mover" ? "Arraste a seleção azul para a nova posição." : "Arraste uma das quatro alças. A proporção será preservada."}</p>
                    <p>A alteração será aplicada ao soltar o mouse.</p>
                    <button onClick={cancelarModoImagem} style={estiloBotaoImagem()}>Cancelar</button>
                  </div>
                )}
                {modoImagem === "girar" && (
                  <div style={{ background: "#FFFFFF", padding: 12, borderRadius: 12, display: "grid", gap: 8 }}>
                    <strong style={{ fontSize: 13 }}>Girar no sentido horário</strong>
                    {([90, 180, 270] as const).map(angulo => (
                      <button key={angulo} disabled={carregando} onClick={() => void transformarImagem({ acao: "girar", angulo })} style={estiloBotaoImagem()}>
                        {angulo}°
                      </button>
                    ))}
                    <button onClick={cancelarModoImagem} style={estiloBotaoImagem()}>Cancelar</button>
                  </div>
                )}
                {modoImagem === "excluir" && (
                  <div role="alert" style={{ background: "#FFFFFF", padding: 12, borderRadius: 12, display: "grid", gap: 8, fontSize: 13 }}>
                    <strong>Excluir esta imagem?</strong>
                    <p>A imagem será removida desta página. O PDF original permanece intacto até salvar.</p>
                    <button disabled={carregando} onClick={() => void transformarImagem({ acao: "excluir" })} style={{ ...estiloBotaoImagem(), background: "#DC2626", color: "#FFFFFF" }}>
                      Confirmar exclusão
                    </button>
                    <button onClick={cancelarModoImagem} style={estiloBotaoImagem()}>Cancelar</button>
                  </div>
                )}
              </div>
            ) : !selecionado ? (
              <p style={{ fontSize: 13 }}>
                Selecione um texto diretamente no PDF.
              </p>
            ) : (
              <>
                <p style={{ fontSize: 12 }}>{selecionado.bloco ? `Texto original · ${selecionado.bloco.linhas.length} linha(s)` : "Texto original"}</p>
                <p style={{ fontSize: 11, color: "#526B79" }}>
                  Confira o texto extraído com o documento antes de editar.
                </p>

                <div
                  style={{
                    padding: 12,
                    borderRadius: 12,
                    background: "#FFFFFF",
                    fontSize: 13,
                    overflowWrap: "anywhere",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {selecionado.texto}
                </div>

                {!selecionado.bloco && <button disabled={carregando} onClick={() => void reconhecerTextoSelecionado()} style={{ width: "100%", marginTop: 10, padding: 10, borderRadius: 12, border: "1px solid #B8CFDC", background: "#FFFFFF", color: "#183344", fontFamily: "Poppins, sans-serif", cursor: carregando ? "wait" : "pointer" }}>
                  Reconhecer texto (OCR)
                </button>}

                <div style={{ marginTop: 14, padding: 12, borderRadius: 12, background: "#FFFFFF", fontSize: 13, overflowWrap: "anywhere" }}>
                  <strong>Fonte original</strong>
                  <p>{selecionado.fontesMistas ? "Fontes / tamanhos mistos" : selecionado.nomeFonte || "Desconhecida"}</p>
                  <p style={{ color: selecionado.fonteDisponivel ? "#15803D" : "#B45309" }}>
                    {selecionado.fonteDisponivel ? "Arquivo da fonte localizado" : "Arquivo da fonte não localizado"}
                  </p>
                </div>

                {!selecionado.fonteDisponivel && !selecionado.bloco && (
                  <button disabled={carregando} onClick={() => void baixarFonte()} style={{ width: "100%", marginTop: 10, padding: 10, borderRadius: 12, border: "1px solid #B8CFDC", background: "#2563EB", color: "#FFFFFF", fontFamily: "Poppins, sans-serif", cursor: carregando ? "wait" : "pointer" }}>
                    {carregando ? "Processando..." : "Baixar fonte automaticamente"}
                  </button>
                )}

                {!selecionado.fonteDisponivel && !selecionado.bloco && (
                  <button disabled={carregando} onClick={() => void importarFonte()} style={{ width: "100%", marginTop: 10, padding: 10, borderRadius: 12, border: "1px solid #B8CFDC", background: "#FFFFFF", color: "#183344", fontFamily: "Poppins, sans-serif" }}>
                    Importar fonte (.ttf)
                  </button>
                )}

                {!selecionado.fonteDisponivel && !selecionado.bloco && (
                  <button disabled={carregando || !selecionado.nomeFonte} onClick={() => void buscarFonte()} style={{ width: "100%", marginTop: 10, padding: 10, borderRadius: 12, border: "1px solid #B8CFDC", background: "#FFFFFF", color: "#183344", fontFamily: "Poppins, sans-serif", cursor: "pointer" }}>
                    Buscar fonte no Google Fonts
                  </button>
                )}

                <p style={{ fontSize: 12, marginTop: 20 }}>Novo texto</p>
                {selecionado.bloco && <p style={{ fontSize: 11, color: "#526B79" }}>
                  {modoSelecao === "paragrafo" && selecionado.bloco.linhas.length > 1 ? "O texto será distribuído automaticamente nas linhas existentes. Para redistribuir estilos mistos, autorize a uniformização abaixo." : "Mantenha o texto dentro do espaço livre da linha. Use Palavra para preservar estilos mistos."}
                </p>}

                {selecionado.bloco && selecionado.bloco.linhas.length > 1 && modoSelecao === "paragrafo" && (
                  <label style={{ display: "flex", alignItems: "flex-start", gap: 8, margin: "10px 0", fontSize: 12, color: "#183344" }}>
                    <input type="checkbox" checked={uniformizar} disabled={carregando} onChange={(e) => setUniformizar(e.target.checked)} />
                    <span>Uniformizar formatação (usar a fonte, tamanho e cor do primeiro trecho do parágrafo)</span>
                  </label>
                )}

                <label style={{ display: "grid", gap: 6, fontSize: 12, margin: "8px 0 12px" }}>
                  Alinhamento
                  <select value={alinhamento} disabled={carregando || selecionado.horizontal === false}
                    onChange={e => setAlinhamento(e.target.value as Alinhamento)}
                    style={{ padding: 10, width: "100%", borderRadius: 10, border: "1px solid #9CB9CB", background: "#FFFFFF", color: "#183344", fontFamily: "Poppins, sans-serif" }}>
                    <option value="automatico">Automático (preservar original)</option>
                    <option value="esquerda">À esquerda</option>
                    <option value="centro">Centralizado</option>
                    <option value="direita">À direita</option>
                  </select>
                </label>

                <textarea
                  value={novoTexto}
                  onChange={(e) => setNovoTexto(e.target.value)}
                  style={{
                    width: "100%",
                    minHeight: 120,
                    padding: 12,
                    borderRadius: 12,
                    border: "1px solid #9CB9CB",
                    background: "#FFFFFF",
                    color: "#183344",
                    fontFamily: "Poppins, sans-serif",
                    resize: "vertical",
                    boxSizing: "border-box",
                  }}
                />

                <p style={{ fontSize: 12 }}>
                  {selecionado.fontesMistas ? "Tamanhos variados" : `Tamanho: ${selecionado.fonte.toFixed(1)} pt`}
                </p>

                {selecionado.bloco && !selecionado.fonteDisponivel && <p style={{ fontSize: 12, color: "#B45309" }}>Localize as fontes faltantes no modo Palavra antes de editar o bloco.</p>}
                {erro && <p role="alert" style={{ fontSize: 12, color: "#B91C1C", overflowWrap: "anywhere" }}>{erro}</p>}
                <button
                  onClick={() => void aplicarAlteracao()}
                  disabled={
                    carregando ||
                    !novoTexto.trim() ||
                    !selecionado.fonteDisponivel ||
                    novoTexto === selecionado.texto
                  }
                  style={{
                    width: "100%",
                    padding: 12,
                    border: "none",
                    borderRadius: 12,
                    background: "#2563EB",
                    color: "#FFFFFF",
                    fontFamily: "Poppins, sans-serif",
                    cursor: carregando ? "wait" : "pointer",
                    opacity:
                      carregando ||
                      !novoTexto.trim() ||
                      !selecionado.fonteDisponivel ||
                      novoTexto === selecionado.texto
                        ? 0.5
                        : 1,
                  }}
                >
                  {carregando ? "Aplicando alteração..." : "Aplicar alteração"}
                </button>
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
