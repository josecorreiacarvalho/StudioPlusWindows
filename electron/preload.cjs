const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('pdfstudio', {
  protegerPDF: (dados, nome, senha) =>
    ipcRenderer.invoke('pdf:proteger', dados, nome, senha),

  obterPastaDestino: () =>
    ipcRenderer.invoke('ajustes:obter-pasta'),

  escolherPastaDestino: () =>
    ipcRenderer.invoke('ajustes:escolher-pasta'),

  restaurarPastaPadrao: () =>
    ipcRenderer.invoke('ajustes:restaurar-pasta'),

  abrirPDFPendente: () =>
    ipcRenderer.invoke('pdf:abrir-pendente'),

  aoReceberPDF: (callback) => {
    const listener = () => callback()

    ipcRenderer.on('pdf:arquivo-disponivel', listener)

    return () => {
      ipcRenderer.removeListener(
        'pdf:arquivo-disponivel',
        listener
      )
    }
  },

  // OCR - Reconhecimento de texto

  obterIdiomasOCR: () =>
    ipcRenderer.invoke('ocr:idiomas'),

  reconhecerOCR: (dados, idioma) =>
    ipcRenderer.invoke('ocr:reconhecer', dados, idioma),
})