const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("pdfstudio", {
  protegerPDF: (dados, nome, senha) =>
    ipcRenderer.invoke("pdf:proteger", dados, nome, senha),

  salvarPDFEditado: (dados, nome) =>
    ipcRenderer.invoke("pdf:salvar-editado", dados, nome),

  obterPastaDestino: () => ipcRenderer.invoke("ajustes:obter-pasta"),
  escolherPastaDestino: () => ipcRenderer.invoke("ajustes:escolher-pasta"),
  restaurarPastaPadrao: () => ipcRenderer.invoke("ajustes:restaurar-pasta"),
  abrirPDFPendente: () => ipcRenderer.invoke("pdf:abrir-pendente"),

  aoReceberPDF: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("pdf:arquivo-disponivel", listener);
    return () => {
      ipcRenderer.removeListener("pdf:arquivo-disponivel", listener);
    };
  },

  obterIdiomasOCR: () => ipcRenderer.invoke("ocr:idiomas"),
  reconhecerOCR: (dados, idioma) =>
    ipcRenderer.invoke("ocr:reconhecer", dados, idioma),

  mapearTextosPDF: (dados) => ipcRenderer.invoke("pdf:mapear-textos", dados),
  editarTextoPDF: (dados, pagina, indice, texto, alinhamento) =>
    ipcRenderer.invoke("pdf:editar-texto", dados, pagina, indice, texto, alinhamento),
  substituirImagemPDF: (dados, pagina, indice, imagem) =>
    ipcRenderer.invoke("pdf:substituir-imagem", dados, pagina, indice, imagem),
  transformarImagemPDF: (dados, pagina, indice, operacao) =>
    ipcRenderer.invoke("pdf:transformar-imagem", dados, pagina, indice, operacao),
  importarFontePDF: (nome) => ipcRenderer.invoke("pdf:importar-fonte", nome),
  buscarFontePDF: (nome) => ipcRenderer.invoke("pdf:buscar-fonte", nome),
  baixarFontePDF: (nome) => ipcRenderer.invoke("pdf:baixar-fonte", nome),
});
