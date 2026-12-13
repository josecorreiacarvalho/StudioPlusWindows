import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  ArrowLeft,
  Eraser,
  Download,
  Brush,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Hand,
} from "lucide-react";
import { removerFundoImagem, salvarImagem } from "./services/imagens";

type Props = { arquivo: File; onVoltar: () => void };
type Ponto = { x: number; y: number };
function tamanho(bytes: number) {
  const mb = bytes >= 1048576;
  return `${(bytes / (mb ? 1048576 : 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${mb ? "MB" : "KB"}`;
}
async function decodificar(blob: Blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}
function gerarPNG(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) =>
        b ? resolve(b) : reject(new Error("Não foi possível gerar o PNG.")),
      "image/png",
    ),
  );
}
export default function RemoverFundo({ arquivo, onVoltar }: Props) {
  const [original, setOriginal] = useState("");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [processando, setProcessando] = useState(false);
  const [progresso, setProgresso] = useState(0);
  const [etapa, setEtapa] = useState("Preparando modelo...");
  const [erro, setErro] = useState("");
  const [modo, setModo] = useState<"apagar" | "restaurar" | "mover">("apagar");
  const [pincel, setPincel] = useState(40);
  const [opacidade, setOpacidade] = useState(50);
  const [zoom, setZoom] = useState(100);
  const [pronto, setPronto] = useState(false);
  const [editando, setEditando] = useState(false);
  const [historico, setHistorico] = useState({ antes: 0, depois: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const painelRef = useRef<HTMLDivElement>(null);
  const fonte = useRef<HTMLCanvasElement | null>(null);
  const antes = useRef<ImageData[]>([]);
  const depois = useRef<ImageData[]>([]);
  const arrasto = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const ultimo = useRef<Ponto | null>(null);
  const [larguraBase, setLarguraBase] = useState(1);
  const [dim, setDim] = useState({ w: 1, h: 1 });
  useEffect(() => {
    const url = URL.createObjectURL(arquivo);
    setOriginal(url);
    return () => URL.revokeObjectURL(url);
  }, [arquivo]);
  useEffect(() => {
    const el = painelRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() =>
      setLarguraBase(
        Math.max(
          1,
          Math.min(el.clientWidth, (el.clientHeight * dim.w) / dim.h),
        ),
      ),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [dim, pronto]);
  useEffect(() => {
    const painel = painelRef.current;
    if (!painel || !pronto) return;
    function zoomMouse(e: WheelEvent) {
      e.preventDefault();
      if (processando || editando || e.deltaY === 0) return;
      setZoom((z) =>
        Math.max(100, Math.min(400, z + (e.deltaY < 0 ? 25 : -25))),
      );
    }
    painel.addEventListener("wheel", zoomMouse, { passive: false });
    return () => painel.removeEventListener("wheel", zoomMouse);
  }, [pronto, processando, editando]);
  function atualizarHistorico() {
    setHistorico({
      antes: antes.current.length,
      depois: depois.current.length,
    });
  }
  function guardar(lista: ImageData[], dados: ImageData) {
    lista.push(dados);
    // Limita o consumo de memória em imagens grandes.
    while (
      lista.length > 15 ||
      (lista.length > 1 &&
        lista.length * dados.data.byteLength > 96 * 1024 * 1024)
    )
      lista.shift();
  }
  async function atualizarPNG() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      setBlob(await gerarPNG(canvas));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao gerar PNG.");
    }
  }
  async function remover() {
    if (processando || editando) return;
    setProcessando(true);
    setProgresso(0);
    setEtapa("Preparando modelo...");
    setErro("");
    try {
      const resultado = await removerFundoImagem(arquivo, (valor) => {
        if (!Number.isFinite(valor)) return;
        setProgresso((anterior) =>
          Math.max(anterior, Math.min(99, Math.round(valor))),
        );
        setEtapa(
          valor >= 100
            ? "Processando imagem — aguardando a IA..."
            : "Carregando recursos do modelo...",
        );
      });
      const [img, orig] = await Promise.all([
        decodificar(resultado),
        decodificar(arquivo),
      ]);
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas indisponível.");
      ctx.drawImage(img, 0, 0);
      const src = document.createElement("canvas");
      src.width = canvas.width;
      src.height = canvas.height;
      const sc = src.getContext("2d");
      if (!sc) throw new Error("Canvas indisponível.");
      sc.drawImage(orig, 0, 0, src.width, src.height);
      fonte.current = src;
      antes.current = [];
      depois.current = [];
      atualizarHistorico();
      setDim({ w: canvas.width, h: canvas.height });
      setZoom(100);
      setBlob(resultado);
      setPronto(true);
      setProgresso(100);
      setEtapa("Concluído");
    } catch (e) {
      setErro(
        e instanceof Error ? e.message : "Não foi possível remover o fundo.",
      );
    } finally {
      setProcessando(false);
    }
  }
  function ponto(e: PointerEvent<HTMLCanvasElement>): Ponto {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * e.currentTarget.width) / r.width,
      y: ((e.clientY - r.top) * e.currentTarget.height) / r.height,
    };
  }
  function pintar(a: Ponto, b: Ponto) {
    const canvas = canvasRef.current;
    const src = fonte.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !src) return;
    const raio = pincel / 2;
    ctx.save();
    ctx.beginPath();
    if (a.x === b.x && a.y === b.y) ctx.arc(b.x, b.y, raio, 0, Math.PI * 2);
    else {
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      ctx.arc(a.x, a.y, raio, ang + Math.PI / 2, ang + (3 * Math.PI) / 2);
      ctx.arc(b.x, b.y, raio, ang - Math.PI / 2, ang + Math.PI / 2);
      ctx.closePath();
    }
    ctx.clip();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (modo === "restaurar") ctx.drawImage(src, 0, 0);
    ctx.restore();
  }
  function iniciar(e: PointerEvent<HTMLCanvasElement>) {
    if (
      !pronto ||
      processando ||
      ultimo.current ||
      arrasto.current ||
      e.button !== 0
    )
      return;
    if (modo === "mover") {
      const painel = painelRef.current;
      if (!painel) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      arrasto.current = {
        x: e.clientX,
        y: e.clientY,
        left: painel.scrollLeft,
        top: painel.scrollTop,
      };
      setEditando(true);
      return;
    }
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    guardar(
      antes.current,
      ctx.getImageData(0, 0, e.currentTarget.width, e.currentTarget.height),
    );
    depois.current = [];
    atualizarHistorico();
    e.currentTarget.setPointerCapture(e.pointerId);
    ultimo.current = ponto(e);
    setEditando(true);
    pintar(ultimo.current, ultimo.current);
  }
  function mover(e: PointerEvent<HTMLCanvasElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    if (arrasto.current) {
      const painel = painelRef.current;
      const inicio = arrasto.current;
      if (painel) {
        painel.scrollLeft = inicio.left - (e.clientX - inicio.x);
        painel.scrollTop = inicio.top - (e.clientY - inicio.y);
      }
      return;
    }
    if (!ultimo.current) return;
    const p = ponto(e);
    pintar(ultimo.current, p);
    ultimo.current = p;
  }
  function terminar() {
    if (arrasto.current) {
      arrasto.current = null;
      setEditando(false);
      return;
    }
    if (!ultimo.current) return;
    ultimo.current = null;
    setEditando(false);
    void atualizarPNG();
  }
  function navegarHistorico(refazer: boolean) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || editando || processando) return;
    const origem = refazer ? depois.current : antes.current;
    const destino = refazer ? antes.current : depois.current;
    const dados = origem.pop();
    if (!dados) return;
    guardar(destino, ctx.getImageData(0, 0, canvas.width, canvas.height));
    ctx.putImageData(dados, 0, 0);
    atualizarHistorico();
    void atualizarPNG();
  }
  function recuperarOpacidade() {
    const canvas = canvasRef.current;
    const src = fonte.current;
    const ctx = canvas?.getContext("2d");
    const sc = src?.getContext("2d");
    if (!canvas || !ctx || !sc || !pronto || processando || editando) return;
    const dados = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const orig = sc.getImageData(0, 0, canvas.width, canvas.height);
    guardar(antes.current, ctx.getImageData(0, 0, canvas.width, canvas.height));
    depois.current = [];
    for (let i = 3; i < dados.data.length; i += 4) {
      const a = dados.data[i];
      if (a < 32 || a >= orig.data[i]) continue;
      const novo = Math.min(
        orig.data[i],
        Math.round(a + ((255 - a) * opacidade) / 100),
      );
      if (novo <= a) continue;
      dados.data[i - 3] = orig.data[i - 3];
      dados.data[i - 2] = orig.data[i - 2];
      dados.data[i - 1] = orig.data[i - 1];
      dados.data[i] = novo;
    }
    ctx.putImageData(dados, 0, 0);
    atualizarHistorico();
    void atualizarPNG();
  }
  async function salvar() {
    if (!canvasRef.current || !pronto || editando) return;
    try {
      const png = await gerarPNG(canvasRef.current);
      salvarImagem(
        png,
        `${arquivo.name.replace(/\.[^.]+$/, "")}-sem-fundo.png`,
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  }
  const cardStyle = {
    padding: 20,
    borderRadius: 20,
    background: "rgba(255,255,255,0.45)",
    border: "1px solid rgba(30,64,100,0.50)",
    textAlign: "center" as const,
    minWidth: 0,
  };
  const ocupado = processando || editando;
  return (
    <div className="aplicativo">
      <main className="conteudo">
        <header className="cabecalho">
          <div>
            <h1>Remover fundo</h1>
            <p>
              Remova o fundo com inteligência artificial e refine o recorte.
            </p>
          </div>
          <button
            className="botao-voltar"
            disabled={ocupado}
            onClick={onVoltar}
          >
            <ArrowLeft size={20} />
            Voltar
          </button>
        </header>
        {(processando || progresso === 100) && (
          <div style={{ ...cardStyle, marginBottom: 16, padding: 12 }}>
            <p>{etapa}</p>
            <div
              role="progressbar"
              aria-label="Progresso dos recursos"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progresso}
              style={{
                height: 16,
                marginTop: 8,
                borderRadius: 10,
                background: "#CBD5E1",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${progresso}%`,
                  background: "#2563EB",
                  transition: "width 180ms ease",
                  borderRadius: 10,
                }}
              />
            </div>
            <p>
              {progresso}% {processando ? "" : "— Concluído"}
            </p>
            {processando && (
              <progress
                aria-label="Processamento em andamento"
                style={{ width: "100%", height: 6, accentColor: "#2563EB" }}
              />
            )}
          </div>
        )}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2,minmax(0,1fr))",
            gap: 20,
          }}
        >
          <div style={cardStyle}>
            <h3>Imagem original</h3>
            <p>{tamanho(arquivo.size)}</p>
            <img
              src={original}
              alt="Imagem original"
              style={{
                width: "100%",
                height: "45vh",
                objectFit: "contain",
                borderRadius: 10,
                marginTop: 15,
              }}
            />
          </div>
          <div style={cardStyle}>
            <h3>Imagem sem fundo</h3>
            <p>{blob ? tamanho(blob.size) : "Aguardando"}</p>
            <div
              ref={painelRef}
              style={{
                height: "45vh",
                marginTop: 15,
                borderRadius: 10,
                overflow: "auto",
                backgroundColor: "#fff",
                backgroundImage:
                  "conic-gradient(#D1D5DB 25%, #FFFFFF 0 50%, #D1D5DB 0 75%, #FFFFFF 0)",
                backgroundSize: "24px 24px",
              }}
            >
              <div
                style={{
                  minWidth: "100%",
                  minHeight: "100%",
                  width: pronto
                    ? Math.max((larguraBase * zoom) / 100, 1)
                    : undefined,
                  height: pronto
                    ? (((larguraBase * zoom) / 100) * dim.h) / dim.w
                    : undefined,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <canvas
                  ref={canvasRef}
                  onPointerDown={iniciar}
                  onPointerMove={mover}
                  onPointerUp={terminar}
                  onPointerCancel={terminar}
                  onLostPointerCapture={terminar}
                  style={{
                    display: pronto ? "block" : "none",
                    width: (larguraBase * zoom) / 100,
                    height: (((larguraBase * zoom) / 100) * dim.h) / dim.w,
                    maxHeight: "none",
                    maxWidth: "none",
                    flexShrink: 0,
                    touchAction: "none",
                    cursor:
                      modo === "mover"
                        ? editando
                          ? "grabbing"
                          : "grab"
                        : "crosshair",
                  }}
                />
                {!pronto && (
                  <span
                    style={{
                      background: "rgba(255,255,255,.9)",
                      padding: 12,
                      borderRadius: 10,
                    }}
                  >
                    {processando ? "Processando..." : "A imagem aparecerá aqui"}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
        {pronto && (
          <div style={{ ...cardStyle, marginTop: 20 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <button
                className="botao-voltar"
                disabled={ocupado}
                aria-pressed={modo === "mover"}
                style={
                  modo === "mover"
                    ? { background: "#2563EB", color: "white" }
                    : undefined
                }
                onClick={() => setModo("mover")}
              >
                <Hand size={18} />
                Mover
              </button>
              <button
                className="botao-voltar"
                disabled={ocupado}
                aria-pressed={modo === "apagar"}
                style={
                  modo === "apagar"
                    ? { background: "#2563EB", color: "white" }
                    : undefined
                }
                onClick={() => setModo("apagar")}
              >
                <Eraser size={18} />
                Borracha
              </button>
              <button
                className="botao-voltar"
                disabled={ocupado}
                aria-pressed={modo === "restaurar"}
                style={
                  modo === "restaurar"
                    ? { background: "#2563EB", color: "white" }
                    : undefined
                }
                onClick={() => setModo("restaurar")}
              >
                <Brush size={18} />
                Restaurar
              </button>
              <button
                className="botao-voltar"
                disabled={ocupado || !historico.antes}
                onClick={() => navegarHistorico(false)}
              >
                <Undo2 size={18} />
                Desfazer
              </button>
              <button
                className="botao-voltar"
                disabled={ocupado || !historico.depois}
                onClick={() => navegarHistorico(true)}
              >
                <Redo2 size={18} />
                Refazer
              </button>
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 15,
                marginTop: 16,
              }}
            >
              <label style={{ display: "flex", alignItems: "center", gap: 10 }}>
                Pincel: {pincel} px{" "}
                <input
                  type="range"
                  min={2}
                  max={200}
                  value={pincel}
                  disabled={ocupado || modo === "mover"}
                  onChange={(e) => setPincel(Number(e.target.value))}
                />
              </label>
              <button
                className="botao-voltar"
                disabled={ocupado || zoom <= 100}
                onClick={() => setZoom((z) => Math.max(100, z - 25))}
              >
                <ZoomOut size={18} /> Diminuir
              </button>
              <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                Zoom: {zoom}%{" "}
                <input
                  type="range"
                  min={100}
                  max={400}
                  step={25}
                  value={zoom}
                  disabled={ocupado}
                  onChange={(e) => setZoom(Number(e.target.value))}
                />
              </label>
              <button
                className="botao-voltar"
                disabled={ocupado || zoom >= 400}
                onClick={() => setZoom((z) => Math.min(400, z + 25))}
              >
                <ZoomIn size={18} /> Ampliar
              </button>
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
                marginTop: 16,
              }}
            >
              <label style={{ display: "flex", alignItems: "center", gap: 10 }}>
                Recuperar opacidade: {opacidade}%{" "}
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={opacidade}
                  disabled={ocupado}
                  onChange={(e) => setOpacidade(Number(e.target.value))}
                />
              </label>
              <button
                className="botao-voltar"
                disabled={ocupado || opacidade === 0}
                onClick={recuperarOpacidade}
              >
                Aplicar opacidade
              </button>
            </div>
            <p style={{ fontSize: 12, marginTop: 8 }}>
              Recupera áreas parcialmente transparentes. Pode reforçar resíduos
              nas bordas; use Desfazer ou a Borracha se necessário.
            </p>
            <p style={{ marginTop: 12, fontSize: 13 }}>
              {modo === "mover"
                ? "Role a roda do mouse para ampliar ou diminuir. Clique e arraste para mover a imagem."
                : "Role a roda do mouse para ajustar o zoom. Arraste o pincel para retocar ou selecione Mover."}
            </p>
          </div>
        )}

        {erro && (
          <p style={{ color: "#DC2626", marginTop: 20, textAlign: "center" }}>
            {erro}
          </p>
        )}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            gap: 15,
            marginTop: 25,
          }}
        >
          <button
            className="botao-confirmar"
            disabled={ocupado}
            onClick={remover}
          >
            <Eraser size={18} /> Remover fundo
          </button>
          <button
            className="botao-confirmar"
            disabled={!pronto || ocupado}
            onClick={salvar}
          >
            <Download size={18} /> Salvar PNG
          </button>
        </div>
      </main>
    </div>
  );
}
