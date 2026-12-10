import { PDFDocument, degrees } from "pdf-lib";
import { jsPDF } from "jspdf";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { Document, Packer, Paragraph, TextRun } from "docx";
import * as mammoth from "mammoth";
import JSZip from "jszip";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export async function imagensParaPDF(arquivos: File[]): Promise<Uint8Array> {
  if (arquivos.length === 0) {
    throw new Error("Selecione pelo menos uma imagem.");
  }

  const pdf = await PDFDocument.create();

  for (const arquivo of arquivos) {
    const dados = await arquivo.arrayBuffer();

    const extensao = arquivo.name.split(".").pop()?.toLowerCase();

    const imagem =
      extensao === "png"
        ? await pdf.embedPng(dados)
        : await pdf.embedJpg(dados);

    const largura = 595.28;
    const altura = 841.89;
    const margem = 25;

    const pagina = pdf.addPage([largura, altura]);

    const escala = Math.min(
      (largura - margem * 2) / imagem.width,
      (altura - margem * 2) / imagem.height,
    );

    const larguraImagem = imagem.width * escala;
    const alturaImagem = imagem.height * escala;

    pagina.drawImage(imagem, {
      x: (largura - larguraImagem) / 2,
      y: (altura - alturaImagem) / 2,
      width: larguraImagem,
      height: alturaImagem,
    });
  }

  return await pdf.save();
}

export function baixarPDF(dados: Uint8Array, nome: string) {
  const buffer = new ArrayBuffer(dados.byteLength);
  new Uint8Array(buffer).set(dados);

  const blob = new Blob([buffer], {
    type: "application/pdf",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = nome.endsWith(".pdf") ? nome : `${nome}.pdf`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function textoParaPDF(texto: string): Uint8Array {
  if (!texto.trim()) {
    throw new Error("O texto está vazio.");
  }

  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const margem = 20;
  const largura = 170;
  const alturaLinha = 6;
  const limitePagina = 277;

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(12);
  pdf.setTextColor(0, 0, 0);

  const linhas: string[] = pdf.splitTextToSize(
    texto.replace(/\r\n/g, "\n"),
    largura,
  );

  let posicaoY = margem;

  for (const linha of linhas) {
    if (posicaoY > limitePagina) {
      pdf.addPage();
      posicaoY = margem;
    }

    pdf.text(linha, margem, posicaoY);
    posicaoY += alturaLinha;
  }

  return new Uint8Array(pdf.output("arraybuffer"));
}

export type ImagemConvertida = {
  nome: string;
  blob: Blob;
};

export async function pdfParaImagens(
  arquivo: File,
  formato: "jpg" | "png",
): Promise<ImagemConvertida[]> {
  const dados = await arquivo.arrayBuffer();

  const tarefa = pdfjs.getDocument({
    data: dados,
  });

  const imagens: ImagemConvertida[] = [];
  const nomeBase = arquivo.name.replace(/\.pdf$/i, "");

  const mimeType =
    formato === "jpg" ? "image/jpeg" : "image/png";

  try {
    const documento = await tarefa.promise;

    for (let numero = 1; numero <= documento.numPages; numero++) {
      const pagina = await documento.getPage(numero);

      const viewport = pagina.getViewport({
        scale: 2,
      });

      const canvas = document.createElement("canvas");

      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);

      try {
        await pagina.render({
          canvas,
          viewport,
          background: "#FFFFFF",
        }).promise;

        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (resultado) => {
              if (resultado) {
                resolve(resultado);
              } else {
                reject(new Error("Erro ao gerar a imagem."));
              }
            },
            mimeType,
            0.95,
          );
        });

        imagens.push({
          nome: `${nomeBase}-pagina-${String(numero).padStart(3, "0")}.${formato}`,
          blob,
        });
      } finally {
        pagina.cleanup();
        canvas.width = 0;
        canvas.height = 0;
      }
    }

    return imagens;
  } finally {
    await tarefa.destroy();
  }
}

export function baixarImagem(imagem: ImagemConvertida) {
  const url = URL.createObjectURL(imagem.blob);

  const link = document.createElement("a");

  link.href = url;
  link.download = imagem.nome;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function pdfParaWord(arquivo: File): Promise<Blob> {
  const tarefa = pdfjs.getDocument({
    data: await arquivo.arrayBuffer(),
  });

  try {
    const documento = await tarefa.promise;
    const paragrafos: Paragraph[] = [];

    for (let numero = 1; numero <= documento.numPages; numero++) {
      const pagina = await documento.getPage(numero);
      const conteudo = await pagina.getTextContent();

      let linha = "";
      let primeiraLinha = true;

      function adicionarLinha() {
        if (!linha.trim()) return;

        paragrafos.push(
          new Paragraph({
            pageBreakBefore: numero > 1 && primeiraLinha,
            children: [
              new TextRun({
                text: linha.trim(),
                font: "Arial",
                size: 24,
              }),
            ],
            spacing: {
              after: 120,
            },
          }),
        );

        primeiraLinha = false;
        linha = "";
      }

      for (const item of conteudo.items) {
        if ("str" in item) {
          linha += item.str + " ";

          if (item.hasEOL) {
            adicionarLinha();
          }
        }
      }

      adicionarLinha();
      pagina.cleanup();
    }

    if (paragrafos.length === 0) {
      throw new Error(
        "O PDF não contém texto extraível.",
      );
    }

    const word = new Document({
      sections: [
        {
          children: paragrafos,
        },
      ],
    });

    return await Packer.toBlob(word);
  } finally {
    await tarefa.destroy();
  }
}

export async function wordParaPDF(
  arquivo: File,
): Promise<Uint8Array> {
  const dados = await arquivo.arrayBuffer();

  const resultado = await mammoth.extractRawText({
    arrayBuffer: dados,
  });

  const texto = resultado.value;

  if (!texto.trim()) {
    throw new Error(
      "O documento Word não contém texto.",
    );
  }

  return textoParaPDF(texto);
}

export function baixarWord(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = nome.endsWith(".docx")
    ? nome
    : `${nome}.docx`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function excelParaPDF(
  arquivo: File,
): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(
    await arquivo.arrayBuffer(),
  );

  const parser = new DOMParser();
  const textosCompartilhados: string[] = [];

  const sharedStrings = await zip
    .file("xl/sharedStrings.xml")
    ?.async("string");

  if (sharedStrings) {
    const xml = parser.parseFromString(
      sharedStrings,
      "application/xml",
    );

    for (const item of Array.from(
      xml.getElementsByTagName("si"),
    )) {
      const texto = Array.from(
        item.getElementsByTagName("t"),
      )
        .map((elemento) => elemento.textContent || "")
        .join("");

      textosCompartilhados.push(texto);
    }
  }

  const planilhas = Object.keys(zip.files)
    .filter((nome) =>
      /^xl\/worksheets\/sheet\d+\.xml$/.test(nome),
    )
    .sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );

  if (planilhas.length === 0) {
    throw new Error("Nenhuma planilha encontrada.");
  }

  const partes: string[] = [];

  for (let indice = 0; indice < planilhas.length; indice++) {
    const conteudo = await zip
      .file(planilhas[indice])
      ?.async("string");

    if (!conteudo) continue;

    const xml = parser.parseFromString(
      conteudo,
      "application/xml",
    );

    partes.push(`PLANILHA ${indice + 1}`);
    partes.push("");

    const linhas = Array.from(
      xml.getElementsByTagName("row"),
    );

    for (const linha of linhas) {
      const valores: string[] = [];

      const celulas = Array.from(
        linha.getElementsByTagName("c"),
      );

      for (const celula of celulas) {
        const tipo = celula.getAttribute("t");

        let valor =
          celula.getElementsByTagName("v")[0]
            ?.textContent || "";

        if (tipo === "s") {
          valor =
            textosCompartilhados[Number(valor)] || "";
        } else if (tipo === "inlineStr") {
          valor = Array.from(
            celula.getElementsByTagName("t"),
          )
            .map((item) => item.textContent || "")
            .join("");
        } else if (tipo === "b") {
          valor = valor === "1" ? "VERDADEIRO" : "FALSO";
        }

        valores.push(valor);
      }

      partes.push(valores.join(" | "));
    }

    partes.push("");
    partes.push("----------------------------------------");
    partes.push("");
  }

  return textoParaPDF(partes.join("\n"));
}

export async function powerpointParaPDF(
  arquivo: File,
): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(
    await arquivo.arrayBuffer(),
  );

  const slides = Object.keys(zip.files)
    .filter((nome) =>
      /^ppt\/slides\/slide\d+\.xml$/.test(nome),
    )
    .sort((a, b) => {
      const numeroA = Number(a.match(/slide(\d+)/)?.[1]);
      const numeroB = Number(b.match(/slide(\d+)/)?.[1]);

      return numeroA - numeroB;
    });

  if (slides.length === 0) {
    throw new Error("Nenhum slide encontrado.");
  }

  const partes: string[] = [];
  const parser = new DOMParser();

  for (let indice = 0; indice < slides.length; indice++) {
    const xml = await zip.file(slides[indice])?.async("string");

    if (!xml) continue;

    const documento = parser.parseFromString(
      xml,
      "application/xml",
    );

    const elementos = documento.getElementsByTagNameNS(
      "http://schemas.openxmlformats.org/drawingml/2006/main",
      "t",
    );

    const textos = Array.from(elementos)
      .map((elemento) => elemento.textContent || "")
      .filter((texto) => texto.trim());

    partes.push(`SLIDE ${indice + 1}`);
    partes.push("");
    partes.push(...textos);
    partes.push("");
    partes.push("----------------------------------------");
    partes.push("");
  }

  return textoParaPDF(partes.join("\n"));
}


export async function unirPDFs(arquivos: File[]): Promise<Uint8Array> {
  if (arquivos.length < 2) {
    throw new Error("Selecione pelo menos dois PDFs.");
  }

  const resultado = await PDFDocument.create();

  for (const arquivo of arquivos) {
    const original = await PDFDocument.load(await arquivo.arrayBuffer());
    const paginas = await resultado.copyPages(original, original.getPageIndices());
    for (const pagina of paginas) resultado.addPage(pagina);
  }

  return resultado.save();
}

export async function dividirPDF(
  arquivo: File,
): Promise<{ nome: string; dados: Uint8Array }[]> {
  const original = await PDFDocument.load(await arquivo.arrayBuffer());
  const nomeBase = arquivo.name.replace(/\.pdf$/i, "");
  const arquivos: { nome: string; dados: Uint8Array }[] = [];

  for (const indice of original.getPageIndices()) {
    const resultado = await PDFDocument.create();
    const [pagina] = await resultado.copyPages(original, [indice]);
    resultado.addPage(pagina);
    arquivos.push({
      nome: `${nomeBase}-pagina-${String(indice + 1).padStart(3, "0")}.pdf`,
      dados: await resultado.save(),
    });
  }

  return arquivos;
}

export async function girarPDF(
  arquivo: File,
  angulo: 90 | 180 | 270 = 90,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(await arquivo.arrayBuffer());

  for (const pagina of pdf.getPages()) {
    const atual = pagina.getRotation().angle;
    pagina.setRotation(degrees(((atual + angulo) % 360 + 360) % 360));
  }

  return pdf.save();
}
