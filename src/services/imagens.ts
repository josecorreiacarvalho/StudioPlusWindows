export type FormatoImagem = "jpg" | "png" | "webp" | "ico";

export async function carregarImagem(arquivo: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(arquivo);

  try {
    const imagem = new Image();
    imagem.src = url;
    await imagem.decode();
    return imagem;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function gerarBlob(
  canvas: HTMLCanvasElement,
  tipo: string,
  qualidade = 0.95,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob && blob.type === tipo) {
          resolve(blob);
        } else {
          reject(new Error("Não foi possível gerar a imagem."));
        }
      },
      tipo,
      qualidade,
    );
  });
}

export async function converterImagem(
  arquivo: File,
  formato: FormatoImagem,
): Promise<Blob> {
  const imagem = await carregarImagem(arquivo);
  const canvas = document.createElement("canvas");

  canvas.width = imagem.naturalWidth;
  canvas.height = imagem.naturalHeight;

  if (formato === "ico") {
    canvas.width = 256;
    canvas.height = 256;
  }

  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Não foi possível processar a imagem.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  if (formato === "jpg") {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  if (formato === "ico") {
    const escala = Math.min(
      256 / imagem.naturalWidth,
      256 / imagem.naturalHeight,
    );

    const largura = imagem.naturalWidth * escala;
    const altura = imagem.naturalHeight * escala;

    ctx.drawImage(
      imagem,
      (256 - largura) / 2,
      (256 - altura) / 2,
      largura,
      altura,
    );

    const png = await gerarBlob(canvas, "image/png");
    const cabecalho = new ArrayBuffer(22);
    const view = new DataView(cabecalho);

    view.setUint16(0, 0, true);
    view.setUint16(2, 1, true);
    view.setUint16(4, 1, true);
    view.setUint16(10, 1, true);
    view.setUint16(12, 32, true);
    view.setUint32(14, png.size, true);
    view.setUint32(18, 22, true);

    return new Blob([cabecalho, png], {
      type: "image/x-icon",
    });
  }

  ctx.drawImage(imagem, 0, 0);

  const tipo = formato === "jpg" ? "image/jpeg" : `image/${formato}`;

  return gerarBlob(canvas, tipo);
}

export function salvarImagem(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = nome;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function recortarImagem(
  arquivo: File,
  x: number,
  y: number,
  largura: number,
  altura: number,
): Promise<Blob> {
  const imagem = await carregarImagem(arquivo);

  x = Math.round(x);
  y = Math.round(y);
  largura = Math.round(largura);
  altura = Math.round(altura);

  if (
    x < 0 ||
    y < 0 ||
    largura <= 0 ||
    altura <= 0 ||
    x + largura > imagem.naturalWidth ||
    y + altura > imagem.naturalHeight
  ) {
    throw new Error("Área de recorte inválida.");
  }

  const canvas = document.createElement("canvas");

  canvas.width = largura;
  canvas.height = altura;

  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Não foi possível recortar a imagem.");
  }

  ctx.drawImage(imagem, x, y, largura, altura, 0, 0, largura, altura);

  return gerarBlob(canvas, "image/png");
}

export async function redimensionarImagem(
  arquivo: File,
  largura: number,
  altura: number,
): Promise<Blob> {
  largura = Math.round(largura);
  altura = Math.round(altura);

  if (
    !Number.isFinite(largura) ||
    !Number.isFinite(altura) ||
    largura <= 0 ||
    altura <= 0 ||
    largura > 16384 ||
    altura > 16384 ||
    largura * altura > 64000000
  ) {
    throw new Error("Dimensões inválidas ou muito grandes.");
  }

  const imagem = await carregarImagem(arquivo);
  const canvas = document.createElement("canvas");

  canvas.width = largura;
  canvas.height = altura;

  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Não foi possível redimensionar a imagem.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  ctx.drawImage(imagem, 0, 0, largura, altura);

  return gerarBlob(canvas, "image/png");
}

export async function comprimirImagem(
  arquivo: File,
  qualidade: number,
  formato: "jpg" | "webp" = "jpg",
): Promise<Blob> {
  const imagem = await carregarImagem(arquivo);

  const canvas = document.createElement("canvas");
  canvas.width = imagem.naturalWidth;
  canvas.height = imagem.naturalHeight;

  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Não foi possível comprimir a imagem.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  if (formato === "jpg") {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  ctx.drawImage(imagem, 0, 0);

  const tipo = formato === "jpg" ? "image/jpeg" : "image/webp";

  return gerarBlob(canvas, tipo, Math.max(0.01, Math.min(1, qualidade / 100)));
}

export async function removerFundoImagem(
  arquivo: File,
  progresso?: (percentual: number) => void,
): Promise<Blob> {
  const { removeBackground } = await import("@imgly/background-removal");

  return removeBackground(arquivo, {
    publicPath: new URL("./background-removal/", document.baseURI).href,

    device: "cpu",
    model: "isnet_fp16",

    progress: (_chave, atual, total) => {
      if (total > 0) {
        progresso?.(Math.round((atual / total) * 100));
      }
    },

    output: {
      format: "image/png",
      quality: 1,
    },
  });
}

export async function girarImagem(
  arquivo: File,
  angulo: number,
): Promise<Blob> {
  const imagem = await carregarImagem(arquivo);

  const radianos = (angulo * Math.PI) / 180;

  const seno = Math.abs(Math.sin(radianos));
  const cosseno = Math.abs(Math.cos(radianos));

  const largura = imagem.naturalWidth;
  const altura = imagem.naturalHeight;

  const canvas = document.createElement("canvas");

  canvas.width = Math.ceil(largura * cosseno + altura * seno - 0.000001);

  canvas.height = Math.ceil(largura * seno + altura * cosseno - 0.000001);

  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Não foi possível girar a imagem.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(radianos);

  ctx.drawImage(imagem, -largura / 2, -altura / 2);

  return gerarBlob(canvas, "image/png");
}

export async function espelharImagem(
  arquivo: File,
  horizontal: boolean,
  vertical: boolean,
): Promise<Blob> {
  const imagem = await carregarImagem(arquivo);

  const canvas = document.createElement("canvas");

  canvas.width = imagem.naturalWidth;
  canvas.height = imagem.naturalHeight;

  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Não foi possível espelhar a imagem.");
  }

  ctx.translate(horizontal ? canvas.width : 0, vertical ? canvas.height : 0);

  ctx.scale(horizontal ? -1 : 1, vertical ? -1 : 1);

  ctx.drawImage(imagem, 0, 0);

  return gerarBlob(canvas, "image/png");
}

export type ConfigMarcaDagua = {
  tipo: "texto" | "imagem";
  texto: string;
  imagem?: File;
  cor: string;
  tamanho: number;
  opacidade: number;
  rotacao: number;
  x: number;
  y: number;
};

export async function aplicarMarcaDagua(
  arquivo: File,
  config: ConfigMarcaDagua,
): Promise<Blob> {
  const imagem = await carregarImagem(arquivo);

  const canvas = document.createElement("canvas");

  canvas.width = imagem.naturalWidth;
  canvas.height = imagem.naturalHeight;

  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Não foi possível aplicar a marca-d'água.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  ctx.drawImage(imagem, 0, 0);

  ctx.save();

  ctx.globalAlpha = Math.max(0, Math.min(1, config.opacidade / 100));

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
  } else if (config.imagem) {
    const marca = await carregarImagem(config.imagem);

    const largura = config.tamanho;
    const altura = (largura * marca.naturalHeight) / marca.naturalWidth;

    ctx.drawImage(marca, -largura / 2, -altura / 2, largura, altura);
  }

  ctx.restore();

  return gerarBlob(canvas, "image/png");
}

export type ConfigAjusteImagem = {
  brilho: number;
  contraste: number;
  saturacao: number;
  temperatura: number;
  nitidez: number;
};

export async function ajustarImagem(
  arquivo: File,
  config: ConfigAjusteImagem,
): Promise<Blob> {
  const imagem = await carregarImagem(arquivo);

  const canvas = document.createElement("canvas");
  canvas.width = imagem.naturalWidth;
  canvas.height = imagem.naturalHeight;

  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Não foi possível ajustar a imagem.");
  }

  ctx.filter = `
    brightness(${config.brilho}%)
    contrast(${config.contraste}%)
    saturate(${config.saturacao}%)
  `;

  ctx.drawImage(imagem, 0, 0);
  ctx.filter = "none";

  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);

  const dados = pixels.data;
  const temperatura = config.temperatura * 0.6;

  for (let i = 0; i < dados.length; i += 4) {
    dados[i] += temperatura;
    dados[i + 2] -= temperatura;
  }

  if (config.nitidez > 0) {
    const original = new Uint8ClampedArray(dados);
    const largura = canvas.width;
    const altura = canvas.height;
    const intensidade = config.nitidez / 100;

    for (let y = 1; y < altura - 1; y++) {
      for (let x = 1; x < largura - 1; x++) {
        const i = (y * largura + x) * 4;

        for (let c = 0; c < 3; c++) {
          const centro = original[i + c];

          const vizinhos =
            original[i - 4 + c] +
            original[i + 4 + c] +
            original[i - largura * 4 + c] +
            original[i + largura * 4 + c];

          dados[i + c] = centro + intensidade * (4 * centro - vizinhos);
        }
      }
    }
  }

  ctx.putImageData(pixels, 0, 0);

  return gerarBlob(canvas, "image/png");
}
