import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize,
  FolderOpen,
} from "lucide-react";

import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type ArquivoPDF = {
  nome: string;
  dados: Uint8Array;
};

type Props = {
  onVoltar: () => void;
  arquivoInicial?: ArquivoPDF | null;
};

export default function Leitor({ onVoltar, arquivoInicial }: Props) {
  const [documento, setDocumento] = useState<pdfjs.PDFDocumentProxy | null>(
    null,
  );

  const [nome, setNome] = useState("");
  const [pagina, setPagina] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [ajustar, setAjustar] = useState(true);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [largura, setLargura] = useState(800);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const aberturaRef = useRef(0);

  const abrirDocumento = useCallback(
    async (dados: Uint8Array, nomeArquivo: string) => {
      const abertura = ++aberturaRef.current;

      setCarregando(true);
      setErro("");
      setDocumento(null);
      setNome(nomeArquivo);

      try {
        const pdf = await pdfjs.getDocument({
          data: new Uint8Array(dados),
        }).promise;

        if (abertura !== aberturaRef.current) {
          await pdf.cleanup();
          return;
        }

        setDocumento(pdf);
        setPagina(1);
        setZoom(1);
        setAjustar(true);
      } catch {
        if (abertura === aberturaRef.current) {
          setErro("Não foi possível abrir este documento PDF.");
        }
      } finally {
        if (abertura === aberturaRef.current) {
          setCarregando(false);
        }
      }
    },
    [],
  );

  async function abrirPDF(arquivo: File) {
    try {
      const dados = new Uint8Array(await arquivo.arrayBuffer());

      await abrirDocumento(dados, arquivo.name);
    } catch {
      setErro("Não foi possível ler este arquivo PDF.");
    }
  }

  useEffect(() => {
    if (arquivoInicial) {
      void abrirDocumento(arquivoInicial.dados, arquivoInicial.nome);
    }

    return () => {
      aberturaRef.current += 1;
    };
  }, [arquivoInicial, abrirDocumento]);

  useEffect(() => {
    const area = areaRef.current;

    if (!area) return;

    const observer = new ResizeObserver(() => {
      setLargura(area.clientWidth);
    });

    observer.observe(area);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!documento) return;

    let cancelado = false;
    let tarefa: pdfjs.RenderTask | undefined;

    async function renderizar() {
      try {
        const folha = await documento!.getPage(pagina);
        const canvas = canvasRef.current;

        if (cancelado || !canvas) return;

        const original = folha.getViewport({
          scale: 1,
        });

        const escala = ajustar
          ? Math.max(0.1, (largura - 64) / original.width)
          : zoom;

        const viewport = folha.getViewport({
          scale: escala,
        });

        const proporcao = window.devicePixelRatio || 1;

        canvas.width = Math.floor(viewport.width * proporcao);

        canvas.height = Math.floor(viewport.height * proporcao);

        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        tarefa = folha.render({
          canvas,
          viewport,
          transform:
            proporcao !== 1 ? [proporcao, 0, 0, proporcao, 0, 0] : undefined,
        });

        await tarefa.promise;
      } catch (e) {
        if (
          !cancelado &&
          !(e instanceof Error && e.name === "RenderingCancelledException")
        ) {
          setErro("Erro ao visualizar a página.");
        }
      }
    }

    void renderizar();

    return () => {
      cancelado = true;
      tarefa?.cancel();
    };
  }, [documento, pagina, zoom, ajustar, largura]);

  useEffect(() => {
    return () => {
      if (documento) {
        void documento.cleanup().catch(() => {});
      }
    };
  }, [documento]);

  return (
    <div className="leitor-pdf">
      <header className="leitor-cabecalho">
        <button onClick={onVoltar} title="Voltar">
          <ArrowLeft size={22} />
        </button>

        <div className="leitor-nome">
          <h2>Leitor de PDF</h2>
          <p>{nome || "Nenhum documento aberto"}</p>
        </div>

        <button onClick={() => arquivoRef.current?.click()} title="Abrir PDF">
          <FolderOpen size={22} />
          Abrir PDF
        </button>

        <input
          ref={arquivoRef}
          type="file"
          accept=".pdf,application/pdf"
          hidden
          onChange={(evento) => {
            const arquivo = evento.target.files?.[0];

            if (arquivo) {
              void abrirPDF(arquivo);
            }

            evento.target.value = "";
          }}
        />
      </header>

      {documento && (
        <div className="leitor-barra">
          <button
            title="Página anterior"
            disabled={pagina <= 1}
            onClick={() => setPagina(pagina - 1)}
          >
            <ChevronLeft size={22} />
          </button>

          <span>
            {pagina} / {documento.numPages}
          </span>

          <button
            title="Próxima página"
            disabled={pagina >= documento.numPages}
            onClick={() => setPagina(pagina + 1)}
          >
            <ChevronRight size={22} />
          </button>

          <div className="leitor-separador" />

          <button
            title="Diminuir zoom"
            onClick={() => {
              setAjustar(false);
              setZoom((valor) => Math.max(0.25, valor - 0.25));
            }}
          >
            <ZoomOut size={22} />
          </button>

          <span>{ajustar ? "Ajustado" : `${Math.round(zoom * 100)}%`}</span>

          <button
            title="Aumentar zoom"
            onClick={() => {
              setAjustar(false);
              setZoom((valor) => Math.min(4, valor + 0.25));
            }}
          >
            <ZoomIn size={22} />
          </button>

          <button title="Ajustar à largura" onClick={() => setAjustar(true)}>
            <Maximize size={20} />
          </button>
        </div>
      )}

      <div className="leitor-area" ref={areaRef}>
        {carregando && (
          <div className="leitor-vazio">
            <p>Carregando documento...</p>
          </div>
        )}

        {erro && <div className="leitor-erro">{erro}</div>}

        {!documento && !carregando && (
          <div className="leitor-vazio">
            <FolderOpen size={65} strokeWidth={1.3} />

            <h2>Abra um documento PDF</h2>

            <p>Selecione um arquivo do seu computador.</p>

            <button onClick={() => arquivoRef.current?.click()}>
              Selecionar PDF
            </button>
          </div>
        )}

        {documento && <canvas ref={canvasRef} className="leitor-pagina" />}
      </div>
    </div>
  );
}
