import { useEffect, useState } from "react";
import {
  BookOpen,
  Image,
  Crop,
  Maximize,
  Minimize,
  Eraser,
  FlipHorizontal,
  Stamp,
  SlidersHorizontal,
  Images,
  FileText,
  FileImage,
  FileType,
  FileSpreadsheet,
  Presentation,
  Settings,
  ArrowLeft,
  Files,
  Scissors,
  RotateCw,
  LockKeyhole,
  ScanText,
  Eye,
  EyeOff,
  FolderOpen,
  RefreshCw,
  X,
  FilePenLine,
} from "lucide-react";

import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";

import logo from "./assets/pdf-icon.png";
import foto from "./assets/foto-jose.png";
import rubrica from "./assets/rubrica-dark.png";
import "./App.css";
import Leitor, { type ArquivoPDF } from "./Leitor";
import EditarPDF from "./EditarPDF";
import OCR from "./OCR";
import RecortarImagem from "./RecortarImagem";
import RedimensionarImagem from "./RedimensionarImagem";
import ComprimirImagem from "./ComprimirImagem";
import RemoverFundo from "./RemoverFundo";
import GirarImagem from "./GirarImagem";
import GirarPDF from "./GirarPDF";
import EspelharImagem from "./EspelharImagem";
import MarcaDagua from "./MarcaDagua";
import AjustarImagem from "./AjustarImagem";

import {
  carregarImagem,
  converterImagem,
  salvarImagem,
  type FormatoImagem,
} from "./services/imagens";

import {
  imagensParaPDF,
  baixarPDF,
  textoParaPDF,
  pdfParaImagens,
  baixarImagem,
  pdfParaWord,
  wordParaPDF,
  baixarWord,
  excelParaPDF,
  powerpointParaPDF,
  unirPDFs,
  dividirPDF,
} from "./services/pdf";

const conversoes = [
  {
    titulo: "Ler PDF",
    descricao: "Abrir e visualizar documentos",
    icone: BookOpen,
    cor: "#67E8F9",
  },
  {
    titulo: "Imagens para PDF",
    descricao: "Converter JPG e PNG",
    icone: Images,
    cor: "#F87171",
  },
  {
    titulo: "Texto digitado para PDF",
    descricao: "Criar PDF a partir de texto",
    icone: FileText,
    cor: "#F87171",
  },
  {
    titulo: "TXT para PDF",
    descricao: "Converter arquivos de texto",
    icone: FileType,
    cor: "#F87171",
  },
  {
    titulo: "PDF para JPG",
    descricao: "Converter páginas em JPG",
    icone: FileImage,
    cor: "#FBBF24",
  },
  {
    titulo: "PDF para PNG",
    descricao: "Converter páginas em PNG",
    icone: FileImage,
    cor: "#FBBF24",
  },
  {
    titulo: "PDF para Word",
    descricao: "Converter documentos para DOCX",
    icone: FileText,
    cor: "#60A5FA",
  },
  {
    titulo: "Word para PDF",
    descricao: "Converter documentos DOCX",
    icone: FileText,
    cor: "#60A5FA",
  },
  {
    titulo: "Excel para PDF",
    descricao: "Converter planilhas",
    icone: FileSpreadsheet,
    cor: "#4ADE80",
  },
  {
    titulo: "PowerPoint para PDF",
    descricao: "Converter apresentações",
    icone: Presentation,
    cor: "#FB923C",
  },
];

const ferramentas = [
  {
    titulo: "Unir PDFs",
    descricao: "Combinar vários documentos",
    icone: Files,
    cor: "#67E8F9",
  },
  {
    titulo: "Dividir PDF",
    descricao: "Separar páginas de documentos",
    icone: Scissors,
    cor: "#FBBF24",
  },
  {
    titulo: "Girar páginas",
    descricao: "Alterar orientação das páginas",
    icone: RotateCw,
    cor: "#60A5FA",
  },
  {
    titulo: "Proteger PDF",
    descricao: "Proteger documento com senha",
    icone: LockKeyhole,
    cor: "#C084FC",
  },
  {
    titulo: "OCR de PDF",
    descricao: "Reconhecer textos em documentos digitalizados",
    icone: ScanText,
    cor: "#C4B5FD",
  },
  {
    titulo: "Editar PDF",
    descricao: "Modificar textos e imagens do documento",
    icone: FilePenLine,
    cor: "#34D399",
  },
];

const imagens = [
  {
    titulo: "Visualizar imagens",
    descricao: "Abra e visualize suas imagens",
    icone: Image,
    cor: "#2563EB",
  },
  {
    titulo: "Converter para JPG",
    descricao: "Converta imagens para JPG",
    icone: FileImage,
    cor: "#EA580C",
  },
  {
    titulo: "Converter para PNG",
    descricao: "Converta imagens para PNG",
    icone: FileImage,
    cor: "#059669",
  },
  {
    titulo: "Converter para WEBP",
    descricao: "Converta imagens para WEBP",
    icone: FileImage,
    cor: "#7C3AED",
  },
  {
    titulo: "Converter para ICO",
    descricao: "Crie ícones para Windows",
    icone: FileType,
    cor: "#0891B2",
  },
  {
    titulo: "Converter para PDF",
    descricao: "Transforme imagens em PDF",
    icone: FileText,
    cor: "#DC2626",
  },
  {
    titulo: "Recortar imagem",
    descricao: "Selecione a área desejada",
    icone: Crop,
    cor: "#2563EB",
  },
  {
    titulo: "Redimensionar",
    descricao: "Altere as dimensões da imagem",
    icone: Maximize,
    cor: "#059669",
  },
  {
    titulo: "Comprimir imagem",
    descricao: "Reduza o tamanho do arquivo",
    icone: Minimize,
    cor: "#EA580C",
  },
  {
    titulo: "Remover fundo",
    descricao: "Deixe o fundo transparente",
    icone: Eraser,
    cor: "#7C3AED",
  },
  {
    titulo: "Girar imagem",
    descricao: "Altere a orientação da imagem",
    icone: RotateCw,
    cor: "#0891B2",
  },
  {
    titulo: "Espelhar imagem",
    descricao: "Inverta horizontal ou verticalmente",
    icone: FlipHorizontal,
    cor: "#DB2777",
  },
  {
    titulo: "Marca-d'água",
    descricao: "Personalize suas imagens",
    icone: Stamp,
    cor: "#CA8A04",
  },
  {
    titulo: "Ajustar imagem",
    descricao: "Brilho, contraste e saturação",
    icone: SlidersHorizontal,
    cor: "#475569",
  },
];

function App() {
  const [tela, setTela] = useState<
    "inicio" | "pdf" | "imagens" | "ferramentas" | "ajustes"
  >("inicio");

  const [mensagem, setMensagem] = useState("");
  const [arquivoRecorte, setArquivoRecorte] = useState<File | null>(null);
  const [arquivoComprimir, setArquivoComprimir] = useState<File | null>(null);
  const [arquivoRemoverFundo, setArquivoRemoverFundo] = useState<File | null>(
    null,
  );
  const [arquivoGirarImagem, setArquivoGirarImagem] = useState<File | null>(
    null,
  );
  const [arquivoEspelhar, setArquivoEspelhar] = useState<File | null>(null);
  const [arquivoMarcaDagua, setArquivoMarcaDagua] = useState<File | null>(null);
  const [arquivoAjustarImagem, setArquivoAjustarImagem] = useState<File | null>(
    null,
  );
  const [arquivoRedimensionar, setArquivoRedimensionar] = useState<File | null>(
    null,
  );
  const [imagemVisualizada, setImagemVisualizada] = useState<{
    url: string;
    nome: string;
    largura: number;
    altura: number;
  } | null>(null);
  const [leitorAberto, setLeitorAberto] = useState(false);
  const [editorAberto, setEditorAberto] = useState(false);
  const [ocrAberto, setOcrAberto] = useState(false);
  const [arquivoInicial, setArquivoInicial] = useState<ArquivoPDF | null>(null);
  const [modalTexto, setModalTexto] = useState(false);
  const [texto, setTexto] = useState("");
  const [processando, setProcessando] = useState(false);
  const [arquivoGirar, setArquivoGirar] = useState<File | null>(null);

  const [arquivoProteger, setArquivoProteger] = useState<File | null>(null);
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [mostrarConfirmacao, setMostrarConfirmacao] = useState(false);

  const [pastaDestino, setPastaDestino] = useState("Downloads/PDFStudio");

  const apiAjustes = (
    window as Window & {
      pdfstudio?: {
        abrirPDFPendente: () => Promise<ArquivoPDF | { erro: string } | null>;
        aoReceberPDF: (callback: () => void) => () => void;
        obterPastaDestino: () => Promise<string>;
        escolherPastaDestino: () => Promise<{
          sucesso: boolean;
          pasta?: string;
          cancelado?: boolean;
          erro?: string;
        }>;
        restaurarPastaPadrao: () => Promise<{
          sucesso: boolean;
          pasta?: string;
          cancelado?: boolean;
          erro?: string;
        }>;
      };
    }
  ).pdfstudio;

  useEffect(() => {
    if (apiAjustes?.obterPastaDestino) {
      void apiAjustes
        .obterPastaDestino()
        .then(setPastaDestino)
        .catch(() => {});
    }
  }, [apiAjustes]);

  useEffect(() => {
    if (!apiAjustes?.abrirPDFPendente || !apiAjustes?.aoReceberPDF) return;

    // Serialize requests so startup and subsequent notifications cannot race.
    let ativo = true;
    let fila = Promise.resolve();
    function receber() {
      fila = fila
        .then(async () => {
          if (!ativo) return;
          const resultado = await apiAjustes!.abrirPDFPendente();
          // A request already started during StrictMode cleanup can still
          // consume the pending file; apply its result to the mounted App.
          if (!resultado) return;
          if ("erro" in resultado) {
            setLeitorAberto(false);
            setArquivoInicial(null);
            setMensagem(resultado.erro);
            return;
          }
          setArquivoInicial(resultado);
          setLeitorAberto(true);
        })
        .catch(() => {
          if (ativo) {
            setLeitorAberto(false);
            setMensagem("Não foi possível receber o PDF do Windows.");
          }
        });
    }
    const remover = apiAjustes.aoReceberPDF(receber);
    receber();
    return () => {
      ativo = false;
      remover();
    };
  }, [apiAjustes]);

  async function alterarPasta(restaurar: boolean) {
    if (processando) return;
    setProcessando(true);
    try {
      if (!apiAjustes) throw new Error("Abra o aplicativo pelo Electron.");
      const resultado = restaurar
        ? await apiAjustes.restaurarPastaPadrao()
        : await apiAjustes.escolherPastaDestino();
      if (resultado.cancelado) return;
      if (!resultado.sucesso || !resultado.pasta)
        throw new Error(resultado.erro || "Não foi possível alterar a pasta.");
      setPastaDestino(resultado.pasta);
      setMensagem(
        restaurar ? "Pasta padrão restaurada!" : "Pasta de destino alterada!",
      );
    } catch (erro) {
      setMensagem(
        erro instanceof Error
          ? erro.message
          : "Não foi possível alterar a pasta.",
      );
    } finally {
      setProcessando(false);
    }
  }

  const itens =
    tela === "inicio"
      ? [
          {
            titulo: "PDF",
            descricao: "Ler e converter documentos",
            icone: FileText,
            cor: "#DC2626",
          },
          {
            titulo: "Imagens",
            descricao: "Visualizar e editar imagens",
            icone: Images,
            cor: "#2563EB",
          },
          {
            titulo: "Ferramentas",
            descricao: "Organizar e editar documentos",
            icone: Files,
            cor: "#7C3AED",
          },
          {
            titulo: "Ajustes",
            descricao: "Preferências do aplicativo",
            icone: Settings,
            cor: "#475569",
          },
        ]
      : tela === "ferramentas"
        ? ferramentas
        : tela === "pdf"
          ? conversoes
          : tela === "imagens"
            ? imagens
            : [];

  function converterTextoDigitado() {
    if (!texto.trim() || processando) return;

    setProcessando(true);

    try {
      const dados = textoParaPDF(texto);

      baixarPDF(dados, "Texto-convertido.pdf");

      setModalTexto(false);
      setTexto("");
      setMensagem("PDF convertido com sucesso! Download solicitado.");
    } catch {
      setMensagem("Não foi possível converter o texto.");
    } finally {
      setProcessando(false);
    }
  }

  async function abrirFuncao(titulo: string) {
    if (processando) return;
    if (titulo === "Ajustar imagem") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";

      input.onchange = () => {
        const arquivo = input.files?.[0];

        if (arquivo) {
          setArquivoAjustarImagem(arquivo);
        }
      };

      input.click();
      return;
    }
    if (titulo === "Marca-d'água") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";

      input.onchange = () => {
        const arquivo = input.files?.[0];

        if (arquivo) {
          setArquivoMarcaDagua(arquivo);
        }
      };

      input.click();
      return;
    }
    if (titulo === "Espelhar imagem") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";

      input.onchange = () => {
        const arquivo = input.files?.[0];

        if (arquivo) {
          setArquivoEspelhar(arquivo);
        }
      };

      input.click();
      return;
    }
    if (titulo === "Girar imagem") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";

      input.onchange = () => {
        const arquivo = input.files?.[0];

        if (arquivo) {
          setArquivoGirarImagem(arquivo);
        }
      };

      input.click();
      return;
    }
    if (titulo === "Remover fundo") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";

      input.onchange = () => {
        const arquivo = input.files?.[0];

        if (arquivo) {
          setArquivoRemoverFundo(arquivo);
        }
      };

      input.click();
      return;
    }
    if (titulo === "Comprimir imagem") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";

      input.onchange = () => {
        const arquivo = input.files?.[0];

        if (arquivo) {
          setArquivoComprimir(arquivo);
        }
      };

      input.click();
      return;
    }
    if (titulo === "Redimensionar") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";

      input.onchange = () => {
        const arquivo = input.files?.[0];

        if (arquivo) {
          setArquivoRedimensionar(arquivo);
        }
      };

      input.click();
      return;
    }
    if (titulo === "Recortar imagem") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";

      input.onchange = () => {
        const arquivo = input.files?.[0];

        if (arquivo) {
          setArquivoRecorte(arquivo);
        }
      };

      input.click();
      return;
    }
    if (titulo === "Visualizar imagens") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";

      input.onchange = async () => {
        const arquivo = input.files?.[0];

        if (!arquivo) return;

        try {
          const imagem = await carregarImagem(arquivo);

          setImagemVisualizada({
            url: URL.createObjectURL(arquivo),
            nome: arquivo.name,
            largura: imagem.naturalWidth,
            altura: imagem.naturalHeight,
          });
        } catch {
          setMensagem("Não foi possível abrir a imagem.");
        }
      };

      input.click();
      return;
    }
    const formatos: Record<string, FormatoImagem> = {
      "Converter para JPG": "jpg",
      "Converter para PNG": "png",
      "Converter para WEBP": "webp",
      "Converter para ICO": "ico",
    };

    const formatoImagem = formatos[titulo];

    if (formatoImagem) {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.multiple = false;

      input.onchange = async () => {
        const arquivo = input.files?.[0];

        if (!arquivo) return;

        setProcessando(true);
        setMensagem(`Convertendo para ${formatoImagem.toUpperCase()}...`);

        try {
          const blob = await converterImagem(arquivo, formatoImagem);
          const nome = arquivo.name.replace(/\.[^.]+$/, "");

          salvarImagem(blob, `${nome}.${formatoImagem}`);

          setMensagem("Imagem convertida! Download solicitado.");
        } catch (erro) {
          setMensagem(
            erro instanceof Error
              ? erro.message
              : "Não foi possível converter a imagem.",
          );
        } finally {
          setProcessando(false);
        }
      };

      input.click();
      return;
    }

    if (
      titulo === "PDF" ||
      titulo === "Imagens" ||
      titulo === "Ferramentas" ||
      titulo === "Ajustes"
    ) {
      setTela(
        titulo === "PDF"
          ? "pdf"
          : titulo === "Imagens"
            ? "imagens"
            : titulo === "Ferramentas"
              ? "ferramentas"
              : "ajustes",
      );
      return;
    }

    if (titulo === "OCR de PDF") {
      setOcrAberto(true);
      return;
    }

    if (titulo === "Editar PDF") {
      setEditorAberto(true);
      return;
    }

    if (titulo === "Ler PDF") {
      setLeitorAberto(true);
      return;
    }

    if (titulo === "Imagens para PDF" || titulo === "Converter para PDF") {
      const input = document.createElement("input");

      input.type = "file";
      input.accept = ".jpg,.jpeg,.png";
      input.multiple = true;

      input.onchange = async () => {
        const arquivos = Array.from(input.files || []);

        if (arquivos.length === 0) return;

        setProcessando(true);

        try {
          setMensagem("Convertendo imagens para PDF...");

          const dados = await imagensParaPDF(arquivos);

          baixarPDF(dados, "Imagens-convertidas.pdf");

          setMensagem("PDF convertido com sucesso! Download solicitado.");
        } catch {
          setMensagem("Não foi possível converter as imagens.");
        } finally {
          setProcessando(false);
        }
      };

      input.click();
      return;
    }

    if (titulo === "Texto digitado para PDF") {
      setTexto("");
      setModalTexto(true);
      return;
    }

    if (titulo === "TXT para PDF") {
      const input = document.createElement("input");

      input.type = "file";
      input.accept = ".txt,text/plain";
      input.multiple = false;

      input.onchange = async () => {
        const arquivo = input.files?.[0];

        if (!arquivo) return;

        setProcessando(true);

        try {
          setMensagem("Convertendo arquivo TXT para PDF...");

          const conteudo = await arquivo.text();

          if (!conteudo.trim()) {
            throw new Error("O arquivo de texto está vazio.");
          }

          const dados = textoParaPDF(conteudo);

          const nome = arquivo.name.replace(/\.txt$/i, "");

          baixarPDF(dados, `${nome}.pdf`);

          setMensagem("PDF convertido com sucesso! Download solicitado.");
        } catch (erro) {
          setMensagem(
            erro instanceof Error
              ? erro.message
              : "Não foi possível converter o arquivo TXT.",
          );
        } finally {
          setProcessando(false);
        }
      };

      input.click();
      return;
    }

    if (titulo === "PDF para JPG" || titulo === "PDF para PNG") {
      const formato = titulo === "PDF para JPG" ? "jpg" : "png";

      const input = document.createElement("input");

      input.type = "file";
      input.accept = ".pdf,application/pdf";
      input.multiple = false;

      input.onchange = async () => {
        const arquivo = input.files?.[0];

        if (!arquivo) return;

        setProcessando(true);

        try {
          setMensagem(`Convertendo PDF para ${formato.toUpperCase()}...`);

          const imagens = await pdfParaImagens(arquivo, formato);

          for (const imagem of imagens) {
            baixarImagem(imagem);
          }

          setMensagem(
            `Conversão concluída! ${imagens.length} imagem(ns) gerada(s).`,
          );
        } catch (erro) {
          setMensagem(
            erro instanceof Error
              ? erro.message
              : "Não foi possível converter o PDF.",
          );
        } finally {
          setProcessando(false);
        }
      };

      input.click();
      return;
    }

    if (titulo === "PDF para Word" || titulo === "Word para PDF") {
      const converterParaWord = titulo === "PDF para Word";

      const input = document.createElement("input");

      input.type = "file";
      input.accept = converterParaWord ? ".pdf" : ".docx";
      input.multiple = false;

      input.onchange = async () => {
        const arquivo = input.files?.[0];

        if (!arquivo) return;

        setProcessando(true);

        try {
          setMensagem(`Convertendo ${titulo}...`);

          const nome = arquivo.name.replace(/\.(pdf|docx)$/i, "");

          if (converterParaWord) {
            const dados = await pdfParaWord(arquivo);

            baixarWord(dados, `${nome}.docx`);
          } else {
            const dados = await wordParaPDF(arquivo);

            baixarPDF(dados, `${nome}.pdf`);
          }

          setMensagem("Conversão concluída! Download solicitado.");
        } catch (erro) {
          setMensagem(
            erro instanceof Error
              ? erro.message
              : "Não foi possível converter o documento.",
          );
        } finally {
          setProcessando(false);
        }
      };

      input.click();
      return;
    }

    if (titulo === "Excel para PDF" || titulo === "PowerPoint para PDF") {
      const converterExcel = titulo === "Excel para PDF";

      const input = document.createElement("input");

      input.type = "file";
      input.accept = converterExcel ? ".xlsx" : ".pptx";
      input.multiple = false;

      input.onchange = async () => {
        const arquivo = input.files?.[0];

        if (!arquivo) return;

        setProcessando(true);

        try {
          setMensagem(`Convertendo ${titulo}...`);

          const dados = converterExcel
            ? await excelParaPDF(arquivo)
            : await powerpointParaPDF(arquivo);

          const nome = arquivo.name.replace(/\.(xlsx|pptx)$/i, "");

          baixarPDF(dados, `${nome}.pdf`);

          setMensagem("Conversão concluída! Download solicitado.");
        } catch (erro) {
          setMensagem(
            erro instanceof Error
              ? erro.message
              : "Não foi possível converter o documento.",
          );
        } finally {
          setProcessando(false);
        }
      };

      input.click();
      return;
    }

    if (["Unir PDFs", "Dividir PDF", "Girar páginas"].includes(titulo)) {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".pdf,application/pdf";
      input.multiple = titulo === "Unir PDFs";
      input.onchange = async () => {
        const arquivos = Array.from(input.files || []);
        if (!arquivos.length) return;
        if (titulo === "Girar páginas") {
          setArquivoGirar(arquivos[0]);
          return;
        }
        setProcessando(true);
        setMensagem(`${titulo}: processando...`);
        try {
          if (titulo === "Unir PDFs") {
            const dados = await unirPDFs(arquivos);
            baixarPDF(dados, "PDF-unido.pdf");
            setMensagem("PDFs unidos! Download solicitado.");
          } else {
            const partes = await dividirPDF(arquivos[0]);
            for (const parte of partes) baixarPDF(parte.dados, parte.nome);
            setMensagem(
              `${partes.length} PDF(s) gerado(s). Downloads solicitados.`,
            );
          }
        } catch (erro) {
          setMensagem(
            erro instanceof Error
              ? erro.message
              : "Não foi possível processar o PDF.",
          );
        } finally {
          setProcessando(false);
        }
      };
      input.click();
      return;
    }

    if (titulo === "Proteger PDF") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".pdf,application/pdf";
      input.onchange = () => {
        const arquivo = input.files?.[0];
        if (!arquivo) return;
        setSenha("");
        setConfirmacao("");
        setMostrarSenha(false);
        setMostrarConfirmacao(false);
        setArquivoProteger(arquivo);
      };
      input.click();
      return;
    }

    setMensagem(`${titulo}: função em desenvolvimento.`);
  }

  if (arquivoGirar) {
    return (
      <GirarPDF arquivo={arquivoGirar} onVoltar={() => setArquivoGirar(null)} />
    );
  }

  if (arquivoAjustarImagem) {
    return (
      <AjustarImagem
        arquivo={arquivoAjustarImagem}
        onVoltar={() => setArquivoAjustarImagem(null)}
      />
    );
  }

  if (arquivoMarcaDagua) {
    return (
      <MarcaDagua
        arquivo={arquivoMarcaDagua}
        onVoltar={() => setArquivoMarcaDagua(null)}
      />
    );
  }

  if (arquivoEspelhar) {
    return (
      <EspelharImagem
        arquivo={arquivoEspelhar}
        onVoltar={() => setArquivoEspelhar(null)}
      />
    );
  }

  if (arquivoGirarImagem) {
    return (
      <GirarImagem
        arquivo={arquivoGirarImagem}
        onVoltar={() => setArquivoGirarImagem(null)}
      />
    );
  }

  if (arquivoRemoverFundo) {
    return (
      <RemoverFundo
        arquivo={arquivoRemoverFundo}
        onVoltar={() => setArquivoRemoverFundo(null)}
      />
    );
  }

  if (arquivoComprimir) {
    return (
      <ComprimirImagem
        arquivo={arquivoComprimir}
        onVoltar={() => setArquivoComprimir(null)}
      />
    );
  }

  if (arquivoRedimensionar) {
    return (
      <RedimensionarImagem
        arquivo={arquivoRedimensionar}
        onVoltar={() => setArquivoRedimensionar(null)}
      />
    );
  }

  if (arquivoRecorte) {
    return (
      <RecortarImagem
        arquivo={arquivoRecorte}
        onVoltar={() => setArquivoRecorte(null)}
      />
    );
  }

  if (imagemVisualizada) {
    return (
      <div className="aplicativo">
        <main
          className="conteudo"
          style={{
            display: "flex",
            flexDirection: "column",
          }}
        >
          <header className="cabecalho">
            <div>
              <h1>{imagemVisualizada.nome}</h1>
              <p>
                {imagemVisualizada.largura} × {imagemVisualizada.altura} pixels
              </p>
            </div>

            <button
              className="botao-voltar"
              onClick={() => {
                URL.revokeObjectURL(imagemVisualizada.url);
                setImagemVisualizada(null);
              }}
            >
              <ArrowLeft size={20} />
              Voltar
            </button>
          </header>

          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(255,255,255,0.40)",
              border: "1px solid rgba(30,64,100,0.50)",
              borderRadius: 20,
              backdropFilter: "blur(10px)",
              padding: 20,
              overflow: "hidden",
            }}
          >
            <img
              src={imagemVisualizada.url}
              alt={imagemVisualizada.nome}
              style={{
                maxWidth: "100%",
                maxHeight: "100%",
                objectFit: "contain",
              }}
            />
          </div>
        </main>
      </div>
    );
  }

  if (editorAberto) {
    return <EditarPDF onVoltar={() => setEditorAberto(false)} />;
  }

  if (leitorAberto) {
    return (
      <Leitor
        arquivoInicial={arquivoInicial}
        onVoltar={() => {
          setArquivoInicial(null);
          setLeitorAberto(false);
        }}
      />
    );
  }

  if (ocrAberto) {
    return <OCR onVoltar={() => setOcrAberto(false)} />;
  }

  return (
    <div className="aplicativo">
      <main className="conteudo">
        <header
          className="cabecalho"
          style={
            tela === "inicio"
              ? { justifyContent: "flex-start", gap: 8 }
              : undefined
          }
        >
          {tela === "inicio" && (
            <img
              src={logo}
              alt="StudioPlus"
              style={{
                width: 65,
                height: 65,
                objectFit: "contain",
              }}
            />
          )}

          <div>
            <h1>
              {
                {
                  inicio: "StudioPlus",
                  pdf: "Converter PDF",
                  imagens: "Imagens",
                  ferramentas: "Ferramentas PDF",
                  ajustes: "Ajustes",
                }[tela]
              }
            </h1>
            <p>
              {
                {
                  inicio: "Documentos e imagens em um só lugar",
                  pdf: "Leitor e conversor de documentos",
                  imagens: "Visualização, conversão e edição de imagens",
                  ferramentas: "Organize e edite seus documentos",
                  ajustes: "Preferências do StudioPlus",
                }[tela]
              }
            </p>
          </div>

          {tela !== "inicio" && (
            <button className="botao-voltar" onClick={() => setTela("inicio")}>
              <ArrowLeft size={20} />
              Voltar
            </button>
          )}
        </header>

        {tela !== "ajustes" ? (
          <div
            className="grade"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 18,
            }}
          >
            {itens.map((item) => {
              const Icone = item.icone;

              return (
                <button
                  key={item.titulo}
                  className="card-funcao"
                  style={{
                    gridColumn: "auto",
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "flex-start",
                    width: "100%",
                    minHeight: 105,
                    height: 105,
                    flexShrink: 0,
                    padding: 20,
                    gap: 18,
                    textAlign: "left",
                  }}
                  disabled={processando}
                  onClick={() => abrirFuncao(item.titulo)}
                >
                  <div className="icone-card" style={{ color: item.cor }}>
                    <Icone size={32} strokeWidth={1.7} />
                  </div>

                  <div className="texto-card">
                    <h3>{item.titulo}</h3>
                    <p>{item.descricao}</p>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="ajustes">
            <button
              className="card-funcao"
              disabled={processando}
              onClick={() => alterarPasta(false)}
            >
              <FolderOpen size={30} color="#67E8F9" />

              <div className="texto-card">
                <h3>Pasta de destino</h3>
                <p style={{ overflowWrap: "anywhere" }}>{pastaDestino}</p>
              </div>
            </button>

            <button
              className="card-funcao"
              disabled={processando}
              onClick={() => alterarPasta(true)}
            >
              <RefreshCw size={30} color="#67E8F9" />

              <div className="texto-card">
                <h3>Restaurar pasta padrão</h3>
                <p>Restaurar localização dos arquivos</p>
              </div>
            </button>

            <div className="card-informacoes">
              <img src={logo} alt="StudioPlus" />
              <h2>StudioPlus</h2>
              <p>Documentos e imagens</p>
              <p>Versão 2.1.0</p>
              <span>Windows Edition</span>
            </div>

            <div className="card-desenvolvedor">
              <div className="autor">
                <p>Desenvolvido por</p>
                <h2>José C Carvalho</h2>
                <p>Desenvolvedor</p>

                <img className="rubrica" src={rubrica} alt="Assinatura" />
              </div>

              <img className="foto" src={foto} alt="Desenvolvedor" />
            </div>
          </div>
        )}
      </main>

      {arquivoProteger && (
        <div className="modal-fundo">
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Proteger PDF"
          >
            <button
              className="fechar-modal"
              aria-label="Fechar"
              onClick={() => {
                setArquivoProteger(null);
                setSenha("");
                setConfirmacao("");
              }}
            >
              <X size={22} />
            </button>
            <h2>Proteger PDF</h2>
            <p style={{ overflowWrap: "anywhere" }}>{arquivoProteger.name}</p>
            <p>Crie uma senha para abrir o documento.</p>
            <form
              onSubmit={async (evento) => {
                evento.preventDefault();
                if (processando || !senha.trim() || senha !== confirmacao)
                  return;
                if (
                  new TextEncoder().encode(senha).length > 127 ||
                  senha.includes("\0")
                ) {
                  setMensagem(
                    "A senha deve ter até 127 bytes e não conter caracteres nulos.",
                  );
                  return;
                }
                const arquivo = arquivoProteger;
                const senhaAtual = senha;
                setArquivoProteger(null);
                setSenha("");
                setConfirmacao("");
                setProcessando(true);
                setMensagem("Protegendo PDF...");
                try {
                  const api = (
                    window as Window & {
                      pdfstudio?: {
                        protegerPDF: (
                          dados: Uint8Array,
                          nome: string,
                          senha: string,
                        ) => Promise<{
                          sucesso: boolean;
                          cancelado?: boolean;
                          erro?: string;
                          caminho?: string;
                        }>;
                      };
                    }
                  ).pdfstudio;
                  if (!api) throw new Error("Abra o aplicativo pelo Electron.");
                  const resultado = await api.protegerPDF(
                    new Uint8Array(await arquivo.arrayBuffer()),
                    arquivo.name,
                    senhaAtual,
                  );
                  setMensagem(
                    resultado.cancelado
                      ? ""
                      : resultado.sucesso
                        ? "PDF protegido e salvo com sucesso!"
                        : resultado.erro || "Não foi possível proteger o PDF.",
                  );
                } catch (erro) {
                  setMensagem(
                    erro instanceof Error
                      ? erro.message
                      : "Não foi possível proteger o PDF.",
                  );
                } finally {
                  setProcessando(false);
                }
              }}
            >
              <label style={{ display: "block", marginTop: 16, fontSize: 13 }}>
                Senha
                <div style={{ position: "relative" }}>
                  <input
                    autoFocus
                    type={mostrarSenha ? "text" : "password"}
                    autoComplete="new-password"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    required
                    style={{
                      display: "block",
                      width: "100%",
                      padding: "12px 46px 12px 12px",
                      marginTop: 6,
                      borderRadius: 12,
                      border: "1px solid #557584",
                      background: "#102a36",
                      color: "white",
                      fontFamily: "inherit",
                    }}
                  />
                  <button
                    type="button"
                    aria-label={
                      mostrarSenha ? "Ocultar senha" : "Mostrar senha"
                    }
                    aria-pressed={mostrarSenha}
                    onClick={() => setMostrarSenha((valor) => !valor)}
                    style={{
                      position: "absolute",
                      right: 10,
                      top: "50%",
                      transform: "translateY(-50%)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: 5,
                      border: "none",
                      background: "transparent",
                      color: "#b7ced9",
                    }}
                  >
                    {mostrarSenha ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
              </label>
              <label style={{ display: "block", marginTop: 12, fontSize: 13 }}>
                Confirmar senha
                <div style={{ position: "relative" }}>
                  <input
                    type={mostrarConfirmacao ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirmacao}
                    onChange={(e) => setConfirmacao(e.target.value)}
                    required
                    style={{
                      display: "block",
                      width: "100%",
                      padding: "12px 46px 12px 12px",
                      marginTop: 6,
                      borderRadius: 12,
                      border: "1px solid #557584",
                      background: "#102a36",
                      color: "white",
                      fontFamily: "inherit",
                    }}
                  />
                  <button
                    type="button"
                    aria-label={
                      mostrarConfirmacao
                        ? "Ocultar confirmação"
                        : "Mostrar confirmação"
                    }
                    aria-pressed={mostrarConfirmacao}
                    onClick={() => setMostrarConfirmacao((valor) => !valor)}
                    style={{
                      position: "absolute",
                      right: 10,
                      top: "50%",
                      transform: "translateY(-50%)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: 5,
                      border: "none",
                      background: "transparent",
                      color: "#b7ced9",
                    }}
                  >
                    {mostrarConfirmacao ? (
                      <EyeOff size={20} />
                    ) : (
                      <Eye size={20} />
                    )}
                  </button>
                </div>
              </label>
              {confirmacao && senha !== confirmacao && (
                <p style={{ color: "#fca5a5", marginTop: 8 }}>
                  As senhas não coincidem.
                </p>
              )}
              <button
                type="submit"
                className="botao-confirmar"
                disabled={!senha.trim() || senha !== confirmacao || processando}
                style={{
                  opacity: senha.trim() && senha === confirmacao ? 1 : 0.4,
                }}
              >
                Proteger PDF
              </button>
            </form>
          </div>
        </div>
      )}

      {modalTexto && (
        <div className="modal-fundo">
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Texto para PDF"
            style={{ width: "650px" }}
          >
            <button
              className="fechar-modal"
              aria-label="Fechar"
              onClick={() => setModalTexto(false)}
            >
              <X size={22} />
            </button>

            <h2>Texto para PDF</h2>

            <p>Digite ou cole o texto que deseja converter.</p>

            <textarea
              autoFocus
              value={texto}
              onChange={(evento) => setTexto(evento.target.value)}
              placeholder="Digite seu texto aqui..."
              style={{
                display: "block",
                width: "100%",
                minHeight: "280px",
                maxHeight: "50vh",
                marginTop: "20px",
                padding: "16px",
                resize: "vertical",
                borderRadius: "15px",
                border: "1px solid rgba(255,255,255,0.18)",
                background: "rgba(10,30,40,0.65)",
                color: "#FFFFFF",
                fontFamily: "Poppins, sans-serif",
                fontSize: "14px",
                lineHeight: "1.8",
                outlineColor: "#67E8F9",
              }}
            />

            <p
              style={{
                marginTop: "10px",
                fontSize: "12px",
                textAlign: "right",
                color: "#94B8C8",
              }}
            >
              {texto.length} caracteres
            </p>

            <div
              style={{
                display: "flex",
                gap: "12px",
                marginTop: "5px",
              }}
            >
              <button
                className="botao-confirmar"
                onClick={() => setModalTexto(false)}
                style={{
                  background: "rgba(255,255,255,0.08)",
                }}
              >
                Cancelar
              </button>

              <button
                className="botao-confirmar"
                disabled={!texto.trim() || processando}
                onClick={converterTextoDigitado}
                style={{
                  opacity: texto.trim() && !processando ? 1 : 0.4,
                  cursor: texto.trim() && !processando ? "pointer" : "default",
                }}
              >
                Converter
              </button>
            </div>
          </div>
        </div>
      )}

      {mensagem && (
        <div
          className="modal-fundo"
          onClick={() => {
            if (!processando) setMensagem("");
          }}
        >
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="StudioPlus"
            onClick={(evento) => evento.stopPropagation()}
          >
            {!processando && (
              <button
                className="fechar-modal"
                aria-label="Fechar"
                onClick={() => setMensagem("")}
              >
                <X size={22} />
              </button>
            )}

            <h2>StudioPlus</h2>

            <p>{mensagem}</p>

            {!processando && (
              <button
                className="botao-confirmar"
                onClick={() => setMensagem("")}
              >
                OK
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
