import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  FolderOpen,
  ScanText,
  FileText,
  Download,
} from 'lucide-react'

import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { PDFDocument } from 'pdf-lib'
import { Document, Packer, Paragraph } from 'docx'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

type Idioma = 'por' | 'eng' | 'por+eng'

type ResultadoOCR = {
  sucesso: boolean
  texto?: string
  pdf?: Uint8Array
  erro?: string
}

type ApiOCR = {
  obterIdiomasOCR: () => Promise<{
    sucesso: boolean
    idiomas?: string[]
    erro?: string
  }>
  reconhecerOCR: (
    dados: Uint8Array,
    idioma: Idioma
  ) => Promise<ResultadoOCR>
}

type Props = {
  onVoltar: () => void
}

function obterAPI() {
  return (
    window as unknown as {
      pdfstudio?: ApiOCR
    }
  ).pdfstudio
}

function baixarArquivo(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = nome

  document.body.appendChild(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export default function OCR({ onVoltar }: Props) {
  const arquivoRef = useRef<HTMLInputElement>(null)

  const [arquivo, setArquivo] = useState<File | null>(null)
  const [idioma, setIdioma] = useState<Idioma>('por')
  const [idiomas, setIdiomas] = useState<string[]>([])
  const [totalPaginas, setTotalPaginas] = useState(0)
  const [intervalo, setIntervalo] = useState('todas')
  const [primeira, setPrimeira] = useState(1)
  const [ultima, setUltima] = useState(1)

  const [processando, setProcessando] = useState(false)
  const [carregando, setCarregando] = useState(false)
  const [progresso, setProgresso] = useState(0)
  const [mensagem, setMensagem] = useState('')
  const [erro, setErro] = useState('')
  const [texto, setTexto] = useState('')
  const [pdfFinal, setPdfFinal] = useState<Blob | null>(null)

  useEffect(() => {
    async function verificar() {
      try {
        const api = obterAPI()

        if (!api) {
          throw new Error('OCR indisponível.')
        }

        const resultado = await api.obterIdiomasOCR()

        if (!resultado.sucesso) {
          throw new Error(resultado.erro)
        }

        const disponiveis = resultado.idiomas || []

        setIdiomas(disponiveis)

        if (disponiveis.includes('por')) {
          setIdioma('por')
        } else if (disponiveis.includes('eng')) {
          setIdioma('eng')
        } else {
          setErro('Nenhum idioma disponível.')
        }
      } catch {
        setErro('Não foi possível localizar o Tesseract OCR.')
      }
    }

    void verificar()
  }, [])

  async function selecionarPDF(novoArquivo: File) {
    setCarregando(true)
    setErro('')
    setMensagem('')
    setTexto('')
    setPdfFinal(null)
    setProgresso(0)
    setArquivo(null)
    setTotalPaginas(0)

    let tarefa: ReturnType<typeof pdfjs.getDocument> | undefined

    try {
      const dados = new Uint8Array(
        await novoArquivo.arrayBuffer()
      )

      tarefa = pdfjs.getDocument({ data: dados })

      const documento = await tarefa.promise

      setArquivo(novoArquivo)
      setTotalPaginas(documento.numPages)
      setPrimeira(1)
      setUltima(documento.numPages)
    } catch {
      setErro('Não foi possível abrir este PDF.')
    } finally {
      await tarefa?.destroy().catch(() => {})
      setCarregando(false)
    }
  }

  async function reconhecer() {
    if (!arquivo || processando || carregando) return

    const api = obterAPI()

    if (!api) {
      setErro('OCR indisponível.')
      return
    }

    const inicio = intervalo === 'todas' ? 1 : primeira

    const fim =
      intervalo === 'todas' ? totalPaginas : ultima

    if (
      !Number.isInteger(inicio) ||
      !Number.isInteger(fim) ||
      inicio < 1 ||
      fim > totalPaginas ||
      inicio > fim
    ) {
      setErro('Selecione um intervalo de páginas válido.')
      return
    }

    setProcessando(true)
    setProgresso(0)
    setErro('')
    setTexto('')
    setPdfFinal(null)

    let tarefa: ReturnType<typeof pdfjs.getDocument> | undefined

    try {
      const dados = new Uint8Array(
        await arquivo.arrayBuffer()
      )

      tarefa = pdfjs.getDocument({ data: dados })

      const documento = await tarefa.promise
      const resultadoPDF = await PDFDocument.create()

      const textos: string[] = []
      const quantidade = fim - inicio + 1

      for (let numero = inicio; numero <= fim; numero++) {
        setMensagem(
          `Reconhecendo página ${numero - inicio + 1} de ${quantidade}...`
        )

        const pagina = await documento.getPage(numero)

        const viewport = pagina.getViewport({
          scale: 300 / 72,
        })

        const canvas = document.createElement('canvas')

        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)

        try {
          await pagina.render({
            canvas,
            viewport,
          }).promise

          const imagem = await new Promise<Blob>(
            (resolve, reject) => {
              canvas.toBlob((blob) => {
                if (blob) {
                  resolve(blob)
                } else {
                  reject(new Error('Erro ao renderizar página.'))
                }
              }, 'image/png')
            }
          )

          const resultado = await api.reconhecerOCR(
            new Uint8Array(await imagem.arrayBuffer()),
            idioma
          )

          if (!resultado.sucesso || !resultado.pdf) {
            throw new Error(
              resultado.erro || `Erro na página ${numero}.`
            )
          }

          textos.push(resultado.texto || '')

          const paginaReconhecida = await PDFDocument.load(
            resultado.pdf
          )

          const paginas = await resultadoPDF.copyPages(
            paginaReconhecida,
            paginaReconhecida.getPageIndices()
          )

          paginas.forEach((folha) => {
            resultadoPDF.addPage(folha)
          })

          setProgresso(
            Math.round(
              ((numero - inicio + 1) / quantidade) * 100
            )
          )
        } finally {
          canvas.width = 0
          canvas.height = 0
          pagina.cleanup()
        }
      }

      const bytes = await resultadoPDF.save()

      setPdfFinal(
        new Blob([new Uint8Array(bytes)], {
          type: 'application/pdf',
        })
      )

      setTexto(textos.join('\n\n'))
      setMensagem('Reconhecimento concluído com sucesso!')
    } catch (e) {
      setErro(
        e instanceof Error
          ? e.message
          : 'Não foi possível concluir o reconhecimento.'
      )

      setMensagem('')
    } finally {
      await tarefa?.destroy().catch(() => {})
      setProcessando(false)
    }
  }

  function nomeBase() {
    return arquivo?.name.replace(/\.pdf$/i, '') || 'documento'
  }

  function exportarPDF() {
    if (!pdfFinal) return

    baixarArquivo(
      pdfFinal,
      `${nomeBase()}-OCR.pdf`
    )
  }

  function exportarTXT() {
    baixarArquivo(
      new Blob([texto], {
        type: 'text/plain;charset=utf-8',
      }),
      `${nomeBase()}-OCR.txt`
    )
  }

  async function exportarWord() {
    try {
      const documento = new Document({
        sections: [
          {
            children: texto.split(/\r?\n/).map(
              (linha) =>
                new Paragraph({
                  text: linha,
                })
            ),
          },
        ],
      })

      const blob = await Packer.toBlob(documento)

      baixarArquivo(
        blob,
        `${nomeBase()}-OCR.docx`
      )
    } catch {
      setErro('Não foi possível exportar para Word.')
    }
  }

  const ocupado = processando || carregando

  return (
    <div className="ocr-tela">
      <header className="ocr-cabecalho">
        <button
          className="ocr-voltar"
          onClick={onVoltar}
          disabled={ocupado}
          title="Voltar"
        >
          <ArrowLeft size={24} />
        </button>

        <div>
          <h1>OCR de PDF</h1>

          <p>
            Reconheça textos em documentos digitalizados.
          </p>
        </div>
      </header>

      <div className="ocr-conteudo">
        <div className="ocr-card">
          <div className="ocr-card-titulo">
            <FolderOpen size={26} />
            <h2>Selecionar documento</h2>
          </div>

          <input
            ref={arquivoRef}
            type="file"
            accept=".pdf,application/pdf"
            hidden
            onChange={(evento) => {
              const selecionado = evento.target.files?.[0]

              if (selecionado) {
                void selecionarPDF(selecionado)
              }

              evento.target.value = ''
            }}
          />

          <button
            className="ocr-botao"
            disabled={ocupado}
            onClick={() => arquivoRef.current?.click()}
          >
            <FolderOpen size={20} />
            Selecionar PDF
          </button>

          {carregando && <p>Abrindo documento...</p>}

          {arquivo && (
            <div className="ocr-arquivo">
              <FileText size={25} />

              <div>
                <strong>{arquivo.name}</strong>

                <p>{totalPaginas} página(s)</p>
              </div>
            </div>
          )}
        </div>

        <div className="ocr-card">
          <div className="ocr-card-titulo">
            <ScanText size={26} />
            <h2>Configurações do OCR</h2>
          </div>

          <label>Idioma do documento</label>

          <select
            value={idioma}
            disabled={ocupado}
            onChange={(evento) =>
              setIdioma(evento.target.value as Idioma)
            }
          >
            <option
              value="por"
              disabled={!idiomas.includes('por')}
            >
              Português
            </option>

            <option
              value="eng"
              disabled={!idiomas.includes('eng')}
            >
              Inglês
            </option>

            <option
              value="por+eng"
              disabled={
                !idiomas.includes('por') ||
                !idiomas.includes('eng')
              }
            >
              Português e inglês
            </option>
          </select>

          <label>Páginas para reconhecer</label>

          <select
            value={intervalo}
            disabled={ocupado}
            onChange={(evento) =>
              setIntervalo(evento.target.value)
            }
          >
            <option value="todas">Todas as páginas</option>
            <option value="intervalo">
              Selecionar intervalo
            </option>
          </select>

          {intervalo === 'intervalo' && (
            <div className="ocr-intervalo">
              <div>
                <label>Página inicial</label>

                <input
                  type="number"
                  min={1}
                  max={totalPaginas || 1}
                  value={primeira}
                  disabled={ocupado}
                  onChange={(evento) =>
                    setPrimeira(Number(evento.target.value))
                  }
                />
              </div>

              <div>
                <label>Página final</label>

                <input
                  type="number"
                  min={1}
                  max={totalPaginas || 1}
                  value={ultima}
                  disabled={ocupado}
                  onChange={(evento) =>
                    setUltima(Number(evento.target.value))
                  }
                />
              </div>
            </div>
          )}

          <button
            className="ocr-botao ocr-iniciar"
            disabled={
              !arquivo ||
              ocupado ||
              idiomas.length === 0
            }
            onClick={() => void reconhecer()}
          >
            <ScanText size={22} />

            {processando
              ? 'Reconhecendo texto...'
              : 'Iniciar reconhecimento'}
          </button>

          {(processando || progresso > 0) && (
            <div className="ocr-progresso">
              <div className="ocr-progresso-info">
                <span>{mensagem}</span>
                <strong>{progresso}%</strong>
              </div>

              <progress
                value={progresso}
                max={100}
              />
            </div>
          )}

          {erro && (
            <div className="ocr-erro">{erro}</div>
          )}
        </div>

        {pdfFinal && (
          <div className="ocr-card">
            <div className="ocr-card-titulo">
              <FileText size={26} />
              <h2>Texto reconhecido</h2>
            </div>

            <textarea
              className="ocr-texto"
              value={texto}
              readOnly
              placeholder="Nenhum texto identificado."
            />

            <div className="ocr-exportar">
              <button
                className="ocr-botao"
                onClick={exportarPDF}
              >
                <Download size={20} />
                PDF pesquisável
              </button>

              <button
                className="ocr-botao"
                onClick={exportarTXT}
              >
                <Download size={20} />
                TXT
              </button>

              <button
                className="ocr-botao"
                onClick={() => void exportarWord()}
              >
                <Download size={20} />
                Word
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}