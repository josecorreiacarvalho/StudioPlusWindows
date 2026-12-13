import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { ArrowLeft, Crop, Download, X } from "lucide-react";
import { recortarImagem, salvarImagem } from "./services/imagens";

type Props = {
  arquivo: File;
  onVoltar: () => void;
};

type Area = {
  x: number;
  y: number;
  largura: number;
  altura: number;
};

type Ponto = {
  x: number;
  y: number;
};

type Modo =
  | "novo"
  | "mover"
  | "n"
  | "s"
  | "l"
  | "o"
  | "nl"
  | "no"
  | "sl"
  | "so";

const limitar = (valor: number, min: number, max: number) =>
  Math.max(min, Math.min(max, valor));

const alcas = [
  { modo: "no", left: "0%", top: "0%", cursor: "nwse-resize" },
  { modo: "n", left: "50%", top: "0%", cursor: "ns-resize" },
  { modo: "nl", left: "100%", top: "0%", cursor: "nesw-resize" },
  { modo: "o", left: "0%", top: "50%", cursor: "ew-resize" },
  { modo: "l", left: "100%", top: "50%", cursor: "ew-resize" },
  { modo: "so", left: "0%", top: "100%", cursor: "nesw-resize" },
  { modo: "s", left: "50%", top: "100%", cursor: "ns-resize" },
  { modo: "sl", left: "100%", top: "100%", cursor: "nwse-resize" },
] as const;

export default function RecortarImagem({ arquivo, onVoltar }: Props) {
  const [url, setUrl] = useState("");
  const [previa, setPrevia] = useState("");
  const [area, setArea] = useState<Area | null>(null);
  const [erro, setErro] = useState("");
  const [processando, setProcessando] = useState(false);
  const [dimensoes, setDimensoes] = useState({
    largura: 0,
    altura: 0,
  });

  const imagemRef = useRef<HTMLImageElement>(null);
  const painelRef = useRef<HTMLDivElement>(null);

  const gesto = useRef<{
    modo: Modo;
    inicio: Ponto;
    original: Area | null;
  } | null>(null);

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

  function cancelarSelecao() {
    gesto.current = null;
    setArea(null);
    setPrevia("");
    setErro("");
  }

  useEffect(() => {
    function teclado(e: KeyboardEvent) {
      if (e.key === "Escape" && !processando) {
        gesto.current = null;
        setArea(null);
        setPrevia("");
        setErro("");
      }
    }

    window.addEventListener("keydown", teclado);

    return () => {
      window.removeEventListener("keydown", teclado);
    };
  }, [processando]);

  function coordenadas(clientX: number, clientY: number): Ponto {
    const imagem = imagemRef.current!;
    const rect = imagem.getBoundingClientRect();

    return {
      x: limitar(
        ((clientX - rect.left) / rect.width) * imagem.naturalWidth,
        0,
        imagem.naturalWidth,
      ),
      y: limitar(
        ((clientY - rect.top) / rect.height) * imagem.naturalHeight,
        0,
        imagem.naturalHeight,
      ),
    };
  }

  function iniciar(e: PointerEvent<HTMLDivElement>, modo: Modo) {
    if (processando || !imagemRef.current?.naturalWidth || e.button !== 0)
      return;

    e.preventDefault();
    e.stopPropagation();

    const ponto = coordenadas(e.clientX, e.clientY);

    gesto.current = {
      modo,
      inicio: ponto,
      original: area ? { ...area } : null,
    };

    setPrevia("");
    setErro("");

    if (modo === "novo") {
      setArea({
        x: ponto.x,
        y: ponto.y,
        largura: 0,
        altura: 0,
      });
    }

    painelRef.current?.setPointerCapture(e.pointerId);
  }

  function movimentar(e: PointerEvent<HTMLDivElement>) {
    const atual = gesto.current;
    const imagem = imagemRef.current;

    if (!atual || !imagem) return;

    const ponto = coordenadas(e.clientX, e.clientY);
    const W = imagem.naturalWidth;
    const H = imagem.naturalHeight;

    const dx = ponto.x - atual.inicio.x;
    const dy = ponto.y - atual.inicio.y;

    if (atual.modo === "novo") {
      setArea({
        x: Math.min(atual.inicio.x, ponto.x),
        y: Math.min(atual.inicio.y, ponto.y),
        largura: Math.abs(dx),
        altura: Math.abs(dy),
      });

      return;
    }

    const original = atual.original;

    if (!original) return;

    if (atual.modo === "mover") {
      setArea({
        ...original,
        x: limitar(original.x + dx, 0, W - original.largura),
        y: limitar(original.y + dy, 0, H - original.altura),
      });

      return;
    }

    let esquerda = original.x;
    let direita = original.x + original.largura;
    let topo = original.y;
    let base = original.y + original.altura;

    if (atual.modo.includes("o")) {
      esquerda = limitar(original.x + dx, 0, direita - 1);
    }

    if (atual.modo.includes("l")) {
      direita = limitar(original.x + original.largura + dx, esquerda + 1, W);
    }

    if (atual.modo.includes("n")) {
      topo = limitar(original.y + dy, 0, base - 1);
    }

    if (atual.modo.includes("s")) {
      base = limitar(original.y + original.altura + dy, topo + 1, H);
    }

    setArea({
      x: esquerda,
      y: topo,
      largura: direita - esquerda,
      altura: base - topo,
    });
  }

  function finalizar(e: PointerEvent<HTMLDivElement>) {
    gesto.current = null;

    if (painelRef.current?.hasPointerCapture(e.pointerId)) {
      painelRef.current.releasePointerCapture(e.pointerId);
    }

    setArea((atual) => {
      if (atual && (atual.largura < 1 || atual.altura < 1)) {
        return null;
      }

      return atual;
    });
  }

  async function gerarRecorte(salvar: boolean) {
    if (!area || processando) return;

    const x = Math.round(area.x);
    const y = Math.round(area.y);

    const largura = Math.min(dimensoes.largura - x, Math.round(area.largura));

    const altura = Math.min(dimensoes.altura - y, Math.round(area.altura));

    setProcessando(true);
    setErro("");

    try {
      const blob = await recortarImagem(arquivo, x, y, largura, altura);

      if (salvar) {
        const nome = arquivo.name.replace(/\.[^.]+$/, "");
        salvarImagem(blob, `${nome}-recortada.png`);
      } else {
        setPrevia(URL.createObjectURL(blob));
      }
    } catch (e) {
      setErro(
        e instanceof Error ? e.message : "Não foi possível recortar a imagem.",
      );
    } finally {
      setProcessando(false);
    }
  }

  const selecaoValida = area !== null && area.largura >= 1 && area.altura >= 1;

  return (
    <div className="aplicativo">
      <main className="conteudo">
        <header className="cabecalho">
          <div>
            <h1>Recortar imagem</h1>
            <p>Selecione, mova ou ajuste a área de recorte.</p>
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
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            padding: 20,
            borderRadius: 20,
            background: "rgba(255,255,255,0.40)",
            border: "1px solid rgba(30,64,100,0.50)",
          }}
        >
          <div
            ref={painelRef}
            style={{
              position: "relative",
              display: "inline-block",
              maxWidth: "100%",
              lineHeight: 0,
              cursor: "crosshair",
              touchAction: "none",
              userSelect: "none",
            }}
            onPointerDown={(e) => iniciar(e, "novo")}
            onPointerMove={movimentar}
            onPointerUp={finalizar}
            onPointerCancel={finalizar}
            onLostPointerCapture={() => {
              gesto.current = null;
            }}
          >
            <img
              ref={imagemRef}
              src={url}
              alt="Imagem original"
              draggable={false}
              onLoad={(e) => {
                setDimensoes({
                  largura: e.currentTarget.naturalWidth,
                  altura: e.currentTarget.naturalHeight,
                });
              }}
              style={{
                display: "block",
                maxWidth: "100%",
                maxHeight: "50vh",
                objectFit: "contain",
              }}
            />

            {area && dimensoes.largura > 0 && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  overflow: "hidden",
                  pointerEvents: "none",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    left: `${(area.x / dimensoes.largura) * 100}%`,
                    top: `${(area.y / dimensoes.altura) * 100}%`,
                    width: `${(area.largura / dimensoes.largura) * 100}%`,
                    height: `${(area.altura / dimensoes.altura) * 100}%`,
                    boxShadow: "0 0 0 9999px rgba(0,0,0,0.60)",
                  }}
                />
              </div>
            )}

            {area && dimensoes.largura > 0 && (
              <div
                onPointerDown={(e) => iniciar(e, "mover")}
                style={{
                  position: "absolute",
                  left: `${(area.x / dimensoes.largura) * 100}%`,
                  top: `${(area.y / dimensoes.altura) * 100}%`,
                  width: `${(area.largura / dimensoes.largura) * 100}%`,
                  height: `${(area.altura / dimensoes.altura) * 100}%`,
                  border: "2px solid #FFFFFF",
                  boxSizing: "border-box",
                  outline: "1px solid #2563EB",
                  cursor: "move",
                }}
              >
                {[33.33, 66.66].map((posicao) => (
                  <div key={posicao}>
                    <div
                      style={{
                        position: "absolute",
                        left: `${posicao}%`,
                        top: 0,
                        bottom: 0,
                        borderLeft: "1px solid rgba(255,255,255,0.65)",
                        pointerEvents: "none",
                      }}
                    />

                    <div
                      style={{
                        position: "absolute",
                        top: `${posicao}%`,
                        left: 0,
                        right: 0,
                        borderTop: "1px solid rgba(255,255,255,0.65)",
                        pointerEvents: "none",
                      }}
                    />
                  </div>
                ))}

                {alcas.map((alca) => (
                  <div
                    key={alca.modo}
                    onPointerDown={(e) => iniciar(e, alca.modo)}
                    style={{
                      position: "absolute",
                      left: alca.left,
                      top: alca.top,
                      width: 12,
                      height: 12,
                      background: "#FFFFFF",
                      border: "1px solid #2563EB",
                      borderRadius: 3,
                      transform: "translate(-50%, -50%)",
                      cursor: alca.cursor,
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        <div
          style={{
            textAlign: "center",
            marginTop: 15,
            color: "#183746",
            fontWeight: 600,
          }}
        >
          {selecaoValida && area
            ? `Recorte: ${Math.round(area.largura)} × ${Math.round(area.altura)} pixels`
            : `Imagem original: ${dimensoes.largura} × ${dimensoes.altura} pixels`}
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
            disabled={processando || !area}
            onClick={cancelarSelecao}
          >
            <X size={18} />
            Cancelar seleção
          </button>

          <button
            className="botao-confirmar"
            disabled={processando || !selecaoValida}
            onClick={() => gerarRecorte(false)}
          >
            <Crop size={18} /> Visualizar recorte
          </button>

          <button
            className="botao-confirmar"
            disabled={processando || !selecaoValida}
            onClick={() => gerarRecorte(true)}
          >
            <Download size={18} /> Salvar imagem
          </button>
        </div>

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
            <h3>Prévia do recorte</h3>

            <img
              src={previa}
              alt="Imagem recortada"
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
