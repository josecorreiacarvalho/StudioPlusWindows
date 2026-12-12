const { app, BrowserWindow, ipcMain, dialog, session } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const os = require("node:os");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { randomBytes } = require("node:crypto");

const executar = promisify(execFile);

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
  return path.join(app.getPath("downloads"), "PDFStudio");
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
    title: "PDFStudio",
    icon: path.join(__dirname, "../src/assets/pdf-icon.png"),
    backgroundColor: "#102A36",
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

    const entrada = path.join(
      pastaTemporaria,
      "pagina.png",
    );

    const saida = path.join(
      pastaTemporaria,
      "resultado",
    );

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

    const texto = await fs.readFile(
      `${saida}.txt`,
      "utf8",
    );

    const pdf = await fs.readFile(
      `${saida}.pdf`,
    );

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
