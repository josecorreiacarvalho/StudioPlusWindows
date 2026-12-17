const { app, BrowserWindow, ipcMain, dialog, session, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const os = require("node:os");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { randomBytes } = require("node:crypto");

const executar = promisify(execFile);

// ======================================================
// Editor de PDF
// ======================================================

async function executarEditorPDF(argumentos) {
  const executavel = app.isPackaged
    ? path.join(process.resourcesPath, "pdf-engine", "pdf-engine.exe")
    : "python";

  const parametros = app.isPackaged
    ? argumentos
    : [path.join(__dirname, "pdf-engine", "editar_pdf.py"), ...argumentos];

  const { stdout } = await executar(executavel, parametros, {
    windowsHide: true,
    timeout: 120000,
    maxBuffer: 50 * 1024 * 1024,
    encoding: "utf8",
    env: {
      ...process.env,
      PYTHONIOENCODING: "utf-8",
    },
  });

  return stdout.trim();
}

ipcMain.handle("pdf:baixar-fonte", async (evento, nome) => {
  try {
    if (evento.sender !== janelaPrincipal?.webContents ||
        typeof nome !== "string" || !nome.trim() || nome.length > 256) {
      throw new Error("Nome de fonte inválido.");
    }
    await executarEditorPDF(["baixar-fonte", nome]);
    return { sucesso: true };
  } catch (erro) {
    const detalhe = String(erro.stderr || "").trim();
    return { sucesso: false, erro: detalhe || "Não foi possível baixar a fonte. Verifique a conexão." };
  }
});

ipcMain.handle("pdf:buscar-fonte", async (evento, nome) => {
  try {
    if (evento.sender !== janelaPrincipal?.webContents || typeof nome !== "string" || !nome.trim() || nome.length > 256) {
      throw new Error("Nome de fonte inválido.");
    }
    const familia = nome.trim().replace(/^[A-Z]{6}\+/, "")
      .replace(/[-_, ]?(?:ExtraBold|ExtraLight|SemiBold|DemiBold|UltraBold|UltraLight|Bold|Black|Medium|Regular|Light|Thin|Heavy)(?:Italic|Oblique)?$/i, "")
      .replace(/[-_, ]?(?:Italic|Oblique)$/i, "")
      .replace(/([a-z])([A-Z])/g, "$1 $2").trim() || nome.trim();
    await shell.openExternal("https://fonts.google.com/?query=" + encodeURIComponent(familia));
    return { sucesso: true };
  } catch (erro) {
    return { sucesso: false, erro: "Não foi possível abrir o Google Fonts." };
  }
});

ipcMain.handle("pdf:importar-fonte", async (evento, nome) => {
  try {
    if (evento.sender !== janelaPrincipal?.webContents || typeof nome !== "string" || !nome.trim() || nome.length > 256) {
      throw new Error("Dados inválidos.");
    }
    const janela = BrowserWindow.fromWebContents(evento.sender);
    const escolha = await dialog.showOpenDialog(janela, {
      title: "Importar fonte original",
      properties: ["openFile"],
      filters: [{ name: "Fonte TrueType", extensions: ["ttf"] }],
    });
    if (escolha.canceled || !escolha.filePaths.length) return { sucesso: false, cancelado: true };
    await executarEditorPDF(["importar-fonte", escolha.filePaths[0], nome]);
    return { sucesso: true };
  } catch (erro) {
    return { sucesso: false, erro: String(erro.stderr || erro.message || "Falha ao importar fonte.").trim() };
  }
});

ipcMain.handle(
  "pdf:substituir-imagem",
  async (evento, dados, pagina, indice, imagem) => {
    let pastaTemporaria;

    try {
      if (
        evento.sender !== janelaPrincipal?.webContents ||
        !(dados instanceof Uint8Array) ||
        !dados.length ||
        !(imagem instanceof Uint8Array) ||
        !imagem.length ||
        !Number.isInteger(pagina) ||
        pagina < 1 ||
        !Number.isInteger(indice) ||
        indice < 0
      ) {
        throw new Error("Dados inválidos.");
      }

      pastaTemporaria = await fs.mkdtemp(
        path.join(os.tmpdir(), "studioplus-imagem-"),
      );

      const entrada = path.join(pastaTemporaria, "original.pdf");

      const saida = path.join(pastaTemporaria, "editado.pdf");

      const caminhoImagem = path.join(pastaTemporaria, "imagem");

      await fs.writeFile(entrada, dados);
      await fs.writeFile(caminhoImagem, imagem);

      await executarEditorPDF([
        "substituir-imagem",
        entrada,
        saida,
        String(pagina),
        String(indice),
        caminhoImagem,
      ]);

      const resultado = await fs.readFile(saida);

      return {
        sucesso: true,
        dados: new Uint8Array(resultado),
      };
    } catch (erro) {
      console.error("Erro ao substituir imagem:", erro);

      return {
        sucesso: false,
        erro: "Não foi possível substituir a imagem.",
      };
    } finally {
      if (pastaTemporaria) {
        await fs
          .rm(pastaTemporaria, {
            recursive: true,
            force: true,
          })
          .catch(() => {});
      }
    }
  },
);

ipcMain.handle("pdf:transformar-imagem", async (evento, dados, pagina, indice, operacao) => {
  let pastaTemporaria;
  try {
    const num = (v, limite = 1000000) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= limite;
    const acao = operacao?.acao;
    const valida = acao === "excluir" ||
      (acao === "mover" && num(operacao.dx) && num(operacao.dy)) ||
      (acao === "redimensionar" && num(operacao.escala, 20) && operacao.escala >= 0.05 && num(operacao.x) && num(operacao.y)) ||
      (acao === "girar" && [90, 180, 270].includes(operacao.angulo));
    if (evento.sender !== janelaPrincipal?.webContents ||
        !(dados instanceof Uint8Array) || !dados.length ||
        !Number.isInteger(pagina) || pagina < 1 ||
        !Number.isInteger(indice) || indice < 0 || !valida) {
      throw new Error("Dados inválidos.");
    }
    const parametros = acao === "mover" ? { acao, dx: operacao.dx, dy: operacao.dy }
      : acao === "redimensionar" ? { acao, escala: operacao.escala, x: operacao.x, y: operacao.y }
      : acao === "girar" ? { acao, angulo: operacao.angulo }
      : { acao };
    pastaTemporaria = await fs.mkdtemp(path.join(os.tmpdir(), "studioplus-imagem-"));
    const entrada = path.join(pastaTemporaria, "original.pdf");
    const saida = path.join(pastaTemporaria, "editado.pdf");
    await fs.writeFile(entrada, dados);
    await executarEditorPDF(["transformar-imagem", entrada, saida, String(pagina),
      String(indice), JSON.stringify(parametros)]);
    return { sucesso: true, dados: new Uint8Array(await fs.readFile(saida)) };
  } catch (erro) {
    return { sucesso: false, erro: String(erro.stderr || erro.message || "Não foi possível editar a imagem.").trim() };
  } finally {
    if (pastaTemporaria) await fs.rm(pastaTemporaria, { recursive: true, force: true }).catch(() => {});
  }
});

ipcMain.handle(
  "pdf:editar-texto",
  async (evento, dados, pagina, indice, texto, alinhamento = "automatico") => {
    let pastaTemporaria;
    const bloco = indice && typeof indice === "object" && Array.isArray(indice.linhas)
      && Array.isArray(indice.originais) && indice.linhas.length > 0 && indice.linhas.length <= 100
      && indice.linhas.length === indice.originais.length
      && indice.originais.every(v => typeof v === "string")
      && indice.linhas.every(linha => Array.isArray(linha) && linha.length > 0
        && linha.every(i => Number.isInteger(i) && i >= 0))
      && indice.linhas.flat().length <= 5000;

    try {
      if (
        evento.sender !== janelaPrincipal?.webContents ||
        !(dados instanceof Uint8Array) ||
        !dados.length ||
        !Number.isInteger(pagina) ||
        pagina < 1 ||
        (!bloco && (!Number.isInteger(indice) || indice < 0)) ||
        !["automatico", "esquerda", "centro", "direita"].includes(alinhamento) ||
        typeof texto !== "string" ||
        !texto.trim() || texto.length > 100000
      ) {
        throw new Error("Dados inválidos.");
      }

      pastaTemporaria = await fs.mkdtemp(
        path.join(os.tmpdir(), "studioplus-edicao-"),
      );

      const entrada = path.join(pastaTemporaria, "original.pdf");

      const saida = path.join(pastaTemporaria, "editado.pdf");

      await fs.writeFile(entrada, dados);

      if (bloco) {
        const arquivoBloco = path.join(pastaTemporaria, "bloco.json");
        await fs.writeFile(arquivoBloco, JSON.stringify({ linhas: indice.linhas, originais: indice.originais, texto, refluir: indice.refluir === true, uniformizar: indice.uniformizar === true, alinhamento }), "utf8");
        await executarEditorPDF(["editar-bloco", entrada, saida, String(pagina), arquivoBloco]);
      } else {
        await executarEditorPDF(["editar", entrada, saida, String(pagina), String(indice), texto, alinhamento]);
      }

      const resultado = await fs.readFile(saida);

      return {
        sucesso: true,
        dados: new Uint8Array(resultado),
      };
    } catch (erro) {
      console.error("Erro ao editar PDF:", erro);

      return {
        sucesso: false,
        erro: String(erro.stderr || "Não foi possível alterar o texto do PDF.").trim(),
      };
    } finally {
      if (pastaTemporaria) {
        await fs
          .rm(pastaTemporaria, {
            recursive: true,
            force: true,
          })
          .catch(() => {});
      }
    }
  },
);

ipcMain.handle("pdf:mapear-textos", async (evento, dados) => {
  let pastaTemporaria;

  try {
    if (
      evento.sender !== janelaPrincipal?.webContents ||
      !(dados instanceof Uint8Array) ||
      !dados.length
    ) {
      throw new Error("Documento inválido.");
    }

    pastaTemporaria = await fs.mkdtemp(
      path.join(os.tmpdir(), "studioplus-editor-"),
    );

    const entrada = path.join(pastaTemporaria, "original.pdf");

    await fs.writeFile(entrada, dados);

    const resultado = await executarEditorPDF(["mapear", entrada]);

    return {
      sucesso: true,
      paginas: JSON.parse(resultado),
    };
  } catch (erro) {
    console.error("Erro ao mapear PDF:", erro);

    return {
      sucesso: false,
      erro: "Não foi possível identificar os textos do PDF.",
    };
  } finally {
    if (pastaTemporaria) {
      await fs
        .rm(pastaTemporaria, {
          recursive: true,
          force: true,
        })
        .catch(() => {});
    }
  }
});

let pastaAtual;
let janelaPrincipal = null;
let pdfPendente = null;

function receberPDF(argumentos, diretorio = process.cwd()) {
  const arquivo = argumentos.find(
    (arg) => !arg.startsWith("-") && /\.pdf$/i.test(arg),
  );

  if (!arquivo) return;

  pdfPendente = path.resolve(diretorio, arquivo);

  if (janelaPrincipal && !janelaPrincipal.isDestroyed()) {
    if (janelaPrincipal.isMinimized()) {
      janelaPrincipal.restore();
    }

    janelaPrincipal.show();
    janelaPrincipal.focus();

    if (!janelaPrincipal.webContents.isLoading()) {
      janelaPrincipal.webContents.send("pdf:arquivo-disponivel");
    }
  }
}

ipcMain.handle("pdf:abrir-pendente", async (evento) => {
  if (evento.sender !== janelaPrincipal?.webContents) return null;
  if (!pdfPendente) return null;

  const arquivo = pdfPendente;
  pdfPendente = null;

  try {
    const dados = await fs.readFile(arquivo);

    return {
      nome: path.basename(arquivo),
      dados: new Uint8Array(dados),
    };
  } catch {
    return {
      erro: "Não foi possível abrir o PDF.",
    };
  }
});

function pastaPadrao() {
  return path.join(app.getPath("downloads"), "StudioPlus");
}

function arquivoConfiguracoes() {
  return path.join(app.getPath("userData"), "configuracoes.json");
}

async function obterPastaDestino() {
  if (pastaAtual) return pastaAtual;

  try {
    const dados = await fs.readFile(arquivoConfiguracoes(), "utf8");

    const configuracoes = JSON.parse(dados);

    return typeof configuracoes.pastaDestino === "string" &&
      path.isAbsolute(configuracoes.pastaDestino)
      ? configuracoes.pastaDestino
      : pastaPadrao();
  } catch {
    return pastaPadrao();
  }
}

async function salvarPastaDestino(pastaDestino) {
  await fs.mkdir(pastaDestino, {
    recursive: true,
  });

  await fs.mkdir(app.getPath("userData"), {
    recursive: true,
  });

  await fs.writeFile(
    arquivoConfiguracoes(),
    JSON.stringify({ pastaDestino }, null, 2),
    "utf8",
  );

  pastaAtual = pastaDestino;
}

function criarJanela() {
  const janela = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 900,
    minHeight: 600,
    title: "StudioPlus",
    icon: path.join(__dirname, "../src/assets/pdf-icon.png"),
    backgroundColor: "#EAF4FA",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  janelaPrincipal = janela;

  janela.on("closed", () => {
    janelaPrincipal = null;
  });

  janela.once("ready-to-show", () => {
    janela.show();
  });

  if (app.isPackaged) {
    janela.loadFile(path.join(__dirname, "../dist/index.html"));
  } else {
    janela.loadURL("http://localhost:5173");
  }
}

ipcMain.handle("pdf:salvar-editado", async (evento, dados, nome) => {
  try {
    const janela = BrowserWindow.fromWebContents(evento.sender);

    if (
      !janela ||
      evento.sender !== janelaPrincipal?.webContents ||
      !(dados instanceof Uint8Array) ||
      !dados.length ||
      typeof nome !== "string"
    ) {
      throw new Error("Dados inválidos.");
    }

    const pastaDestino = await obterPastaDestino();

    const nomeBase = path.basename(nome).replace(/\.pdf$/i, "");

    const destino = await dialog.showSaveDialog(janela, {
      title: "Salvar PDF editado",
      defaultPath: path.join(pastaDestino, `${nomeBase}-editado.pdf`),
      filters: [
        {
          name: "Documento PDF",
          extensions: ["pdf"],
        },
      ],
    });

    if (destino.canceled || !destino.filePath) {
      return {
        sucesso: false,
        cancelado: true,
      };
    }

    await fs.writeFile(destino.filePath, dados);

    return {
      sucesso: true,
      caminho: destino.filePath,
    };
  } catch (erro) {
    console.error("Erro ao salvar PDF:", erro);

    return {
      sucesso: false,
      erro: "Não foi possível salvar o PDF.",
    };
  }
});

ipcMain.handle("ajustes:obter-pasta", async () => {
  return obterPastaDestino();
});

ipcMain.handle("ajustes:escolher-pasta", async (evento) => {
  try {
    const janela = BrowserWindow.fromWebContents(evento.sender);

    if (!janela) {
      throw new Error("Janela indisponível.");
    }

    const resultado = await dialog.showOpenDialog(janela, {
      title: "Escolher pasta de destino",
      defaultPath: await obterPastaDestino(),
      properties: ["openDirectory", "createDirectory"],
    });

    if (resultado.canceled || !resultado.filePaths.length) {
      return {
        sucesso: false,
        cancelado: true,
      };
    }

    const pasta = resultado.filePaths[0];

    await salvarPastaDestino(pasta);

    return {
      sucesso: true,
      pasta,
    };
  } catch {
    return {
      sucesso: false,
      erro: "Não foi possível alterar a pasta de destino.",
    };
  }
});

ipcMain.handle("ajustes:restaurar-pasta", async () => {
  try {
    const pasta = pastaPadrao();

    await salvarPastaDestino(pasta);

    return {
      sucesso: true,
      pasta,
    };
  } catch {
    return {
      sucesso: false,
      erro: "Não foi possível restaurar a pasta padrão.",
    };
  }
});

function configurarDownloads() {
  session.defaultSession.on("will-download", (evento, item) => {
    const nome = path.basename(item.getFilename());

    item.setSaveDialogOptions({
      title: "Salvar arquivo",
      defaultPath: path.join(pastaAtual || pastaPadrao(), nome),
    });
  });
}

ipcMain.handle("pdf:proteger", async (evento, dados, nome, senha) => {
  let pastaTemporaria;

  try {
    const janela = BrowserWindow.fromWebContents(evento.sender);

    if (
      !janela ||
      !(dados instanceof Uint8Array) ||
      typeof nome !== "string" ||
      typeof senha !== "string" ||
      !senha.trim() ||
      senha.includes("\0") ||
      Buffer.byteLength(senha, "utf8") > 127
    ) {
      throw new Error("Dados ou senha inválidos.");
    }

    const qpdf = app.isPackaged
      ? path.join(process.resourcesPath, "qpdf", "bin", "qpdf.exe")
      : "C:\\Program Files\\qpdf\\bin\\qpdf.exe";

    const nomeBase = path.basename(nome).replace(/\.pdf$/i, "");

    const pastaDestino = await obterPastaDestino();

    await fs.mkdir(pastaDestino, {
      recursive: true,
    });

    const destino = await dialog.showSaveDialog(janela, {
      title: "Salvar PDF protegido",
      defaultPath: path.join(pastaDestino, `${nomeBase}-protegido.pdf`),
      filters: [
        {
          name: "Documento PDF",
          extensions: ["pdf"],
        },
      ],
    });

    if (destino.canceled || !destino.filePath) {
      return {
        sucesso: false,
        cancelado: true,
      };
    }

    pastaTemporaria = await fs.mkdtemp(path.join(os.tmpdir(), "pdfstudio-"));

    const entrada = path.join(pastaTemporaria, "original.pdf");

    const saida = path.join(pastaTemporaria, "protegido.pdf");

    await fs.writeFile(entrada, dados);

    const senhaProprietario = randomBytes(32).toString("hex");

    await executar(
      qpdf,
      ["--encrypt", senha, senhaProprietario, "256", "--", entrada, saida],
      {
        windowsHide: true,
        timeout: 120000,
      },
    );

    await fs.copyFile(saida, destino.filePath);

    return {
      sucesso: true,
      caminho: destino.filePath,
    };
  } catch {
    return {
      sucesso: false,
      erro: "Não foi possível proteger o PDF.",
    };
  } finally {
    if (pastaTemporaria) {
      await fs
        .rm(pastaTemporaria, {
          recursive: true,
          force: true,
        })
        .catch(() => {});
    }
  }
});

// ======================================================
// OCR - Reconhecimento de texto
// ======================================================

function obterTesseract() {
  const pasta = app.isPackaged
    ? path.join(process.resourcesPath, "tesseract")
    : "C:\\Program Files\\Tesseract-OCR";

  return {
    executavel: path.join(pasta, "tesseract.exe"),
    tessdata: path.join(pasta, "tessdata"),
  };
}

ipcMain.handle("ocr:idiomas", async (evento) => {
  if (evento.sender !== janelaPrincipal?.webContents) {
    return {
      sucesso: false,
      erro: "Acesso inválido.",
    };
  }

  try {
    const { executavel, tessdata } = obterTesseract();

    const { stdout } = await executar(
      executavel,
      ["--tessdata-dir", tessdata, "--list-langs"],
      {
        windowsHide: true,
        timeout: 15000,
        encoding: "utf8",
      },
    );

    const idiomas = stdout
      .split(/\r?\n/)
      .map((linha) => linha.trim())
      .filter((linha) => ["por", "eng"].includes(linha));

    return {
      sucesso: true,
      idiomas,
    };
  } catch {
    return {
      sucesso: false,
      erro: "Não foi possível localizar o Tesseract OCR.",
    };
  }
});

ipcMain.handle("ocr:reconhecer", async (evento, dados, idioma) => {
  let pastaTemporaria;

  try {
    if (
      evento.sender !== janelaPrincipal?.webContents ||
      !(dados instanceof Uint8Array) ||
      !dados.length ||
      dados.length > 50 * 1024 * 1024 ||
      !["por", "eng", "por+eng"].includes(idioma)
    ) {
      throw new Error("Dados ou idioma inválidos.");
    }

    const { executavel, tessdata } = obterTesseract();

    pastaTemporaria = await fs.mkdtemp(
      path.join(os.tmpdir(), "pdfstudio-ocr-"),
    );

    const entrada = path.join(pastaTemporaria, "pagina.png");

    const saida = path.join(pastaTemporaria, "resultado");

    await fs.writeFile(entrada, dados);

    await executar(
      executavel,
      [
        entrada,
        saida,
        "--tessdata-dir",
        tessdata,
        "-l",
        idioma,
        "--dpi",
        "300",
        "--psm",
        "3",
        "txt",
        "pdf",
      ],
      {
        windowsHide: true,
        timeout: 180000,
        maxBuffer: 10 * 1024 * 1024,
        encoding: "utf8",
      },
    );

    const texto = await fs.readFile(`${saida}.txt`, "utf8");

    const pdf = await fs.readFile(`${saida}.pdf`);

    return {
      sucesso: true,
      texto,
      pdf: new Uint8Array(pdf),
    };
  } catch (erro) {
    console.error("Erro no OCR:", erro);

    return {
      sucesso: false,
      erro: "Não foi possível reconhecer o texto desta página.",
    };
  } finally {
    if (pastaTemporaria) {
      await fs
        .rm(pastaTemporaria, {
          recursive: true,
          force: true,
        })
        .catch(() => {});
    }
  }
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  receberPDF(process.argv);

  app.on("second-instance", (_evento, argumentos, diretorio) => {
    receberPDF(argumentos, diretorio);

    if (janelaPrincipal && !janelaPrincipal.isDestroyed()) {
      if (janelaPrincipal.isMinimized()) {
        janelaPrincipal.restore();
      }

      janelaPrincipal.show();
      janelaPrincipal.focus();
    }
  });

  app.whenReady().then(async () => {
    pastaAtual = await obterPastaDestino();

    configurarDownloads();
    criarJanela();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        criarJanela();
      }
    });
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
