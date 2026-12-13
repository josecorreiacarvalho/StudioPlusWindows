import { useEffect, useState } from "react";
import {
  ArrowLeft,
  RotateCcw,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Save,
} from "lucide-react";

import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { girarPDF, baixarPDF } from "./services/pdf";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

type Props = {
  arquivo: File;
  onVoltar: () => void;
};

type Angulo = 0 | 90 | 180 | 270;

export default function GirarPDF({ arquivo, onVoltar }: Props) {
  const [documento, setDocumento] = useState<pdfjs.PDFDocumentProxy | null>(
    null,
  );

  const [pagina, setPagina] = useState(1);
  const [angulo, setAngulo] = useState<Angulo>(0);
  const [todas, setTodas] = useState(true);

  const [original, setOriginal] = useState("");
  const [previa, setPrevia] = useState("");

  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState("");

  const total = documento?.numPages || 0;

  useEffect(() => {
    let ativo = true;
    let tarefa: ReturnType<typeof pdfjs.getDocument> | undefined;

    async function abrir() {
      try {
        const dados = await arquivo.arrayBuffer();

        if (!ativo) return;

        tarefa = pdfjs.getDocument({ data: dados });

        const pdf = await tarefa.promise;

        if (ativo) setDocumento(pdf);
      } catch {
        if (ativo) {
          setMensagem("Não foi possível abrir o PDF.");
          setCarregando(false);
        }
      }
    }

    void abrir();

    return () => {
      ativo = false;
      void tarefa?.destroy();
    };
  }, [arquivo]);

  useEffect(() => {
    if (!documento) return;

    let ativo = true;

    async function visualizar() {
      setCarregando(true);

      try {
        const folha = await documento!.getPage(pagina);

        async function renderizar(rotacao: number) {
          const viewport = folha.getViewport({
            scale: 1.5,
            rotation: (folha.rotate + rotacao) % 360,
          });

          const canvas = document.createElement("canvas");

          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);

          try {
            await folha.render({
              canvas,
              viewport,
              background: "#FFFFFF",
            }).promise;

            return canvas.toDataURL("image/png");
          } finally {
            canvas.width = 0;
            canvas.height = 0;
          }
        }

        const antes = await renderizar(0);
        const depois = await renderizar(angulo);

        if (ativo) {
          setOriginal(antes);
          setPrevia(depois);
        }
      } catch {
        if (ativo) {
          setMensagem("Não foi possível visualizar a página.");
        }
      } finally {
        if (ativo) setCarregando(false);
      }
    }

    void visualizar();

    return () => {
      ativo = false;
    };
  }, [documento, pagina, angulo]);

  function girar(valor: number) {
    setAngulo((atual) => ((atual + valor + 360) % 360) as Angulo);

    setMensagem("");
  }

  async function salvar() {
    if (salvando || carregando || !documento) return;

    setSalvando(true);
    setMensagem("");

    try {
      const dados = await girarPDF(
        arquivo,
        angulo,
        todas ? undefined : [pagina],
      );

      baixarPDF(dados, `${arquivo.name.replace(/\.pdf$/i, "")}-girado.pdf`);

      setMensagem("PDF gerado! Download solicitado.");
    } catch (erro) {
      setMensagem(
        erro instanceof Error ? erro.message : "Não foi possível salvar o PDF.",
      );
    } finally {
      setSalvando(false);
    }
  }

  const card: React.CSSProperties = {
    background: "rgba(255,255,255,0.45)",
    border: "1px solid rgba(30,64,100,0.50)",
    borderRadius: 20,
    backdropFilter: "blur(10px)",
    padding: 18,
  };

  const botao: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: "12px 16px",
    borderRadius: 12,
    border: "1px solid rgba(30,64,100,0.30)",
    background: "rgba(255,255,255,0.75)",
    color: "#183746",
    fontFamily: "inherit",
    cursor: "pointer",
  };

  return (
    <div className="aplicativo">
      <main
        className="conteudo"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <header className="cabecalho" style={{ marginBottom: 0 }}>
          <div>
            <h1>Girar PDF</h1>
            <p>{arquivo.name}</p>
          </div>

          <button
            className="botao-voltar"
            onClick={onVoltar}
            disabled={salvando}
          >
            <ArrowLeft size={20} />
            Voltar
          </button>
        </header>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 16,
            flex: 1,
            minHeight: 280,
          }}
        >
          {[
            { titulo: "Original", imagem: original },
            { titulo: `Prévia — ${angulo}°`, imagem: previa },
          ].map((item) => (
            <div
              key={item.titulo.split(" — ")[0]}
              style={{
                ...card,
                display: "flex",
                flexDirection: "column",
                minHeight: 0,
                overflow: "hidden",
              }}
            >
              <h3
                style={{
                  margin: "0 0 14px",
                  textAlign: "center",
                  color: "#183746",
                  fontSize: 16,
                }}
              >
                {item.titulo}
              </h3>

              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                }}
              >
                {item.imagem ? (
                  <img
                    src={item.imagem}
                    alt={item.titulo}
                    style={{
                      maxWidth: "100%",
                      maxHeight: "100%",
                      objectFit: "contain",
                      boxShadow: "0 4px 18px #00000020",
                      opacity: carregando ? 0.5 : 1,
                    }}
                  />
                ) : (
                  <p>
                    {carregando
                      ? "Carregando página..."
                      : "Visualização indisponível"}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>

        <div
          style={{
            ...card,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 18,
          }}
        >
          <button
            style={botao}
            disabled={pagina <= 1 || carregando || salvando}
            onClick={() => setPagina((p) => p - 1)}
          >
            <ChevronLeft size={20} />
          </button>

          <span>
            Página {pagina} de {total || "—"}
          </span>

          <button
            style={botao}
            disabled={pagina >= total || carregando || salvando}
            onClick={() => setPagina((p) => p + 1)}
          >
            <ChevronRight size={20} />
          </button>
        </div>

        <div style={card}>
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              flexWrap: "wrap",
              gap: 12,
            }}
          >
            <button
              style={botao}
              disabled={!documento || carregando || salvando}
              onClick={() => girar(-90)}
            >
              <RotateCcw size={20} />
              Girar 90° à esquerda
            </button>

            <button
              style={botao}
              disabled={!documento || carregando || salvando}
              onClick={() => girar(90)}
            >
              <RotateCw size={20} />
              Girar 90° à direita
            </button>

            <button
              style={botao}
              disabled={salvando || carregando}
              onClick={() => {
                setAngulo(0);
                setMensagem("");
              }}
            >
              <RefreshCw size={20} />
              Restaurar
            </button>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: 30,
              marginTop: 18,
              fontSize: 14,
            }}
          >
            <label>
              <input
                type="radio"
                name="paginas"
                checked={todas}
                disabled={salvando}
                onChange={() => setTodas(true)}
              />{" "}
              Todas as páginas
            </label>

            <label>
              <input
                type="radio"
                name="paginas"
                checked={!todas}
                disabled={salvando}
                onChange={() => setTodas(false)}
              />{" "}
              Somente a página atual
            </label>
          </div>

          <button
            style={{
              ...botao,
              width: "100%",
              marginTop: 18,
              background: "#0369a1",
              color: "#ffffff",
              opacity: salvando || carregando || !angulo ? 0.5 : 1,
            }}
            disabled={salvando || carregando || !documento || angulo === 0}
            onClick={salvar}
          >
            <Save size={20} />
            {salvando ? "Salvando..." : "Salvar PDF"}
          </button>

          {mensagem && (
            <p
              style={{
                textAlign: "center",
                fontSize: 13,
                marginBottom: 0,
              }}
            >
              {mensagem}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
