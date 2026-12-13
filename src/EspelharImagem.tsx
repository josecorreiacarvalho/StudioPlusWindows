import { useEffect, useState } from "react";
import {
  ArrowLeft,
  FlipHorizontal,
  FlipVertical,
  RefreshCw,
  Download,
} from "lucide-react";
import { espelharImagem, salvarImagem } from "./services/imagens";

type Props = { arquivo: File; onVoltar: () => void };

function tamanho(bytes: number) {
  const mb = bytes >= 1024 * 1024;
  return `${(bytes / (mb ? 1024 * 1024 : 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${mb ? "MB" : "KB"}`;
}

export default function EspelharImagem({ arquivo, onVoltar }: Props) {
  const [original, setOriginal] = useState("");
  const [horizontal, setHorizontal] = useState(false);
  const [vertical, setVertical] = useState(false);
  const [dimensoes, setDimensoes] = useState("");
  const [resultado, setResultado] = useState<{
    blob: Blob;
    horizontal: boolean;
    vertical: boolean;
  } | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(arquivo);
    setOriginal(url);
    return () => URL.revokeObjectURL(url);
  }, [arquivo]);
  useEffect(() => {
    let ativo = true;
    setErro("");
    const timer = setTimeout(() => {
      espelharImagem(arquivo, horizontal, vertical)
        .then((blob) => {
          if (ativo) setResultado({ blob, horizontal, vertical });
        })
        .catch((e) => {
          if (ativo)
            setErro(
              e instanceof Error
                ? e.message
                : "Não foi possível espelhar a imagem.",
            );
        });
    }, 100);
    return () => {
      ativo = false;
      clearTimeout(timer);
    };
  }, [arquivo, horizontal, vertical]);
  const pronto =
    resultado !== null &&
    resultado.horizontal === horizontal &&
    resultado.vertical === vertical &&
    !erro;
  const card = {
    padding: 20,
    borderRadius: 20,
    background: "rgba(255,255,255,0.45)",
    border: "1px solid rgba(30,64,100,0.50)",
    textAlign: "center" as const,
    minWidth: 0,
  };
  const imagem = {
    width: "100%",
    height: "45vh",
    objectFit: "contain" as const,
    display: "block",
    marginTop: 15,
  };
  return (
    <div className="aplicativo">
      <main className="conteudo">
        <header className="cabecalho">
          <div>
            <h1>Espelhar imagem</h1>
            <p>Inverta a imagem horizontalmente ou verticalmente.</p>
          </div>
          <button className="botao-voltar" onClick={onVoltar}>
            <ArrowLeft size={20} /> Voltar
          </button>
        </header>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 20,
          }}
        >
          <div style={card}>
            <h3>Imagem original</h3>
            <p>
              {dimensoes} — {tamanho(arquivo.size)}
            </p>
            <img
              src={original}
              alt="Original"
              style={imagem}
              onLoad={(e) =>
                setDimensoes(
                  `${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight} pixels`,
                )
              }
            />
          </div>
          <div style={card}>
            <h3>Imagem espelhada</h3>
            <p>
              {dimensoes} —{" "}
              {pronto && resultado
                ? tamanho(resultado.blob.size)
                : erro
                  ? "Erro"
                  : "Calculando..."}
            </p>
            <div style={{ overflow: "hidden" }}>
              <img
                src={original}
                alt="Prévia espelhada"
                style={{
                  ...imagem,
                  transform: `scale(${horizontal ? -1 : 1}, ${vertical ? -1 : 1})`,
                }}
              />
            </div>
          </div>
        </div>
        <div
          style={{
            ...card,
            marginTop: 20,
            display: "flex",
            justifyContent: "center",
            flexWrap: "wrap",
            gap: 15,
          }}
        >
          <button
            className={horizontal ? "botao-confirmar" : "botao-voltar"}
            aria-pressed={horizontal}
            onClick={() => setHorizontal((v) => !v)}
          >
            <FlipHorizontal size={20} /> Horizontal
          </button>
          <button
            className={vertical ? "botao-confirmar" : "botao-voltar"}
            aria-pressed={vertical}
            onClick={() => setVertical((v) => !v)}
          >
            <FlipVertical size={20} /> Vertical
          </button>
          <button
            className="botao-voltar"
            onClick={() => {
              setHorizontal(false);
              setVertical(false);
            }}
          >
            <RefreshCw size={18} /> Restaurar
          </button>
          <button
            className="botao-confirmar"
            disabled={!pronto}
            onClick={() => {
              if (pronto && resultado)
                salvarImagem(
                  resultado.blob,
                  `${arquivo.name.replace(/\.[^.]+$/, "")}-espelhada.png`,
                );
            }}
          >
            <Download size={18} /> Salvar PNG
          </button>
        </div>
        {erro && (
          <p style={{ color: "#DC2626", textAlign: "center", marginTop: 15 }}>
            {erro}
          </p>
        )}
      </main>
    </div>
  );
}
