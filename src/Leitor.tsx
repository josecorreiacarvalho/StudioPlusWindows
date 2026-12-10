import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize,
  FolderOpen,
} from 'lucide-react'

import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export type ArquivoPDF = {
  nome: string
  dados: Uint8Array
}

type Props = {
  onVoltar: () => void
  arquivoInicial?: ArquivoPDF | null
}

type PaginaProps = {
  documento: pdfjs.PDFDocumentProxy
  numero: number
  largura: number
  zoom: number
  ajustar: boolean
}

function PaginaPDF({
  documento,
  numero,
  largura,
  zoom,
  ajustar,
}: PaginaProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const paginaRef = useRef<HTMLDivElement>(null)

  const [visivel, setVisivel] = useState(false)
  const [erro, setErro] = useState(false)
  const [dimensoes, setDimensoes] = useState({
    width: 595,
    height: 842,
  })

  useEffect(() => {
    let cancelado = false

    documento.getPage(numero).then((folha) => {
      if (cancelado) return

      const viewport = folha.getViewport({ scale: 1 })

      setDimensoes({
        width: viewport.width,
        height: viewport.height,
      })
    }).catch(() => {
      if (!cancelado) setErro(true)
    })

    return () => {
      cancelado = true
    }
  }, [documento, numero])

  useEffect(() => {
    const elemento = paginaRef.current

    if (!elemento) return

    const observer = new IntersectionObserver(
      ([entrada]) => {
        setVisivel(entrada.isIntersecting)
      },
      {
        rootMargin: '1000px 0px',
      },
    )

    observer.observe(elemento)

    return () => observer.disconnect()
  }, [])

  const escala = ajustar
    ? Math.max(0.1, (largura - 64) / dimensoes.width)
    : zoom

  const larguraPagina = dimensoes.width * escala
  const alturaPagina = dimensoes.height * escala

  useEffect(() => {
    if (!visivel) return

    let cancelado = false
    let tarefa: pdfjs.RenderTask | undefined

    async function renderizar() {
      try {
        const folha = await documento.getPage(numero)
        const canvas = canvasRef.current

        if (cancelado || !canvas) return

        const viewport = folha.getViewport({
          scale: escala,
        })

        const proporcao = window.devicePixelRatio || 1

        canvas.width = Math.floor(
          viewport.width * proporcao
        )

        canvas.height = Math.floor(
          viewport.height * proporcao
        )

        canvas.style.width = `${viewport.width}px`
        canvas.style.height = `${viewport.height}px`

        tarefa = folha.render({
          canvas,
          viewport,
          transform:
            proporcao !== 1
              ? [proporcao, 0, 0, proporcao, 0, 0]
              : undefined,
        })

        await tarefa.promise
      } catch (e) {
        if (
          !cancelado &&
          !(e instanceof Error &&
            e.name === 'RenderingCancelledException')
        ) {
          setErro(true)
        }
      }
    }

    void renderizar()

    return () => {
      cancelado = true
      tarefa?.cancel()
    }
  }, [documento, numero, escala, visivel])

  return (
    <div
      ref={paginaRef}
      data-pagina={numero}
      style={{
        width: larguraPagina,
        height: alturaPagina,
        flexShrink: 0,
        background: '#FFFFFF',
        boxShadow: '0 4px 18px rgba(0,0,0,0.25)',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {visivel && !erro && (
        <canvas
          ref={canvasRef}
          style={{ display: 'block' }}
        />
      )}

      {erro && (
        <p style={{
          color: '#DC2626',
          padding: 20,
          textAlign: 'center',
        }}>
          Não foi possível visualizar esta página.
        </p>
      )}
    </div>
  )
}

export default function Leitor({
  onVoltar,
  arquivoInicial,
}: Props) {
  const [documento, setDocumento] =
    useState<pdfjs.PDFDocumentProxy | null>(null)

  const [nome, setNome] = useState('')
  const [pagina, setPagina] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [ajustar, setAjustar] = useState(true)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const [largura, setLargura] = useState(800)

  const arquivoRef = useRef<HTMLInputElement>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  const aberturaRef = useRef(0)

  const tarefaRef = useRef<
    ReturnType<typeof pdfjs.getDocument> | null
  >(null)

  const abrirDocumento = useCallback(
    async (dados: Uint8Array, nomeArquivo: string) => {
      const abertura = ++aberturaRef.current

      setCarregando(true)
      setErro('')
      setDocumento(null)
      setNome(nomeArquivo)

      const anterior = tarefaRef.current
      tarefaRef.current = null

      if (anterior) {
        void anterior.destroy().catch(() => {})
      }

      try {
        const tarefa = pdfjs.getDocument({
          data: new Uint8Array(dados),
        })

        tarefaRef.current = tarefa

        const pdf = await tarefa.promise

        if (abertura !== aberturaRef.current) {
          void tarefa.destroy().catch(() => {})
          return
        }

        setDocumento(pdf)
        setPagina(1)
        setZoom(1)
        setAjustar(true)

        areaRef.current?.scrollTo({
          top: 0,
          left: 0,
        })
      } catch {
        if (abertura === aberturaRef.current) {
          setErro(
            'Não foi possível abrir este documento PDF.'
          )
        }
      } finally {
        if (abertura === aberturaRef.current) {
          setCarregando(false)
        }
      }
    },
    [],
  )

  async function abrirPDF(arquivo: File) {
    try {
      const dados = new Uint8Array(
        await arquivo.arrayBuffer()
      )

      await abrirDocumento(dados, arquivo.name)
    } catch {
      setErro('Não foi possível ler este arquivo PDF.')
    }
  }

  useEffect(() => {
    if (arquivoInicial) {
      void abrirDocumento(
        arquivoInicial.dados,
        arquivoInicial.nome,
      )
    }
  }, [arquivoInicial, abrirDocumento])

  useEffect(() => {
    return () => {
      aberturaRef.current += 1

      const tarefa = tarefaRef.current
      tarefaRef.current = null

      if (tarefa) {
        void tarefa.destroy().catch(() => {})
      }
    }
  }, [])

  useEffect(() => {
    const area = areaRef.current

    if (!area) return

    const observer = new ResizeObserver(() => {
      setLargura(area.clientWidth)
    })

    observer.observe(area)

    return () => observer.disconnect()
  }, [])

  function atualizarPagina() {
    const area = areaRef.current

    if (!area) return

    const limite = area.getBoundingClientRect().top
      + area.clientHeight / 2

    const paginas = area.querySelectorAll<HTMLElement>(
      '[data-pagina]'
    )

    let atual = 1

    for (const elemento of paginas) {
      if (elemento.getBoundingClientRect().top <= limite) {
        atual = Number(elemento.dataset.pagina)
      } else {
        break
      }
    }

    if (
      area.scrollTop + area.clientHeight >=
      area.scrollHeight - 5 &&
      area.scrollHeight > area.clientHeight
    ) {
      atual = documento?.numPages || atual
    }

    setPagina(atual)
  }

  function irParaPagina(numero: number) {
    const area = areaRef.current

    if (!area || !documento) return

    const destino = Math.max(
      1,
      Math.min(documento.numPages, numero)
    )

    const elemento = area.querySelector<HTMLElement>(
      `[data-pagina="${destino}"]`
    )

    if (!elemento) return

    area.scrollTo({
      top:
        area.scrollTop +
        elemento.getBoundingClientRect().top -
        area.getBoundingClientRect().top - 20,
      behavior: 'smooth',
    })
  }

  function alterarZoom(valor: number) {
    const elemento = areaRef.current?.querySelector<HTMLElement>(
      `[data-pagina="${pagina}"]`
    )

    const larguraOriginal =
      elemento?.offsetWidth || largura - 64

    const zoomAtual = ajustar
      ? larguraOriginal / 595
      : zoom

    setAjustar(false)

    setZoom(
      Math.max(0.25, Math.min(4, zoomAtual + valor))
    )
  }

  return (
    <div className="leitor-pdf">
      <header className="leitor-cabecalho">
        <button onClick={onVoltar} title="Voltar">
          <ArrowLeft size={22} />
        </button>

        <div className="leitor-nome">
          <h2>Leitor de PDF</h2>
          <p>{nome || 'Nenhum documento aberto'}</p>
        </div>

        <button
          onClick={() => arquivoRef.current?.click()}
          title="Abrir PDF"
        >
          <FolderOpen size={22} />
          Abrir PDF
        </button>

        <input
          ref={arquivoRef}
          type="file"
          accept=".pdf,application/pdf"
          hidden
          onChange={(evento) => {
            const arquivo = evento.target.files?.[0]

            if (arquivo) {
              void abrirPDF(arquivo)
            }

            evento.target.value = ''
          }}
        />
      </header>

      {documento && (
        <div className="leitor-barra">
          <button
            title="Página anterior"
            disabled={pagina <= 1}
            onClick={() => irParaPagina(pagina - 1)}
          >
            <ChevronLeft size={22} />
          </button>

          <span>
            {pagina} / {documento.numPages}
          </span>

          <button
            title="Próxima página"
            disabled={pagina >= documento.numPages}
            onClick={() => irParaPagina(pagina + 1)}
          >
            <ChevronRight size={22} />
          </button>

          <div className="leitor-separador" />

          <button
            title="Diminuir zoom"
            onClick={() => alterarZoom(-0.25)}
          >
            <ZoomOut size={22} />
          </button>

          <span>
            {ajustar
              ? 'Ajustado'
              : `${Math.round(zoom * 100)}%`}
          </span>

          <button
            title="Aumentar zoom"
            onClick={() => alterarZoom(0.25)}
          >
            <ZoomIn size={22} />
          </button>

          <button
            title="Ajustar à largura"
            onClick={() => setAjustar(true)}
          >
            <Maximize size={20} />
          </button>
        </div>
      )}

      <div
        className="leitor-area"
        ref={areaRef}
        onScroll={atualizarPagina}
        style={{
          display: 'block',
          flex: 1,
          minHeight: 0,
          overflow: 'auto',
          padding: 0,
        }}
      >
        {carregando && (
          <div className="leitor-vazio">
            <p>Carregando documento...</p>
          </div>
        )}

        {erro && (
          <div className="leitor-erro">
            {erro}
          </div>
        )}

        {!documento && !carregando && (
          <div className="leitor-vazio">
            <FolderOpen size={65} strokeWidth={1.3} />

            <h2>Abra um documento PDF</h2>

            <p>Selecione um arquivo do seu computador.</p>

            <button
              onClick={() => arquivoRef.current?.click()}
            >
              Selecionar PDF
            </button>
          </div>
        )}

        {documento && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              width: 'max-content',
              minWidth: '100%',
              gap: 20,
              padding: '24px 32px',
              boxSizing: 'border-box',
            }}
          >
            {Array.from(
              { length: documento.numPages },
              (_, indice) => (
                <PaginaPDF
                  key={indice + 1}
                  documento={documento}
                  numero={indice + 1}
                  largura={largura}
                  zoom={zoom}
                  ajustar={ajustar}
                />
              ),
            )}
          </div>
        )}
      </div>
    </div>
  )
}