import { useEffect, useState } from "react";
import { ArrowLeft, Download, Eye, RefreshCw } from "lucide-react";

import { redimensionarImagem, salvarImagem } from "./services/imagens";

function formatarTamanho(bytes: number): string {
  const unidade = bytes >= 1000000 ? "MB" : "KB";
  const valor = bytes / (unidade === "MB" ? 1000000 : 1000);
  return `${valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${unidade}`;
}

type Props = {
  arquivo: File;
  onVoltar: () => void;
};

export default function RedimensionarImagem({ arquivo, onVoltar }: Props) {
  const [url, setUrl] = useState("");
  const [previa, setPrevia] = useState("");
  const [tamanhoResultado, setTamanhoResultado] = useState(0);
  const [largura, setLargura] = useState(0);
  const [altura, setAltura] = useState(0);
  const [manterProporcao, setManterProporcao] = useState(true);
  const [processando, setProcessando] = useState(false);
  const [erro, setErro] = useState("");

  const [original, setOriginal] = useState({
    largura: 0,
    altura: 0,
  });

  useEffect(() => {
    const endereco = URL.createObjectURL(arquivo);
    setUrl(endereco);

    return () => URL.revokeObjectURL(endereco);
  }, [arquivo]);

  useEffect(() => {
    return () => {
      if (previa) URL.revokeObjectURL(previa);
    };
  }, [previa]);

  function alterarLargura(valor: number) {
    setLargura(valor);
    setPrevia("");
    setErro("");

    if (manterProporcao && original.largura > 0) {
      setAltura(Math.round((valor * original.altura) / original.largura));
    }
  }

  function alterarAltura(valor: number) {
    setAltura(valor);
    setPrevia("");
    setErro("");

    if (manterProporcao && original.altura > 0) {
      setLargura(Math.round((valor * original.largura) / original.altura));
    }
  }

  function restaurar() {
    setLargura(original.largura);
    setAltura(original.altura);
    setPrevia("");
    setErro("");
  }

  async function redimensionar(salvar: boolean) {
    if (processando) return;

    setProcessando(true);
    setErro("");

    try {
      const blob = await redimensionarImagem(arquivo, largura, altura);

      setTamanhoResultado(blob.size);
      setPrevia(URL.createObjectURL(blob));

      if (salvar) {
        const nome = arquivo.name.replace(/\.[^.]+$/, "");

        salvarImagem(blob, `${nome}-${largura}x${altura}.png`);
      }
    } catch (e) {
      setErro(
        e instanceof Error
          ? e.message
          : "Não foi possível redimensionar a imagem.",
      );
    } finally {
      setProcessando(false);
    }
  }

  const inputStyle = {
    width: 130,
    padding: 12,
    borderRadius: 12,
    border: "1px solid rgba(30,64,100,0.40)",
    background: "rgba(255,255,255,0.80)",
    color: "#183746",
    fontFamily: "inherit",
    fontSize: 16,
    textAlign: "center" as const,
  };

  return (
    <div className="aplicativo">
      <main className="conteudo">
        <header className="cabecalho">
          <div>
            <h1>Redimensionar imagem</h1>
            <p>Altere as dimensões da imagem em pixels.</p>
          </div>

          <button
            className="botao-voltar"
            disabled={processando}
            onClick={onVoltar}
          >
            <ArrowLeft size={20} />
            Voltar
          </button>
        </header>

        <div
          style={{
            padding: 20,
            borderRadius: 20,
            background: "rgba(255,255,255,0.40)",
            border: "1px solid rgba(30,64,100,0.50)",
            textAlign: "center",
          }}
        >
          <img
            src={url}
            alt="Imagem original"
            onLoad={(e) => {
              const imagem = e.currentTarget;

              setOriginal({
                largura: imagem.naturalWidth,
                altura: imagem.naturalHeight,
              });

              setLargura(imagem.naturalWidth);
              setAltura(imagem.naturalHeight);
            }}
            style={{
              maxWidth: "100%",
              maxHeight: "40vh",
              objectFit: "contain",
              borderRadius: 8,
            }}
          />

          <p style={{ marginTop: 12 }}>
            Original: {original.largura} × {original.altura} pixels —{" "}
            {formatarTamanho(arquivo.size)}
          </p>
        </div>

        <div
          style={{
            marginTop: 20,
            padding: 20,
            borderRadius: 20,
            background: "rgba(255,255,255,0.45)",
            border: "1px solid rgba(30,64,100,0.50)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: 20,
              flexWrap: "wrap",
            }}
          >
            <label>
              Largura (px)
              <input
                type="number"
                min={1}
                max={16384}
                value={largura || ""}
                disabled={processando}
                onChange={(e) => alterarLargura(Number(e.target.value))}
                style={{
                  ...inputStyle,
                  display: "block",
                  marginTop: 8,
                }}
              />
            </label>

            <span style={{ fontSize: 22 }}>×</span>

            <label>
              Altura (px)
              <input
                type="number"
                min={1}
                max={16384}
                value={altura || ""}
                disabled={processando}
                onChange={(e) => alterarAltura(Number(e.target.value))}
                style={{
                  ...inputStyle,
                  display: "block",
                  marginTop: 8,
                }}
              />
            </label>
          </div>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              marginTop: 20,
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={manterProporcao}
              disabled={processando}
              onChange={(e) => {
                const ativo = e.target.checked;
                setManterProporcao(ativo);

                if (ativo && original.largura > 0) {
                  setAltura(
                    Math.round((largura * original.altura) / original.largura),
                  );

                  setPrevia("");
                }
              }}
              style={{
                width: 18,
                height: 18,
                accentColor: "#2563EB",
              }}
            />
            Manter proporção original
          </label>

          <div
            style={{
              display: "flex",
              justifyContent: "center",
              flexWrap: "wrap",
              gap: 12,
              marginTop: 20,
            }}
          >
            {[25, 50, 75, 100, 150, 200].map((percentual) => (
              <button
                key={percentual}
                className="botao-voltar"
                disabled={processando}
                onClick={() => {
                  setLargura(Math.round((original.largura * percentual) / 100));

                  setAltura(Math.round((original.altura * percentual) / 100));

                  setPrevia("");
                  setErro("");
                }}
              >
                {percentual}%
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "center",
            flexWrap: "wrap",
            gap: 15,
            marginTop: 20,
          }}
        >
          <button
            className="botao-voltar"
            disabled={processando}
            onClick={restaurar}
          >
            <RefreshCw size={18} />
            Restaurar
          </button>

          <button
            className="botao-confirmar"
            disabled={processando || largura <= 0 || altura <= 0}
            onClick={() => redimensionar(false)}
          >
            <Eye size={18} /> Visualizar
          </button>

          <button
            className="botao-confirmar"
            disabled={processando || largura <= 0 || altura <= 0}
            onClick={() => redimensionar(true)}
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

        {previa && (
          <div
            style={{
              marginTop: 20,
              padding: 20,
              borderRadius: 20,
              background: "rgba(255,255,255,0.45)",
              border: "1px solid rgba(30,64,100,0.50)",
              textAlign: "center",
            }}
          >
            <h3>Prévia da imagem</h3>

            <p>
              {Math.round(largura)} × {Math.round(altura)} pixels —{" "}
              {formatarTamanho(tamanhoResultado)}
            </p>

            <img
              src={previa}
              alt="Imagem redimensionada"
              style={{
                maxWidth: "100%",
                maxHeight: "40vh",
                marginTop: 15,
                borderRadius: 8,
              }}
            />
          </div>
        )}
      </main>
    </div>
  );
}
