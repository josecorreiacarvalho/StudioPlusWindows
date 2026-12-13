import { useEffect, useState, useRef, type PointerEvent } from "react";
import { ArrowLeft, Download, RefreshCw } from "lucide-react";
import {
  carregarImagem,
  salvarImagem,
  type ConfigMarcaDagua,
} from "./services/imagens";

type Props = { arquivo: File; onVoltar: () => void };
const inicial: ConfigMarcaDagua = {
  tipo: "texto",
  texto: "Marca-d'água",
  cor: "#FFFFFF",
  tamanho: 100,
  opacidade: 60,
  rotacao: 0,
  x: 50,
  y: 50,
};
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
    ? `${(bytes / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} MB`
    : `${(bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} KB`;
}

export default function MarcaDagua({ arquivo, onVoltar }: Props) {
  const [original, setOriginal] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [base, setBase] = useState<HTMLImageElement | null>(null);
  const [marca, setMarca] = useState<HTMLImageElement | null>(null);
  const [config, setConfig] = useState(inicial);
  const [dim, setDim] = useState({ largura: 0, altura: 0 });
  const [blob, setBlob] = useState<Blob | null>(null);
  const [ocupado, setOcupado] = useState(true);
  const [erro, setErro] = useState("");
  const arrastando = useRef(false);
  const seletor = useRef<HTMLInputElement>(null);
  const max = Math.max(10, dim.largura, dim.altura);
  function alterar(p: Partial<ConfigMarcaDagua>) {
    setConfig((c) => ({ ...c, ...p }));
    setOcupado(true);
  }
  useEffect(() => {
    const u = URL.createObjectURL(arquivo);
    setOriginal(u);
    return () => URL.revokeObjectURL(u);
  }, [arquivo]);
  useEffect(() => {
    let ativo = true;
    carregarImagem(arquivo)
      .then((i) => {
        if (ativo) setBase(i);
      })
      .catch(() => {
        if (ativo) {
          setErro("Não foi possível abrir a imagem.");
          setOcupado(false);
        }
      });
    return () => {
      ativo = false;
    };
  }, [arquivo]);
  useEffect(() => {
    let ativo = true;
    setMarca(null);
    if (config.imagem)
      carregarImagem(config.imagem)
        .then((i) => {
          if (ativo) setMarca(i);
        })
        .catch(() => {
          if (ativo) setErro("Não foi possível abrir a marca-d'água.");
        });
    return () => {
      ativo = false;
    };
  }, [config.imagem]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !base) return;
    if (canvas.width !== base.naturalWidth) canvas.width = base.naturalWidth;
    if (canvas.height !== base.naturalHeight)
      canvas.height = base.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(base, 0, 0);
    ctx.save();
    ctx.globalAlpha = config.opacidade / 100;
    ctx.translate(
      (canvas.width * config.x) / 100,
      (canvas.height * config.y) / 100,
    );
    ctx.rotate((config.rotacao * Math.PI) / 180);
    if (config.tipo === "texto") {
      ctx.font = `600 ${config.tamanho}px Poppins, Arial`;
      ctx.fillStyle = config.cor;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(config.texto, 0, 0);
    } else if (marca) {
      const h = (config.tamanho * marca.naturalHeight) / marca.naturalWidth;
      ctx.drawImage(marca, -config.tamanho / 2, -h / 2, config.tamanho, h);
    }
    ctx.restore();
    setOcupado(true);
    let ativo = true;
    const timer = setTimeout(
      () =>
        canvas.toBlob((b) => {
          if (!ativo) return;
          setBlob(b);
          setOcupado(false);
          if (!b) setErro("Não foi possível gerar o PNG.");
        }, "image/png"),
      150,
    );
    return () => {
      ativo = false;
      clearTimeout(timer);
    };
  }, [base, marca, config]);
  function mover(e: PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    alterar({
      x: Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)),
      y: Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100)),
    });
  }
  return (
    <div className="aplicativo">
      <main className="conteudo">
        <header className="cabecalho">
          <div>
            <h1>Marca-d'água</h1>
            <p>Personalize e arraste a marca sobre a imagem.</p>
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
            <img
              src={original}
              alt="Original"
              onLoad={(e) => {
                const i = e.currentTarget;
                setDim({ largura: i.naturalWidth, altura: i.naturalHeight });
                alterar({
                  tamanho: Math.max(1, Math.round(i.naturalWidth / 10)),
                });
              }}
              style={{
                maxWidth: "100%",
                maxHeight: "40vh",
                marginTop: 12,
                borderRadius: 8,
              }}
            />
          </div>
          <div style={card}>
            <h3>Imagem com marca-d'água</h3>
            <p>
              {dim.largura} × {dim.altura} pixels —{" "}
              {blob ? tamanho(blob.size) : "Aguardando"}
            </p>
            {
              <canvas
                ref={canvasRef}
                aria-label="Prévia da marca-d’água"
                onPointerDown={(e) => {
                  arrastando.current = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  mover(e);
                }}
                onPointerMove={(e) => {
                  if (arrastando.current) mover(e);
                }}
                onPointerUp={() => {
                  arrastando.current = false;
                }}
                onLostPointerCapture={() => {
                  arrastando.current = false;
                }}
                onPointerCancel={() => {
                  arrastando.current = false;
                }}
                style={{
                  maxWidth: "100%",
                  maxHeight: "40vh",
                  marginTop: 12,
                  borderRadius: 8,
                  cursor: "move",
                  touchAction: "none",
                  userSelect: "none",
                }}
              />
            }
          </div>
        </div>
        <div style={{ ...card, marginTop: 20 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <button
              className="botao-voltar"
              aria-pressed={config.tipo === "texto"}
              onClick={() => alterar({ tipo: "texto" })}
            >
              Texto
            </button>
            <button
              className="botao-voltar"
              aria-pressed={config.tipo === "imagem"}
              onClick={() => {
                alterar({ tipo: "imagem" });
                seletor.current?.click();
              }}
            >
              Imagem
            </button>
            <input
              ref={seletor}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) alterar({ tipo: "imagem", imagem: f });
                e.target.value = "";
              }}
            />
          </div>
          <div
            style={{
              marginTop: 16,
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            {config.tipo === "texto" ? (
              <>
                <input
                  aria-label="Texto da marca"
                  value={config.texto}
                  onChange={(e) => alterar({ texto: e.target.value })}
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    fontFamily: "inherit",
                    maxWidth: "100%",
                  }}
                />
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  Cor
                  <input
                    type="color"
                    value={config.cor}
                    onChange={(e) => alterar({ cor: e.target.value })}
                  />
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      background: "#FFFFFF",
                      border: "1px solid #94A3B8",
                      borderRadius: 10,
                      padding: "8px 10px",
                      color: "#183746",
                    }}
                  >
                    <span>#</span>
                    <input
                      key={config.cor}
                      aria-label="Cor HEX"
                      defaultValue={config.cor.slice(1).toUpperCase()}
                      maxLength={6}
                      onChange={(e) => {
                        const valor = e.target.value
                          .replace(/[^0-9A-Fa-f]/g, "")
                          .toUpperCase();

                        e.target.value = valor;

                        if (valor.length === 6) {
                          alterar({ cor: `#${valor}` });
                        }
                      }}
                      style={{
                        width: 75,
                        border: "none",
                        outline: "none",
                        background: "transparent",
                        color: "#183746",
                        fontFamily: "inherit",
                      }}
                    />
                  </div>
                </label>
              </>
            ) : (
              <span>
                {config.imagem?.name ||
                  "Selecione uma imagem para a marca-d'água"}
              </span>
            )}
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))",
              gap: 20,
              marginTop: 20,
            }}
          >
            <label>
              Tamanho: {config.tamanho} px
              <input
                style={{ display: "block", width: "100%" }}
                type="range"
                min={1}
                max={max}
                value={config.tamanho}
                onChange={(e) => alterar({ tamanho: Number(e.target.value) })}
              />
            </label>
            <label>
              Opacidade: {config.opacidade}%
              <input
                style={{ display: "block", width: "100%" }}
                type="range"
                min={0}
                max={100}
                value={config.opacidade}
                onChange={(e) => alterar({ opacidade: Number(e.target.value) })}
              />
            </label>
            <label>
              Rotação: {config.rotacao}°
              <input
                style={{ display: "block", width: "100%" }}
                type="range"
                min={-180}
                max={180}
                value={config.rotacao}
                onChange={(e) => alterar({ rotacao: Number(e.target.value) })}
              />
            </label>
          </div>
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
            onClick={() =>
              alterar({
                ...inicial,
                imagem: undefined,
                tamanho: Math.max(1, Math.round(dim.largura / 10)),
              })
            }
          >
            <RefreshCw size={18} /> Restaurar
          </button>
          <button
            className="botao-confirmar"
            disabled={ocupado || !blob || (config.tipo === "imagem" && !marca)}
            onClick={() => {
              if (blob)
                salvarImagem(
                  blob,
                  `${arquivo.name.replace(/\.[^.]+$/, "")}-marca-dagua.png`,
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
