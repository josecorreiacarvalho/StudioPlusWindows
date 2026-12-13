import { useEffect, useState } from "react";
import { ArrowLeft, Download, Eye, RefreshCw } from "lucide-react";
import { comprimirImagem, salvarImagem } from "./services/imagens";

type Props = { arquivo: File; onVoltar: () => void };

function tamanho(bytes: number) {
  return bytes >= 1048576
    ? `${(bytes / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} MB`
    : `${(bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} KB`;
}

const painel = {
  padding: 20,
  borderRadius: 20,
  background: "rgba(255,255,255,0.45)",
  border: "1px solid rgba(30,64,100,0.50)",
  textAlign: "center" as const,
};

export default function ComprimirImagem({ arquivo, onVoltar }: Props) {
  const [url, setUrl] = useState("");
  const [previa, setPrevia] = useState("");
  const [resultado, setResultado] = useState<Blob | null>(null);
  const [atualizando, setAtualizando] = useState(true);
  const [revisao, setRevisao] = useState(0);
  const [qualidade, setQualidade] = useState(80);
  const [formato, setFormato] = useState<"jpg" | "webp">("jpg");
  const [processando, setProcessando] = useState(false);
  const [erro, setErro] = useState("");
  const [dimensoes, setDimensoes] = useState("");

  useEffect(() => {
    const endereco = URL.createObjectURL(arquivo);
    setUrl(endereco);
    return () => URL.revokeObjectURL(endereco);
  }, [arquivo]);

  useEffect(() => {
    if (!resultado) return;
    const endereco = URL.createObjectURL(resultado);
    setPrevia(endereco);
  }, [resultado]);

  useEffect(() => {
    return () => {
      if (previa) URL.revokeObjectURL(previa);
    };
  }, [previa]);

  useEffect(() => {
    let cancelado = false;
    setAtualizando(true);
    setErro("");
    const timer = window.setTimeout(async () => {
      try {
        const blob = await comprimirImagem(arquivo, qualidade, formato);
        if (!cancelado) setResultado(blob);
      } catch (e) {
        if (!cancelado)
          setErro(
            e instanceof Error
              ? e.message
              : "Não foi possível comprimir a imagem.",
          );
      } finally {
        if (!cancelado) setAtualizando(false);
      }
    }, 180);
    return () => {
      cancelado = true;
      window.clearTimeout(timer);
    };
  }, [arquivo, qualidade, formato, revisao]);

  function limpar() {
    setErro("");
  }

  async function processar(salvar: boolean) {
    if (processando) return;
    if (!salvar) {
      setRevisao((v) => v + 1);
      return;
    }
    setProcessando(true);
    setErro("");
    try {
      const blob = await comprimirImagem(arquivo, qualidade, formato);
      setResultado(blob);
      salvarImagem(
        blob,
        `${arquivo.name.replace(/\.[^.]+$/, "")}-comprimida.${formato}`,
      );
    } catch (e) {
      setErro(
        e instanceof Error ? e.message : "Não foi possível comprimir a imagem.",
      );
    } finally {
      setProcessando(false);
    }
  }

  const reducao =
    resultado && arquivo.size > 0
      ? (1 - resultado.size / arquivo.size) * 100
      : 0;
  return (
    <div className="aplicativo">
      <main className="conteudo">
        <header className="cabecalho">
          <div>
            <h1>Comprimir imagem</h1>
            <p>Reduza o tamanho do arquivo sem alterar as dimensões.</p>
          </div>
          <button
            className="botao-voltar"
            disabled={processando}
            onClick={onVoltar}
          >
            <ArrowLeft size={20} /> Voltar
          </button>
        </header>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 18,
          }}
        >
          <div style={painel}>
            <h3>Imagem original</h3>
            <p>
              {dimensoes} — {tamanho(arquivo.size)}
            </p>
            {url && (
              <img
                src={url}
                alt="Original"
                onLoad={(e) =>
                  setDimensoes(
                    `${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight} pixels`,
                  )
                }
                style={{
                  maxWidth: "100%",
                  maxHeight: "40vh",
                  objectFit: "contain",
                  marginTop: 15,
                  borderRadius: 8,
                }}
              />
            )}
          </div>
          <div style={painel}>
            <h3>Imagem comprimida</h3>
            {atualizando && (
              <p style={{ fontSize: 12 }}>Atualizando prévia...</p>
            )}
            {resultado ? (
              <>
                <p>
                  {dimensoes} — {tamanho(resultado.size)}
                </p>
                <p
                  style={{
                    color: reducao >= 0 ? "#047857" : "#B45309",
                    marginTop: 6,
                  }}
                >
                  {reducao >= 0
                    ? `Redução de ${reducao.toFixed(1)}%`
                    : `Aumento de ${Math.abs(reducao).toFixed(1)}% — diminua a qualidade ou altere o formato.`}
                </p>
                {previa && (
                  <img
                    src={previa}
                    alt="Comprimida"
                    style={{
                      maxWidth: "100%",
                      maxHeight: "40vh",
                      objectFit: "contain",
                      marginTop: 15,
                      borderRadius: 8,
                    }}
                  />
                )}
              </>
            ) : (
              <p style={{ marginTop: 30 }}>Aguardando prévia da imagem.</p>
            )}
          </div>
        </div>
        <div style={{ ...painel, marginTop: 20 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: 12,
              marginBottom: 20,
            }}
          >
            {(["jpg", "webp"] as const).map((item) => (
              <button
                key={item}
                className="botao-voltar"
                disabled={processando}
                aria-pressed={formato === item}
                style={{
                  border:
                    formato === item
                      ? "2px solid #2563EB"
                      : "1px solid rgba(30,64,100,0.40)",
                }}
                onClick={() => {
                  setFormato(item);
                  limpar();
                }}
              >
                {item.toUpperCase()}
              </button>
            ))}
          </div>
          <label style={{ display: "block" }}>
            Qualidade: <strong>{qualidade}%</strong>
            <input
              type="range"
              min={1}
              max={100}
              value={qualidade}
              disabled={processando}
              onChange={(e) => {
                setQualidade(Number(e.target.value));
                limpar();
              }}
              style={{
                display: "block",
                width: "min(100%, 600px)",
                margin: "16px auto",
                accentColor: "#2563EB",
              }}
            />
          </label>
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            {[25, 50, 75, 90, 100].map((valor) => (
              <button
                key={valor}
                className="botao-voltar"
                disabled={processando}
                onClick={() => {
                  setQualidade(valor);
                  limpar();
                }}
              >
                {valor}%
              </button>
            ))}
          </div>
          {formato === "jpg" && (
            <p style={{ fontSize: 12, marginTop: 15 }}>
              No JPG, áreas transparentes ficam brancas.
            </p>
          )}
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            gap: 15,
            flexWrap: "wrap",
            marginTop: 20,
          }}
        >
          <button
            className="botao-voltar"
            disabled={processando}
            onClick={() => {
              setQualidade(80);
              setFormato("jpg");
              limpar();
            }}
          >
            <RefreshCw size={18} /> Restaurar
          </button>
          <button
            className="botao-confirmar"
            disabled={processando}
            onClick={() => processar(false)}
          >
            <Eye size={18} /> Visualizar
          </button>
          <button
            className="botao-confirmar"
            disabled={processando}
            onClick={() => processar(true)}
          >
            <Download size={18} /> Salvar imagem
          </button>
        </div>
        {processando && (
          <p style={{ textAlign: "center", marginTop: 15 }}>
            Processando imagem...
          </p>
        )}
        {erro && <p style={{ color: "#DC2626", marginTop: 15 }}>{erro}</p>}
      </main>
    </div>
  );
}
