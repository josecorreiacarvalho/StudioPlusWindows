import { useEffect, useState } from "react";
import {
  ArrowLeft,
  RotateCw,
  RotateCcw,
  Download,
  RefreshCw,
} from "lucide-react";
import { girarImagem, salvarImagem } from "./services/imagens";

type Props = { arquivo: File; onVoltar: () => void };
const tamanho = (n: number) =>
  `${(n / (n >= 1048576 ? 1048576 : 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${n >= 1048576 ? "MB" : "KB"}`;

export default function GirarImagem({ arquivo, onVoltar }: Props) {
  const [original, setOriginal] = useState("");
  const [angulo, setAngulo] = useState(0);
  const [resultado, setResultado] = useState<{
    url: string;
    blob: Blob;
    angulo: number;
  } | null>(null);
  const [erro, setErro] = useState("");
  const [dimOriginal, setDimOriginal] = useState("");
  const [dimResultado, setDimResultado] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(arquivo);
    setOriginal(url);
    return () => URL.revokeObjectURL(url);
  }, [arquivo]);
  useEffect(() => {
    let ativo = true;
    const timer = setTimeout(async () => {
      try {
        const blob = await girarImagem(arquivo, angulo);
        if (ativo) {
          setResultado({ url: URL.createObjectURL(blob), blob, angulo });
          setErro("");
        }
      } catch (e) {
        if (ativo)
          setErro(
            e instanceof Error ? e.message : "Não foi possível girar a imagem.",
          );
      }
    }, 150);
    return () => {
      ativo = false;
      clearTimeout(timer);
    };
  }, [arquivo, angulo]);
  useEffect(() => {
    return () => {
      if (resultado) URL.revokeObjectURL(resultado.url);
    };
  }, [resultado]);
  function girar(delta: number) {
    setAngulo((a) => ((((a + delta + 180) % 360) + 360) % 360) - 180);
  }
  const card = {
    padding: 20,
    borderRadius: 20,
    background: "rgba(255,255,255,0.45)",
    border: "1px solid rgba(30,64,100,0.50)",
    textAlign: "center" as const,
    minWidth: 0,
  };
  const foto = {
    width: "100%",
    height: "40vh",
    objectFit: "contain" as const,
    marginTop: 15,
    borderRadius: 8,
  };
  const linha = {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    flexWrap: "wrap" as const,
    gap: 15,
  };
  return (
    <div className="aplicativo">
      <main className="conteudo">
        <header className="cabecalho">
          <div>
            <h1>Girar imagem</h1>
            <p>Gire a imagem sem cortar suas bordas.</p>
          </div>
          <button className="botao-voltar" onClick={onVoltar}>
            <ArrowLeft size={20} /> Voltar
          </button>
        </header>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2,minmax(0,1fr))",
            gap: 20,
          }}
        >
          <div style={card}>
            <h3>Imagem original</h3>
            <p>
              {dimOriginal} — {tamanho(arquivo.size)}
            </p>
            {original && (
              <img
                src={original}
                alt="Original"
                style={foto}
                onLoad={(e) =>
                  setDimOriginal(
                    `${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight} px`,
                  )
                }
              />
            )}
          </div>
          <div style={card}>
            <h3>Imagem girada</h3>
            <p>
              {resultado
                ? `${dimResultado} — ${tamanho(resultado.blob.size)}`
                : "Processando..."}
            </p>
            {resultado && (
              <img
                src={resultado.url}
                alt="Imagem girada"
                style={{
                  ...foto,
                  backgroundColor: "white",
                  backgroundImage:
                    "conic-gradient(#D1D5DB 25%, white 0 50%, #D1D5DB 0 75%, white 0)",
                  backgroundSize: "24px 24px",
                }}
                onLoad={(e) =>
                  setDimResultado(
                    `${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight} px`,
                  )
                }
              />
            )}
          </div>
        </div>
        <div style={{ ...card, marginTop: 20 }}>
          <div style={linha}>
            <button className="botao-voltar" onClick={() => girar(-90)}>
              <RotateCcw size={20} /> 90° à esquerda
            </button>
            <button className="botao-voltar" onClick={() => girar(90)}>
              <RotateCw size={20} /> 90° à direita
            </button>
          </div>
          <div style={{ ...linha, marginTop: 20 }}>
            <label htmlFor="angulo">Ângulo: {angulo}°</label>
            <input
              id="angulo"
              type="range"
              min={-180}
              max={180}
              step={1}
              value={angulo}
              onChange={(e) => setAngulo(Number(e.target.value))}
              style={{ width: "55%", accentColor: "#2563EB" }}
            />
            <input
              aria-label="Ângulo em graus"
              type="number"
              min={-180}
              max={180}
              step={1}
              value={angulo}
              onChange={(e) =>
                setAngulo(
                  Math.max(
                    -180,
                    Math.min(180, Math.round(Number(e.target.value) || 0)),
                  ),
                )
              }
              style={{ width: 85, padding: 8, borderRadius: 10 }}
            />
          </div>
        </div>
        {erro && (
          <p style={{ color: "#DC2626", textAlign: "center" }}>{erro}</p>
        )}
        <div style={{ ...linha, marginTop: 20 }}>
          <button className="botao-voltar" onClick={() => setAngulo(0)}>
            <RefreshCw size={18} /> Restaurar
          </button>
          <button
            className="botao-confirmar"
            disabled={!resultado || resultado.angulo !== angulo || !!erro}
            onClick={() => {
              if (resultado && resultado.angulo === angulo)
                salvarImagem(
                  resultado.blob,
                  `${arquivo.name.replace(/\.[^.]+$/, "")}-girada.png`,
                );
            }}
          >
            <Download size={18} /> Salvar PNG
          </button>
        </div>
      </main>
    </div>
  );
}
