import { useEffect, useState } from "react";
import { ArrowLeft, Download, RefreshCw } from "lucide-react";
import {
  ajustarImagem,
  salvarImagem,
  type ConfigAjusteImagem,
} from "./services/imagens";

type Props = { arquivo: File; onVoltar: () => void };
const inicial: ConfigAjusteImagem = {
  brilho: 100,
  contraste: 100,
  saturacao: 100,
  temperatura: 0,
  nitidez: 0,
};
const controles: {
  chave: keyof ConfigAjusteImagem;
  titulo: string;
  min: number;
  max: number;
}[] = [
  { chave: "brilho", titulo: "Brilho", min: 0, max: 200 },
  { chave: "contraste", titulo: "Contraste", min: 0, max: 200 },
  { chave: "saturacao", titulo: "Saturação", min: 0, max: 200 },
  { chave: "temperatura", titulo: "Temperatura", min: -100, max: 100 },
  { chave: "nitidez", titulo: "Nitidez", min: 0, max: 100 },
];
const card = {
  padding: 20,
  borderRadius: 20,
  background: "rgba(255,255,255,0.45)",
  border: "1px solid rgba(30,64,100,0.50)",
  minWidth: 0,
  textAlign: "center" as const,
};
function tamanho(bytes: number) {
  return bytes >= 1048576
    ? `${(bytes / 1048576).toFixed(2)} MB`
    : `${(bytes / 1024).toFixed(2)} KB`;
}
export default function AjustarImagem({ arquivo, onVoltar }: Props) {
  const [config, setConfig] = useState(inicial);
  const [original, setOriginal] = useState("");
  const [previa, setPrevia] = useState("");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [ocupado, setOcupado] = useState(true);
  const [erro, setErro] = useState("");
  const [dim, setDim] = useState({ largura: 0, altura: 0 });
  useEffect(() => {
    const url = URL.createObjectURL(arquivo);
    setOriginal(url);
    return () => URL.revokeObjectURL(url);
  }, [arquivo]);
  useEffect(() => {
    let ativo = true;
    const timer = setTimeout(async () => {
      try {
        const resultado = await ajustarImagem(arquivo, config);
        if (ativo) {
          setBlob(resultado);
          setErro("");
          setOcupado(false);
        }
      } catch {
        if (ativo) {
          setErro("Não foi possível ajustar a imagem.");
          setOcupado(false);
        }
      }
    }, 120);
    return () => {
      ativo = false;
      clearTimeout(timer);
    };
  }, [arquivo, config]);
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setPrevia(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  const estiloImagem = {
    maxWidth: "100%",
    maxHeight: "40vh",
    marginTop: 12,
    borderRadius: 8,
  };
  return (
    <div className="aplicativo">
      <main className="conteudo">
        <header className="cabecalho">
          <div>
            <h1>Ajustar imagem</h1>
            <p>Personalize as cores e a nitidez da imagem.</p>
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
              {dim.largura} × {dim.altura} pixels — {tamanho(arquivo.size)}
            </p>
            {original && (
              <img
                src={original}
                alt="Original"
                style={estiloImagem}
                onLoad={(e) =>
                  setDim({
                    largura: e.currentTarget.naturalWidth,
                    altura: e.currentTarget.naturalHeight,
                  })
                }
              />
            )}
          </div>
          <div style={card}>
            <h3>Imagem ajustada</h3>
            <p>
              {dim.largura} × {dim.altura} pixels —{" "}
              {ocupado
                ? "Processando..."
                : blob
                  ? tamanho(blob.size)
                  : "Aguardando"}
            </p>
            {(previa || original) && (
              <img src={previa || original} alt="Prévia" style={estiloImagem} />
            )}
          </div>
        </div>
        <div
          style={{
            ...card,
            marginTop: 20,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))",
            gap: 20,
          }}
        >
          {controles.map(({ chave, titulo, min, max }) => (
            <label key={chave}>
              {titulo}: {config[chave]}
              {chave === "temperatura" ? "" : "%"}
              <input
                type="range"
                min={min}
                max={max}
                value={config[chave]}
                style={{ display: "block", width: "100%" }}
                onChange={(e) => {
                  setOcupado(true);
                  setConfig((c) => ({ ...c, [chave]: Number(e.target.value) }));
                }}
              />
            </label>
          ))}
        </div>
        {erro && (
          <p style={{ color: "#DC2626", textAlign: "center" }}>{erro}</p>
        )}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            gap: 15,
            marginTop: 20,
          }}
        >
          <button
            className="botao-voltar"
            onClick={() => {
              if (config !== inicial) {
                setOcupado(true);
                setConfig(inicial);
              }
            }}
          >
            <RefreshCw size={18} /> Restaurar
          </button>
          <button
            className="botao-confirmar"
            disabled={ocupado || !blob || !!erro}
            onClick={() => {
              if (blob)
                salvarImagem(
                  blob,
                  `${arquivo.name.replace(/\.[^.]+$/, "")}-ajustada.png`,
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
