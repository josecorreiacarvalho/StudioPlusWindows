import json
import sys
import ctypes
import os
import re
import struct
import math
from pathlib import Path
from PIL import Image

import pypdfium2 as pdfium
import pypdfium2.raw as raw


def obter_texto(objeto, pagina_texto):
    tamanho = raw.FPDFTextObj_GetText(
        objeto, pagina_texto, None, 0
    )

    if tamanho <= 2:
        return ""

    buffer = (ctypes.c_ushort * ((tamanho + 1) // 2))()

    raw.FPDFTextObj_GetText(
        objeto, pagina_texto, buffer, tamanho
    )

    return bytes(buffer).decode("utf-16-le").rstrip("\x00")


def obter_limites(objeto):
    esquerda = ctypes.c_float()
    inferior = ctypes.c_float()
    direita = ctypes.c_float()
    superior = ctypes.c_float()

    sucesso = raw.FPDFPageObj_GetBounds(
        objeto,
        ctypes.byref(esquerda),
        ctypes.byref(inferior),
        ctypes.byref(direita),
        ctypes.byref(superior)
    )

    if not sucesso:
        return None

    return {
        "esquerda": esquerda.value,
        "inferior": inferior.value,
        "direita": direita.value,
        "superior": superior.value
    }


def identificar_fonte(objeto):
    fonte = raw.FPDFTextObj_GetFont(objeto)
    if not fonte:
        return "Desconhecida"
    tamanho = raw.FPDFFont_GetBaseFontName(fonte, None, 0)
    if not tamanho:
        return "Desconhecida"
    buffer = ctypes.create_string_buffer(tamanho)
    raw.FPDFFont_GetBaseFontName(fonte, buffer, tamanho)
    return buffer.value.decode("utf-8", errors="replace").split("+")[-1]


def pasta_fontes_importadas():
    return Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "StudioPlus" / "fonts"


def normalizar_fonte(nome):
    return re.sub(r"[^a-z0-9]", "", nome.lower())


def importar_fonte(arquivo, nome):
    dados = Path(arquivo).read_bytes()
    if len(dados) > 30 * 1024 * 1024 or dados[:4] != b"\x00\x01\x00\x00":
        raise RuntimeError("Selecione uma fonte TrueType (.ttf).")
    from io import BytesIO
    from fontTools.ttLib import TTFont
    from fontTools.varLib.instancer import instantiateVariableFont

    with TTFont(BytesIO(dados)) as fonte:
        if "fvar" in fonte:
            chave = normalizar_fonte(nome)
            familias = {normalizar_fonte(r.toUnicode()) for r in fonte["name"].names if r.nameID in (1, 16)}
            pesos = {"thin": 100, "extralight": 200, "light": 300, "regular": 400,
                     "medium": 500, "semibold": 600, "bold": 700, "extrabold": 800, "black": 900}
            italico = bool(fonte["OS/2"].fsSelection & 1)
            sufixo = "italic" if italico else ""
            estilo = next((e for e in pesos if any(chave == f + e + sufixo for f in familias)), None)
            if estilo is None and any(chave == f + sufixo for f in familias):
                estilo = "regular"
            if estilo is None:
                raise RuntimeError("Familia ou estilo variavel nao corresponde a fonte original.")
            eixos = {a.axisTag: a.defaultValue for a in fonte["fvar"].axes}
            eixo_peso = next((a for a in fonte["fvar"].axes if a.axisTag == "wght"), None)
            if eixo_peso is None or not eixo_peso.minValue <= pesos[estilo] <= eixo_peso.maxValue:
                raise RuntimeError("Peso original indisponivel nesta fonte.")
            eixos["wght"] = pesos[estilo]
            estatica = instantiateVariableFont(fonte, eixos, inplace=False)
            try:
                for registro in list(estatica["name"].names):
                    if registro.nameID == 6:
                        estatica["name"].setName(nome, 6, registro.platformID, registro.platEncID, registro.langID)
                estatica["name"].setName(nome, 6, 3, 1, 1033)
                buffer = BytesIO()
                estatica.save(buffer)
                dados = buffer.getvalue()
            finally:
                estatica.close()
        elif "name" in fonte:
            # Some static Regular fonts omit the Regular suffix in the
            # PostScript name. Accept only matching family AND style metadata.
            chave = normalizar_fonte(nome)
            tabela = fonte["name"]
            pares = [(tabela.getDebugName(16), tabela.getDebugName(17)),
                     (tabela.getDebugName(1), tabela.getDebugName(2))]
            ps = normalizar_fonte(tabela.getDebugName(6) or "")
            if ps != chave and any(
                f and e and normalizar_fonte(f + e) == chave
                for f, e in pares
            ):
                for registro in list(tabela.names):
                    if registro.nameID == 6:
                        tabela.setName(nome, 6, registro.platformID, registro.platEncID, registro.langID)
                tabela.setName(nome, 6, 3, 1, 1033)
                buffer = BytesIO()
                fonte.save(buffer)
                dados = buffer.getvalue()
    quantidade = struct.unpack_from(">H", dados, 4)[0]
    nomes = set()
    for i in range(quantidade):
        tag, _, offset, comprimento = struct.unpack_from(">4sIII", dados, 12 + i * 16)
        if tag == b"fvar":
            raise RuntimeError("Fonte variavel nao suportada nesta etapa.")
        if tag != b"name":
            continue
        tabela = dados[offset:offset + comprimento]
        _, total, inicio = struct.unpack_from(">HHH", tabela)
        for j in range(total):
            plataforma, _, _, tipo, tamanho, deslocamento = struct.unpack_from(">HHHHHH", tabela, 6 + j * 12)
            if tipo != 6:
                continue
            valor = tabela[inicio + deslocamento:inicio + deslocamento + tamanho]
            nomes.add(normalizar_fonte(valor.decode("utf-16-be" if plataforma in (0, 3) else "mac_roman", errors="replace")))
    chave = normalizar_fonte(nome)
    if not chave or chave not in nomes:
        raise RuntimeError("A fonte selecionada nao corresponde a " + nome)
    pasta = pasta_fontes_importadas()
    pasta.mkdir(parents=True, exist_ok=True)
    destino = pasta / (chave + ".ttf")
    if destino.exists() and destino.read_bytes() != dados:
        raise RuntimeError("Ja existe outra versao desta fonte importada.")
    destino.write_bytes(dados)
    print(json.dumps({"nome": nome}, ensure_ascii=True))


def baixar_fonte(nome):
    from tempfile import TemporaryDirectory
    from urllib.request import Request, urlopen
    from urllib.error import HTTPError, URLError
    from urllib.parse import quote

    nome = nome.strip()
    if not nome or len(nome) > 256 or not re.fullmatch(r"[A-Za-z0-9 ,_.+\-]+", nome):
        raise RuntimeError("Nome de fonte nao suportado para download automatico.")

    if localizar_fonte(nome):
        print(json.dumps({"nome": nome}, ensure_ascii=True))
        return

    chave = normalizar_fonte(nome)
    # Try stripping conventional PostScript style suffixes, then the full name.
    familia = re.sub(r"^[A-Z]{6}\+", "", nome)
    familia = re.sub(
        r"[-_, ]?(?:ExtraBold|ExtraLight|SemiBold|DemiBold|UltraBold|UltraLight|"
        r"Bold|Black|Medium|Regular|Light|Thin|Heavy)(?:Italic|Oblique)?$",
        "", familia, flags=re.I
    )
    familia = re.sub(r"[-_, ]?(?:Italic|Oblique)$", "", familia, flags=re.I)
    familias = list(dict.fromkeys(filter(None, [normalizar_fonte(familia), chave])))
    raw_url = "https://raw.githubusercontent.com/google/fonts/main/"

    def arquivo(pasta, nome_arquivo, limite):
        if not re.fullmatch(r"[A-Za-z0-9_.,+\[\] -]+", nome_arquivo):
            raise RuntimeError("Nome de arquivo inesperado no repositorio.")
        url = raw_url + quote(pasta + "/" + nome_arquivo, safe="/")
        pedido = Request(url, headers={"User-Agent": "StudioPlus-Fontes", "Accept": "*/*"})
        try:
            with urlopen(pedido, timeout=15) as resposta:
                dados = resposta.read(limite + 1)
        except HTTPError as erro:
            if erro.code == 404:
                return None
            raise
        if len(dados) > limite:
            raise RuntimeError("Arquivo de fonte acima do limite permitido.")
        return dados

    def campo(bloco, nome_campo):
        encontrado = re.search(r'(?m)^\s*' + re.escape(nome_campo) + r'\s*:\s*"([^"\r\n]*)"', bloco)
        return encontrado.group(1) if encontrado else ""

    try:
        for familia_id in familias:
            for grupo in ("ofl", "apache", "ufl"):
                pasta = grupo + "/" + familia_id
                metadados = arquivo(pasta, "METADATA.pb", 512 * 1024)
                if metadados is None:
                    continue
                texto = metadados.decode("utf-8", errors="replace")
                candidatos = []
                for bloco in re.findall(r"(?m)^\s*fonts\s*\{([^{}]*)\}", texto):
                    n = campo(bloco, "filename")
                    if not n.lower().endswith(".ttf"):
                        continue
                    ps = normalizar_fonte(campo(bloco, "post_script_name"))
                    completo = normalizar_fonte(campo(bloco, "full_name"))
                    if chave in (ps, completo, normalizar_fonte(n[:-4])):
                        candidatos.append((0, n))
                    elif "[" in n:
                        base = normalizar_fonte(n.split("[", 1)[0])
                        variante_italica = campo(bloco, "style").lower() == "italic"
                        quer_italico = chave.endswith(("italic", "oblique"))
                        if base in (familia_id, familia_id + "italic") and variante_italica == quer_italico:
                            candidatos.append((1, n))
                if not candidatos:
                    continue
                licenca = None
                licenca_dados = None
                for nome_licenca in dict.fromkeys(
                    [{"ofl": "OFL.txt", "apache": "LICENSE.txt", "ufl": "UFL.txt"}[grupo],
                     "OFL.txt", "LICENSE.txt", "UFL.txt", "LICENSE"]
                ):
                    licenca_dados = arquivo(pasta, nome_licenca, 256 * 1024)
                    if licenca_dados:
                        licenca = nome_licenca
                        break
                if not licenca:
                    raise RuntimeError("Licenca da fonte nao localizada. Importe a fonte manualmente.")
                for _, n in sorted(set(candidatos))[:4]:
                    dados = arquivo(pasta, n, 30 * 1024 * 1024)
                    if dados is None:
                        continue
                    with TemporaryDirectory(prefix="studioplus-fonte-") as tmp:
                        origem = Path(tmp) / "fonte.ttf"
                        origem.write_bytes(dados)
                        destino = pasta_fontes_importadas()
                        destino.mkdir(parents=True, exist_ok=True)
                        (destino / (familia_id + "-" + licenca)).write_bytes(licenca_dados)
                        try:
                            importar_fonte(origem, nome)
                        except (RuntimeError, ValueError, struct.error):
                            continue
                        return
                raise RuntimeError("Familia encontrada, mas a variante exata nao pode ser importada. Use Importar fonte.")
        raise RuntimeError("Fonte original nao encontrada no Google Fonts. Use a importacao manual.")
    except HTTPError as erro:
        raise RuntimeError(f"Servidor de fontes retornou HTTP {erro.code}. Tente mais tarde ou importe a fonte.") from erro
    except (URLError, TimeoutError, OSError) as erro:
        raise RuntimeError("Falha ao baixar a fonte. Verifique a internet e tente novamente.") from erro


def localizar_fonte(nome):
    import os
    import re
    def normalizar(valor):
        return re.sub(r"[^a-z0-9]", "", valor.lower())
    chave = normalizar(nome)
    aliases = {
        "arialmt": "arial", "arialregular": "arial",
        "arialboldmt": "arialbd", "arialbold": "arialbd",
        "arialitalicmt": "ariali", "arialitalic": "ariali",
        "arialbolditalicmt": "arialbi", "arialbolditalic": "arialbi",
        "timesnewromanpsmt": "times", "timesnewromanpsboldmt": "timesbd",
        "timesnewromanpsitalicmt": "timesi", "timesnewromanpsbolditalicmt": "timesbi",
        "calibriregular": "calibri", "calibribold": "calibrib",
        "calibriitalic": "calibrii", "calibribolditalic": "calibriz",
    }
    chaves = {chave, aliases.get(chave, chave)}
    pastas = [pasta_fontes_importadas(), Path(__file__).resolve().parent / "fonts",
              Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"]
    if os.environ.get("LOCALAPPDATA"):
        pastas.append(Path(os.environ["LOCALAPPDATA"]) / "Microsoft" / "Windows" / "Fonts")
    for pasta in pastas:
        if pasta.is_dir():
            for arquivo in pasta.glob("*.ttf"):
                if normalizar(arquivo.stem) in chaves:
                    return arquivo
    return None


def listar_textos(entrada):
    documento = pdfium.PdfDocument(entrada)

    try:
        for numero in range(len(documento)):
            pagina = documento[numero]
            pagina_texto = pagina.get_textpage()

            quantidade = raw.FPDFPage_CountObjects(pagina.raw)

            for indice in range(quantidade):
                objeto = raw.FPDFPage_GetObject(
                    pagina.raw, indice
                )

                if raw.FPDFPageObj_GetType(objeto) != raw.FPDF_PAGEOBJ_TEXT:
                    continue

                texto = obter_texto(objeto, pagina_texto.raw)

                if texto.strip():
                    print(
                        f"Pagina {numero + 1} | Objeto {indice} | {texto}"
                    )

            pagina_texto.close()
            pagina.close()

    finally:
        documento.close()


def mapear_textos(entrada):
    documento = pdfium.PdfDocument(entrada)
    resultado = []
    fontes_localizadas = {}

    try:
        for numero in range(len(documento)):
            pagina = documento[numero]
            pagina_texto = pagina.get_textpage()

            largura, altura = pagina.get_size()

            textos = []
            imagens = []

            quantidade = raw.FPDFPage_CountObjects(pagina.raw)

            for indice in range(quantidade):
                objeto = raw.FPDFPage_GetObject(
                    pagina.raw, indice
                )

                tipo = raw.FPDFPageObj_GetType(objeto)

                if tipo == raw.FPDF_PAGEOBJ_TEXT:
                    texto = obter_texto(
                        objeto, pagina_texto.raw
                    )

                    if not texto.strip():
                        continue

                    limites = obter_limites(objeto)

                    if limites is None:
                        continue

                    fonte = ctypes.c_float()

                    raw.FPDFTextObj_GetFontSize(
                        objeto,
                        ctypes.byref(fonte)
                    )

                    nome_fonte = identificar_fonte(objeto)
                    if nome_fonte not in fontes_localizadas:
                        fontes_localizadas[nome_fonte] = localizar_fonte(nome_fonte) is not None

                    matriz_texto = raw.FS_MATRIX()
                    matriz_ok = raw.FPDFPageObj_GetMatrix(objeto, ctypes.byref(matriz_texto))
                    horizontal = bool(matriz_ok and abs(matriz_texto.b) < 0.001 and
                                      abs(matriz_texto.c) < 0.001 and matriz_texto.a > 0 and matriz_texto.d > 0)

                    textos.append({
                        "linhaY": matriz_texto.f if matriz_ok else limites["inferior"],
                        "horizontal": horizontal,
                        "indice": indice,
                        "texto": texto,
                        **limites,
                        "fonte": fonte.value,
                        "nomeFonte": nome_fonte,
                        "fonteDisponivel": fontes_localizadas[nome_fonte]
                    })

                elif tipo == raw.FPDF_PAGEOBJ_IMAGE:
                    limites = obter_limites(objeto)

                    if limites is None:
                        continue

                    imagens.append({
                        "indice": indice,
                        **limites,
                        "largura": (
                            limites["direita"] -
                            limites["esquerda"]
                        ),
                        "altura": (
                            limites["superior"] -
                            limites["inferior"]
                        )
                    })

            resultado.append({
                "pagina": numero + 1,
                "largura": largura,
                "altura": altura,
                "textos": textos,
                "imagens": imagens
            })

            pagina_texto.close()
            pagina.close()

    finally:
        documento.close()

    print(json.dumps(resultado, ensure_ascii=True))

def obter_origem_primeiro_caractere(pagina, objeto, ignorar_visiveis=0):
    # A matriz do objeto pode comecar antes do primeiro caractere
    # visivel (espacos ou deslocamentos internos do PDF).
    if not hasattr(raw, "FPDFText_GetTextObject"):
        return None

    pagina_texto = pagina.get_textpage()

    try:
        alvo = ctypes.cast(objeto, ctypes.c_void_p).value
        quantidade = raw.FPDFText_CountChars(pagina_texto.raw)

        for indice in range(quantidade):
            atual = raw.FPDFText_GetTextObject(pagina_texto.raw, indice)
            if not atual or ctypes.cast(atual, ctypes.c_void_p).value != alvo:
                continue

            codigo = raw.FPDFText_GetUnicode(pagina_texto.raw, indice)
            if 0 < codigo <= 0x10FFFF and chr(codigo).isspace():
                continue

            if ignorar_visiveis:
                ignorar_visiveis -= 1
                continue

            x = ctypes.c_double()
            y = ctypes.c_double()

            if raw.FPDFText_GetCharOrigin(
                pagina_texto.raw, indice, ctypes.byref(x), ctypes.byref(y)
            ):
                return (x.value, y.value)

        return None

    finally:
        pagina_texto.close()


ALINHAMENTOS = {"automatico", "esquerda", "centro", "direita"}


def limites_grupo(grupo):
    return {
        "esquerda": min(l["esquerda"] for _, l in grupo),
        "direita": max(l["direita"] for _, l in grupo),
        "inferior": min(l["inferior"] for _, l in grupo),
        "superior": max(l["superior"] for _, l in grupo),
    }


def limites_visiveis(lim):
    # Alguns PDFs adicionam objetos vazios no fim de cada linha, com area zero.
    # Eles nao sao palavras nem obstaculos e nao devem bloquear o alinhamento.
    return (lim is not None and lim["direita"]-lim["esquerda"] > 0.05
            and lim["superior"]-lim["inferior"] > 0.05)


def detectar_alinhamento(alvo, textos, bbox):
    # PDF nao guarda alinhamento de paragrafo: inferimos pelas linhas vizinhas.
    x0, x1 = alvo["esquerda"], alvo["direita"]
    y = (alvo["inferior"] + alvo["superior"]) / 2
    altura = max(5, alvo["superior"] - alvo["inferior"])
    tolerancia = max(2.5, altura * 0.32)
    linhas = []
    for lim in sorted((l for l in textos if limites_visiveis(l)), key=lambda l: (-(l["inferior"]+l["superior"])/2, l["esquerda"])):
        cy = (lim["inferior"] + lim["superior"]) / 2
        if abs(cy-y) <= altura * 0.65:
            # Nao mover automaticamente uma palavra dentro de uma linha.
            if ((lim["direita"] <= x0+0.2 and x0-lim["direita"] <= altura*1.8) or
                (lim["esquerda"] >= x1-0.2 and lim["esquerda"]-x1 <= altura*1.8)):
                return "esquerda"
            continue
        if abs(cy-y) > altura*7:
            continue
        linha = next((l for l in linhas if abs(l["y"]-cy) <= altura*0.5
                      and lim["esquerda"] <= l["direita"]+altura*2.2
                      and lim["direita"] >= l["esquerda"]-altura*2.2), None)
        if linha:
            linha["esquerda"] = min(linha["esquerda"], lim["esquerda"])
            linha["direita"] = max(linha["direita"], lim["direita"])
        else:
            linhas.append({"y": cy, "esquerda": lim["esquerda"], "direita": lim["direita"]})

    pontos = {"esquerda": 0, "centro": 0, "direita": 0}
    for linha in linhas:
        a, b = linha["esquerda"], linha["direita"]
        if min(x1,b)-max(x0,a) < -tolerancia:
            continue
        peso = 1.0 / (1 + abs(linha["y"]-y)/altura*0.2)
        for modo, distancia in (
            ("esquerda", abs(a-x0)), ("centro", abs((a+b-x0-x1)/2)), ("direita", abs(b-x1)),
        ):
            if distancia <= tolerancia:
                pontos[modo] += peso
    if pontos["direita"] >= 0.6 and pontos["direita"] > max(pontos["esquerda"], pontos["centro"])+0.2:
        return "direita"
    if pontos["centro"] >= 0.6 and pontos["centro"] > max(pontos["esquerda"], pontos["direita"])+0.2:
        return "centro"
    l, _, r, _ = bbox
    if (max(pontos.values()) == 0 and abs((x0+x1-l-r)/2) <= tolerancia
        and x1-x0 < (r-l)*0.8):
        return "centro"
    return "esquerda"


def limites_livres_esquerda(alvo, obstaculos, esquerda_pagina):
    limite = esquerda_pagina + 0.5
    for lim in obstaculos:
        if (lim["direita"] <= alvo["esquerda"]+0.1
            and min(alvo["superior"],lim["superior"]) > max(alvo["inferior"],lim["inferior"])):
            limite = max(limite, lim["direita"]+0.5)
    return limite


def substituir_objeto_texto(documento, pagina, objeto, texto, adicionais=(), limite_direita=None, marcador=None, estilo_base=None, alinhamento="esquerda", limite_esquerda=None):
    limites_originais = limites_grupo([(o, obter_limites(o)) for o in (objeto, *adicionais)])
    origem_original = obter_origem_primeiro_caractere(pagina, objeto, 1 if marcador else 0)
    origem_marcador = obter_origem_primeiro_caractere(pagina, objeto) if marcador else None
    if marcador and (origem_original is None or origem_marcador is None):
        raise RuntimeError("Nao foi possivel identificar separadamente o marcador e o texto.")
    posicao_insercao = None
    if hasattr(raw, "FPDFPage_InsertObjectAtIndex"):
        alvos = {ctypes.cast(o, ctypes.c_void_p).value for o in (objeto, *adicionais)}
        for i in range(raw.FPDFPage_CountObjects(pagina.raw)):
            atual = raw.FPDFPage_GetObject(pagina.raw, i)
            if ctypes.cast(atual, ctypes.c_void_p).value in alvos:
                posicao_insercao = i
                break

    tamanho = ctypes.c_float()

    if not raw.FPDFTextObj_GetFontSize(
        objeto, ctypes.byref(tamanho)
    ):
        raise RuntimeError("Falha ao obter tamanho da fonte.")

    matriz = raw.FS_MATRIX()

    if not raw.FPDFPageObj_GetMatrix(
        objeto, ctypes.byref(matriz)
    ):
        raise RuntimeError("Falha ao obter posicao do texto.")

    vermelho = ctypes.c_uint()
    verde = ctypes.c_uint()
    azul = ctypes.c_uint()
    alpha = ctypes.c_uint()

    if not raw.FPDFPageObj_GetFillColor(
        objeto,
        ctypes.byref(vermelho),
        ctypes.byref(verde),
        ctypes.byref(azul),
        ctypes.byref(alpha)
    ):
        raise RuntimeError("Falha ao obter cor do texto.")

    nome_fonte = identificar_fonte(objeto)
    if estilo_base is not None:
        nome_fonte, tamanho_base, escala_x, escala_y, cor, _ = estilo_base
        tamanho.value = tamanho_base
        matriz.a, matriz.d = escala_x, escala_y
        vermelho.value, verde.value, azul.value, alpha.value = cor
    caminho_fonte = localizar_fonte(nome_fonte)
    if caminho_fonte is None:
        raise RuntimeError(f"Fonte original indisponivel: {nome_fonte}")

    dados_fonte = caminho_fonte.read_bytes()

    buffer_fonte = (
        ctypes.c_ubyte * len(dados_fonte)
    ).from_buffer_copy(dados_fonte)

    fonte = raw.FPDFText_LoadFont(
        documento.raw,
        buffer_fonte,
        len(dados_fonte),
        raw.FPDF_FONT_TRUETYPE,
        1
    )

    if not fonte:
        raise RuntimeError("Falha ao carregar a fonte.")

    try:
        novo_objeto = raw.FPDFPageObj_CreateTextObj(
            documento.raw,
            fonte,
            tamanho.value
        )

        if not novo_objeto:
            raise RuntimeError("Falha ao criar texto.")

        inserido = False

        try:
            dados = texto.encode("utf-16-le") + b"\x00\x00"

            buffer = (
                ctypes.c_ushort * (len(dados) // 2)
            ).from_buffer_copy(dados)

            if not raw.FPDFText_SetText(novo_objeto, buffer):
                raise RuntimeError("Falha ao definir texto.")

            if not raw.FPDFPageObj_SetMatrix(
                novo_objeto, ctypes.byref(matriz)
            ):
                raise RuntimeError("Falha ao posicionar texto.")

            if not raw.FPDFPageObj_SetFillColor(
                novo_objeto,
                vermelho.value,
                verde.value,
                azul.value,
                alpha.value
            ):
                raise RuntimeError("Falha ao definir cor.")

            if marcador:
                # Retain the original marker object and font, including its
                # original baseline. The new editable object contains only body text.
                dados_marcador = marcador.encode("utf-16-le") + b"\x00\x00"
                buf_marcador = (ctypes.c_ushort * (len(dados_marcador) // 2)).from_buffer_copy(dados_marcador)
                if not raw.FPDFText_SetText(objeto, buf_marcador):
                    raise RuntimeError("Nao foi possivel preservar o marcador da lista.")
                if posicao_insercao is not None:
                    posicao_insercao += 1
            else:
                if not raw.FPDFPage_RemoveObject(pagina.raw, objeto):
                    raise RuntimeError("Falha ao remover texto antigo.")
                raw.FPDFPageObj_Destroy(objeto)

            for adicional in adicionais:
                if not raw.FPDFPage_RemoveObject(pagina.raw, adicional):
                    raise RuntimeError("Falha ao remover fragmento antigo.")
                raw.FPDFPageObj_Destroy(adicional)

            if posicao_insercao is not None:
                if not raw.FPDFPage_InsertObjectAtIndex(
                    pagina.raw, novo_objeto, posicao_insercao
                ):
                    raise RuntimeError("Falha ao inserir texto na ordem original.")
            else:
                raw.FPDFPage_InsertObject(pagina.raw, novo_objeto)

            inserido = True

            if not raw.FPDFPage_GenerateContent(pagina.raw):
                raise RuntimeError("Falha ao atualizar pagina.")

            if marcador:
                origem_atual = obter_origem_primeiro_caractere(pagina, objeto)
                if origem_atual is None:
                    raise RuntimeError("Nao foi possivel manter a posicao do marcador.")
                matriz_marcador = raw.FS_MATRIX()
                if not raw.FPDFPageObj_GetMatrix(objeto, ctypes.byref(matriz_marcador)):
                    raise RuntimeError("Falha ao obter posicao do marcador.")
                matriz_marcador.e += origem_marcador[0] - origem_atual[0]
                matriz_marcador.f += origem_marcador[1] - origem_atual[1]
                if not raw.FPDFPageObj_SetMatrix(objeto, ctypes.byref(matriz_marcador)):
                    raise RuntimeError("Falha ao preservar posicao do marcador.")
                if not raw.FPDFPage_GenerateContent(pagina.raw):
                    raise RuntimeError("Falha ao atualizar marcador.")
                pagina_texto = pagina.get_textpage()
                try:
                    if obter_texto(objeto, pagina_texto.raw).strip() != marcador:
                        raise RuntimeError("A fonte original nao permite preservar este marcador.")
                finally:
                    pagina_texto.close()

            # O novo objeto pode ter a mesma matriz, mas um inicio
            # visivel diferente. Corrigir a translacao sem alterar
            # a escala, a rotacao ou o tamanho da fonte.
            if origem_original is not None:
                origem_nova = obter_origem_primeiro_caractere(
                    pagina, novo_objeto
                )

                if origem_nova is not None:
                    dx = origem_original[0] - origem_nova[0]
                    dy = origem_original[1] - origem_nova[1]
                    if alinhamento != "esquerda" and not marcador:
                        novos = obter_limites(novo_objeto)
                        if not novos:
                            raise RuntimeError("Falha ao medir o texto.")
                        if alinhamento == "direita":
                            dx = limites_originais["direita"] - novos["direita"]
                        elif alinhamento == "centro":
                            dx = (limites_originais["esquerda"] + limites_originais["direita"]
                                  - novos["esquerda"] - novos["direita"]) / 2

                    if abs(dx) > 0.001 or abs(dy) > 0.001:
                        matriz.e += dx
                        matriz.f += dy

                        if not raw.FPDFPageObj_SetMatrix(
                            novo_objeto, ctypes.byref(matriz)
                        ):
                            raise RuntimeError(
                                "Falha ao preservar o recuo original."
                            )

                        if not raw.FPDFPage_GenerateContent(pagina.raw):
                            raise RuntimeError(
                                "Falha ao atualizar o alinhamento."
                            )

            if limite_direita is not None or limite_esquerda is not None:
                limites_novos = obter_limites(novo_objeto)
                if (not limites_novos or
                    (limite_direita is not None and limites_novos["direita"] > limite_direita+0.05) or
                    (limite_esquerda is not None and limites_novos["esquerda"] < limite_esquerda-0.05)):
                    raise RuntimeError("O novo texto ultrapassa o espaco livre da linha. Encurte a frase ou divida o texto nas linhas existentes.")

        finally:
            if not inserido:
                raw.FPDFPageObj_Destroy(novo_objeto)

    finally:
        raw.FPDFFont_Close(fonte)


def substituir_texto(entrada, saida, numero, indice, texto, alinhamento="automatico"):
    if Path(entrada).resolve() == Path(saida).resolve():
        raise RuntimeError("Escolha outro arquivo de destino.")

    documento = pdfium.PdfDocument(entrada)

    try:
        if numero < 1 or numero > len(documento):
            raise RuntimeError("Pagina invalida.")

        pagina = documento[numero - 1]

        quantidade = raw.FPDFPage_CountObjects(pagina.raw)

        if indice < 0 or indice >= quantidade:
            raise RuntimeError("Objeto invalido.")

        objeto = raw.FPDFPage_GetObject(pagina.raw, indice)

        if raw.FPDFPageObj_GetType(objeto) != raw.FPDF_PAGEOBJ_TEXT:
            raise RuntimeError("O objeto nao e um texto.")

        pagina_texto = pagina.get_textpage()
        try:
            marca = marcador_embutido(obter_texto(objeto, pagina_texto.raw))
        finally:
            pagina_texto.close()
        if marca:
            texto = retirar_marcador(texto, marca)
            if not texto.strip():
                raise RuntimeError("Digite o texto da lista sem apagar o marcador.")
        if alinhamento not in ALINHAMENTOS:
            raise RuntimeError("Alinhamento invalido.")
        alvo = obter_limites(objeto)
        vizinhos = []
        for i in range(quantidade):
            o = raw.FPDFPage_GetObject(pagina.raw, i)
            if i != indice and raw.FPDFPageObj_GetType(o) == raw.FPDF_PAGEOBJ_TEXT:
                lim = obter_limites(o)
                if limites_visiveis(lim):
                    vizinhos.append(lim)
        bbox = pagina.get_bbox()
        matriz = raw.FS_MATRIX()
        horizontal = raw.FPDFPageObj_GetMatrix(objeto, ctypes.byref(matriz)) and abs(matriz.b)<0.001 and abs(matriz.c)<0.001 and matriz.a>0 and matriz.d>0
        if marca or not horizontal:
            alinhamento = "esquerda"
        elif alinhamento == "automatico":
            alinhamento = detectar_alinhamento(alvo, vizinhos, bbox)
        esquerda = limites_livres_esquerda(alvo, vizinhos, bbox[0]) if alinhamento != "esquerda" else None
        direita = None
        if alinhamento != "esquerda":
            direita = bbox[2]-0.5
            for lim in vizinhos:
                if lim["esquerda"] >= alvo["direita"]-0.1 and min(alvo["superior"],lim["superior"]) > max(alvo["inferior"],lim["inferior"]):
                    direita = min(direita, lim["esquerda"]-0.5)
        substituir_objeto_texto(documento, pagina, objeto, texto, marcador=marca,
                                alinhamento=alinhamento, limite_esquerda=esquerda, limite_direita=direita)
        documento.save(saida)

        pagina.close()

        print("PDF editado e salvo com sucesso!")

    finally:
        documento.close()

def estilo_bloco(objeto):
    tamanho = ctypes.c_float()
    matriz = raw.FS_MATRIX()
    cores = [ctypes.c_uint() for _ in range(4)]
    if (not raw.FPDFTextObj_GetFontSize(objeto, ctypes.byref(tamanho)) or
        not raw.FPDFPageObj_GetMatrix(objeto, ctypes.byref(matriz)) or
        not raw.FPDFPageObj_GetFillColor(objeto, *(ctypes.byref(c) for c in cores))):
        raise RuntimeError("Nao foi possivel identificar a formatacao do bloco.")
    if abs(matriz.b) > 0.001 or abs(matriz.c) > 0.001 or matriz.a <= 0 or matriz.d <= 0:
        raise RuntimeError("Use o modo Palavra para textos girados ou inclinados.")
    return (identificar_fonte(objeto), round(tamanho.value, 2),
            round(matriz.a, 3), round(matriz.d, 3), tuple(c.value for c in cores),
            raw.FPDFTextObj_GetTextRenderMode(objeto))


MARCADORES_LISTA = "•●▪◦‣∙‧·○■□◉⁃◆◇►▶\uf0b7"


def marcador_isolado(texto):
    return len(texto.strip()) == 1 and texto.strip() in MARCADORES_LISTA


def marcador_embutido(texto):
    texto = texto.lstrip()
    if len(texto) > 2 and texto[0] in MARCADORES_LISTA and texto[1].isspace() and texto[1:].strip():
        return texto[0]
    return None


def retirar_marcador(texto, marca):
    texto = texto.lstrip()
    if marca and texto.startswith(marca):
        return texto[len(marca):].lstrip()
    return texto


def distribuir_paragrafo(documento, pagina, grupos, limites, marcadores, texto, estilo, alinhamentos=None, esquerdas=None):
    nome, tamanho, escala_x, escala_y, _, _ = estilo
    caminho = localizar_fonte(nome)
    if caminho is None:
        raise RuntimeError(f"Fonte original indisponivel: {nome}")
    dados = caminho.read_bytes()
    buffer = (ctypes.c_ubyte * len(dados)).from_buffer_copy(dados)
    fonte = raw.FPDFText_LoadFont(documento.raw, buffer, len(dados), raw.FPDF_FONT_TRUETYPE, 1)
    if not fonte:
        raise RuntimeError("Falha ao carregar a fonte do paragrafo.")
    try:
        def largura(texto):
            objeto = raw.FPDFPageObj_CreateTextObj(documento.raw, fonte, tamanho)
            if not objeto:
                raise RuntimeError("Falha ao medir o texto.")
            try:
                dados_texto = texto.encode("utf-16-le") + b"\x00\x00"
                buf = (ctypes.c_ushort * (len(dados_texto) // 2)).from_buffer_copy(dados_texto)
                matriz = raw.FS_MATRIX(escala_x, 0, 0, escala_y, 0, 0)
                if not raw.FPDFText_SetText(objeto, buf) or not raw.FPDFPageObj_SetMatrix(objeto, ctypes.byref(matriz)):
                    raise RuntimeError("Falha ao medir o texto.")
                lim = obter_limites(objeto)
                if not lim:
                    raise RuntimeError("Falha ao medir os limites do texto.")
                return lim["direita"]
            finally:
                raw.FPDFPageObj_Destroy(objeto)

        espacos = []
        for i, (grupo, limite, marca) in enumerate(zip(grupos, limites, marcadores)):
            origem = obter_origem_primeiro_caractere(pagina, grupo[0][0], 1 if marca else 0)
            if origem is None:
                raise RuntimeError("Nao foi possivel identificar o recuo do paragrafo.")
            modo = alinhamentos[i] if alinhamentos else "esquerda"
            alvo = limites_grupo(grupo)
            if modo == "direita":
                espaco = alvo["direita"] - esquerdas[i]
            elif modo == "centro":
                centro = (alvo["esquerda"] + alvo["direita"]) / 2
                espaco = 2 * min(centro-esquerdas[i], limite-centro)
            else:
                espaco = limite-origem[0]
            espacos.append(espaco - 0.5)

        linhas = []
        for trecho in texto.split("\n"):
            palavras = trecho.split()
            if not palavras:
                linhas.append("")
                continue
            atual = ""
            for palavra in palavras:
                if len(linhas) >= len(espacos):
                    raise RuntimeError("O paragrafo nao cabe nas linhas disponiveis. Encurte o texto.")
                tentativa = f"{atual} {palavra}" if atual else palavra
                if largura(tentativa) <= espacos[len(linhas)]:
                    atual = tentativa
                else:
                    if atual:
                        linhas.append(atual)
                    if len(linhas) >= len(espacos) or largura(palavra) > espacos[len(linhas)]:
                        raise RuntimeError("O paragrafo nao cabe no espaco disponivel. Encurte o texto.")
                    atual = palavra
            linhas.append(atual)
        if len(linhas) > len(grupos):
            raise RuntimeError("O paragrafo nao cabe nas linhas disponiveis. Encurte o texto.")
        return linhas + [""] * (len(grupos) - len(linhas))
    finally:
        raw.FPDFFont_Close(fonte)


def substituir_bloco(entrada, saida, numero, arquivo_dados):
    if Path(entrada).resolve() == Path(saida).resolve():
        raise RuntimeError("Escolha outro arquivo de destino.")
    dados = json.loads(Path(arquivo_dados).read_text(encoding="utf-8"))
    linhas = dados["linhas"]
    originais = dados["originais"]
    novas = dados["texto"].replace("\r\n", "\n").replace("\r", "\n").split("\n")
    refluir = dados.get("refluir") is True
    uniformizar = refluir and dados.get("uniformizar") is True
    alinhamento = dados.get("alinhamento", "automatico")
    if alinhamento not in ALINHAMENTOS:
        raise RuntimeError("Alinhamento invalido.")
    if not linhas or len(linhas) > 100 or len(originais) != len(linhas) or (not refluir and len(novas) > len(linhas)):
        raise RuntimeError("Mantenha o numero de linhas originais do bloco.")
    if not any(t.strip() for t in novas):
        raise RuntimeError("Digite o novo texto.")
    if not refluir:
        novas += [""] * (len(linhas) - len(novas))

    documento = pdfium.PdfDocument(entrada)
    try:
        if numero < 1 or numero > len(documento):
            raise RuntimeError("Pagina invalida.")
        pagina = documento[numero - 1]
        try:
            quantidade = raw.FPDFPage_CountObjects(pagina.raw)
            usados = set()
            grupos = []
            marcadores_originais = []
            marcadores_embutidos = []
            pagina_texto = pagina.get_textpage()
            try:
                textos_objetos = {}
                for i in {i for linha in linhas if isinstance(linha, list) for i in linha if type(i) is int and 0 <= i < quantidade}:
                    obj = raw.FPDFPage_GetObject(pagina.raw, i)
                    if raw.FPDFPageObj_GetType(obj) == raw.FPDF_PAGEOBJ_TEXT:
                        textos_objetos[i] = obter_texto(obj, pagina_texto.raw)
            finally:
                pagina_texto.close()

            for indices in linhas:
                if not isinstance(indices, list) or not indices:
                    raise RuntimeError("Linha invalida.")
                objetos = []
                for indice in indices:
                    if type(indice) is not int or indice < 0 or indice >= quantidade or indice in usados:
                        raise RuntimeError("Objeto invalido ou duplicado.")
                    usados.add(indice)
                    objeto = raw.FPDFPage_GetObject(pagina.raw, indice)
                    if raw.FPDFPageObj_GetType(objeto) != raw.FPDF_PAGEOBJ_TEXT:
                        raise RuntimeError("Objeto nao e texto.")
                    limites = obter_limites(objeto)
                    if not limites:
                        raise RuntimeError("Limites do texto indisponiveis.")
                    objetos.append((objeto, limites, textos_objetos.get(indice, "")))
                objetos.sort(key=lambda item: item[1]["esquerda"])
                marca = ""
                if len(objetos) > 1 and marcador_isolado(objetos[0][2]):
                    marca = objetos[0][2].strip()
                    objetos.pop(0)  # keep the original marker object intact
                embutido = marcador_embutido(objetos[0][2]) if not marca else None
                marcadores_originais.append(marca or embutido)
                marcadores_embutidos.append(embutido)
                grupos.append([(obj, lim) for obj, lim, _ in objetos])

            # Preserve untouched lines; only a changed line with consistent
            # font, size, color and transformation can be replaced as one object.
            direita_bloco = max(lim["direita"] for grupo in grupos for _, lim in grupo)
            esquerda_pagina, _, direita_pagina, _ = pagina.get_bbox()
            nao_selecionados = []
            outros_textos = []
            todos_textos = []
            tipos_obstaculo = {raw.FPDF_PAGEOBJ_TEXT, raw.FPDF_PAGEOBJ_IMAGE}
            if hasattr(raw, "FPDF_PAGEOBJ_FORM"):
                tipos_obstaculo.add(raw.FPDF_PAGEOBJ_FORM)
            for i in range(quantidade):
                obj = raw.FPDFPage_GetObject(pagina.raw, i)
                tipo = raw.FPDFPageObj_GetType(obj)
                if tipo not in tipos_obstaculo:
                    continue
                lim = obter_limites(obj)
                if not limites_visiveis(lim):
                    continue
                if tipo == raw.FPDF_PAGEOBJ_TEXT:
                    todos_textos.append(lim)
                    if i not in usados:
                        outros_textos.append(lim)
                if i not in usados:
                    nao_selecionados.append(lim)

            # The old line width is NOT the available width. Infer a conservative
            # right margin from the existing page and allow extra text up to it,
            # provided there are no nearby objects in the way.
            esquerda_conteudo = min((lim["esquerda"] for lim in todos_textos), default=esquerda_pagina + 24)
            largura_pagina = direita_pagina - esquerda_pagina
            margem = min(max(12.0, esquerda_conteudo - esquerda_pagina), min(72.0, largura_pagina * 0.15))
            direita_conteudo = max((lim["direita"] for lim in todos_textos), default=direita_bloco)
            direita_disponivel = min(direita_pagina - 0.5, max(direita_bloco + 1.0,
                direita_conteudo + 0.5, direita_pagina - margem))

            def limite_linha(grupo):
                inferior = min(lim["inferior"] for _, lim in grupo)
                superior = max(lim["superior"] for _, lim in grupo)
                direita = max(lim["direita"] for _, lim in grupo)
                limite = direita_disponivel
                for lim in nao_selecionados:
                    if lim["esquerda"] >= direita - 0.1 and min(superior, lim["superior"]) > max(inferior, lim["inferior"]):
                        limite = min(limite, lim["esquerda"] - 0.5)
                # Also respect the start of a nearby second column, even if
                # its closest text is just above or below this particular row.
                altura = max(1.0, superior - inferior)
                for lim in outros_textos:
                    distancia_vertical = max(0.0, inferior - lim["superior"], lim["inferior"] - superior)
                    if lim["esquerda"] >= direita + altura * 1.5 and distancia_vertical <= altura * 0.5:
                        limite = min(limite, lim["esquerda"] - 0.5)
                return limite

            limites_linhas = [limite_linha(grupo) for grupo in grupos]
            alvos = [limites_grupo(grupo) for grupo in grupos]
            alinhamentos = ["esquerda" if marca else
                detectar_alinhamento(alvo, todos_textos, pagina.get_bbox()) if alinhamento == "automatico" else alinhamento
                for alvo, marca in zip(alvos, marcadores_originais)]
            esquerdas = [limites_livres_esquerda(alvo, nao_selecionados, esquerda_pagina) for alvo in alvos]
            estilo_base = None
            if refluir:
                estilos = [estilo_bloco(obj) for grupo in grupos for obj, _ in grupo]
                mistos = any(estilo != estilos[0] for estilo in estilos[1:])
                if any(estilo[-1] != 0 for estilo in estilos):
                    raise RuntimeError("Use o modo Palavra para textos com efeitos especiais.")
                if mistos and not uniformizar:
                    # Permit precise edits with the original explicit lines,
                    # provided each changed line can preserve its own style.
                    if len(novas) != len(linhas):
                        raise RuntimeError("O paragrafo tem estilos mistos. Marque Uniformizar formatacao para redistribuir o texto.")
                else:
                    if any(marcadores_originais):
                        raise RuntimeError("Use o modo Linha para editar itens de lista.")
                    estilo_base = estilos[0]
                    novas = distribuir_paragrafo(documento, pagina, grupos, limites_linhas,
                        marcadores_embutidos, "\n".join(novas).strip(), estilo_base, alinhamentos, esquerdas)

            for grupo, original, novo, marca, embutido, limite, modo, esquerda in zip(grupos, originais, novas, marcadores_originais, marcadores_embutidos, limites_linhas, alinhamentos, esquerdas):
                if marca:
                    original, novo = retirar_marcador(original, marca), retirar_marcador(novo, marca)
                if novo == original and not uniformizar:
                    continue
                objetos = [obj for obj, _ in grupo]
                estilos = [estilo_bloco(obj) for obj in objetos]
                if estilo_base is None and (any(estilo != estilos[0] for estilo in estilos[1:]) or estilos[0][-1] != 0):
                    raise RuntimeError("Linha com formatacao mista. Use Palavra para preservar os estilos ou Uniformizar formatacao no modo Paragrafo.")
                if not novo.strip():
                    if embutido:
                        raise RuntimeError("Digite o texto da lista sem apagar o marcador.")
                    for obj in objetos:
                        if not raw.FPDFPage_RemoveObject(pagina.raw, obj):
                            raise RuntimeError("Falha ao remover linha.")
                        raw.FPDFPageObj_Destroy(obj)
                    if not raw.FPDFPage_GenerateContent(pagina.raw):
                        raise RuntimeError("Falha ao atualizar pagina.")
                    continue
                substituir_objeto_texto(documento, pagina, objetos[0], novo,
                                         objetos[1:], limite, marcador=embutido, estilo_base=estilo_base,
                                         alinhamento=modo, limite_esquerda=esquerda if modo != "esquerda" else None)
            documento.save(saida)
        finally:
            pagina.close()
    finally:
        documento.close()
    print("Bloco editado e salvo com sucesso!")


def substituir_imagem(
    entrada, saida, numero, indice, caminho_imagem
):
    if Path(entrada).resolve() == Path(saida).resolve():
        raise RuntimeError("Escolha outro arquivo de destino.")

    documento = pdfium.PdfDocument(entrada)

    try:
        if numero < 1 or numero > len(documento):
            raise RuntimeError("Pagina invalida.")

        pagina = documento[numero - 1]

        quantidade = raw.FPDFPage_CountObjects(pagina.raw)

        if indice < 0 or indice >= quantidade:
            raise RuntimeError("Objeto invalido.")

        objeto = raw.FPDFPage_GetObject(
            pagina.raw, indice
        )

        if raw.FPDFPageObj_GetType(objeto) != raw.FPDF_PAGEOBJ_IMAGE:
            raise RuntimeError("O objeto nao e uma imagem.")

        matriz = raw.FS_MATRIX()

        if not raw.FPDFPageObj_GetMatrix(
            objeto, ctypes.byref(matriz)
        ):
            raise RuntimeError(
                "Falha ao obter a matriz da imagem."
            )

        with Image.open(caminho_imagem) as imagem:
            imagem = imagem.convert("RGBA")

            bitmap = pdfium.PdfBitmap.from_pil(imagem)

            try:
                paginas = (raw.FPDF_PAGE * 1)(pagina.raw)

                sucesso = raw.FPDFImageObj_SetBitmap(
                    paginas,
                    1,
                    objeto,
                    bitmap.raw
                )

                if not sucesso:
                    raise RuntimeError(
                        "Nao foi possivel substituir a imagem."
                    )

                if not raw.FPDFPageObj_SetMatrix(
                    objeto, ctypes.byref(matriz)
                ):
                    raise RuntimeError(
                        "Falha ao restaurar a posicao da imagem."
                    )

                if not raw.FPDFPage_GenerateContent(pagina.raw):
                    raise RuntimeError(
                        "Falha ao atualizar a pagina."
                    )

                documento.save(saida)

            finally:
                bitmap.close()

        pagina.close()

        print("Imagem substituida com sucesso!")

    finally:
        documento.close()


def transformar_imagem(entrada, saida, numero, indice, operacao):
    if Path(entrada).resolve() == Path(saida).resolve():
        raise RuntimeError("Escolha outro arquivo de destino.")
    if not isinstance(operacao, dict):
        raise RuntimeError("Operacao invalida.")

    def valor(nome, limite=1000000):
        v = operacao.get(nome)
        if type(v) not in (int, float) or not math.isfinite(v) or abs(v) > limite:
            raise RuntimeError("Parametro de imagem invalido.")
        return float(v)

    documento = pdfium.PdfDocument(entrada)
    try:
        if numero < 1 or numero > len(documento):
            raise RuntimeError("Pagina invalida.")
        pagina = documento[numero - 1]
        try:
            if indice < 0 or indice >= raw.FPDFPage_CountObjects(pagina.raw):
                raise RuntimeError("Objeto invalido.")
            objeto = raw.FPDFPage_GetObject(pagina.raw, indice)
            if raw.FPDFPageObj_GetType(objeto) != raw.FPDF_PAGEOBJ_IMAGE:
                raise RuntimeError("O objeto nao e uma imagem.")
            acao = operacao.get("acao")
            if acao == "excluir":
                if not raw.FPDFPage_RemoveObject(pagina.raw, objeto):
                    raise RuntimeError("Falha ao excluir a imagem.")
                raw.FPDFPageObj_Destroy(objeto)
            else:
                matriz = raw.FS_MATRIX()
                if not raw.FPDFPageObj_GetMatrix(objeto, ctypes.byref(matriz)):
                    raise RuntimeError("Falha ao obter a matriz da imagem.")
                limites = obter_limites(objeto)
                if not limites:
                    raise RuntimeError("Falha ao obter os limites da imagem.")
                if acao == "mover":
                    dx, dy = valor("dx"), valor("dy")
                    matriz.e += dx
                    matriz.f += dy
                    transformacao = (1, 0, 0, 1, dx, dy)
                elif acao == "redimensionar":
                    escala = valor("escala", 20)
                    if escala < 0.05:
                        raise RuntimeError("Imagem pequena demais.")
                    x, y = valor("x"), valor("y")
                    matriz.a *= escala
                    matriz.b *= escala
                    matriz.c *= escala
                    matriz.d *= escala
                    matriz.e = x + (matriz.e - x) * escala
                    matriz.f = y + (matriz.f - y) * escala
                    transformacao = (escala, 0, 0, escala, x*(1-escala), y*(1-escala))
                elif acao == "girar":
                    angulo = valor("angulo", 270)
                    if angulo not in (90, 180, 270):
                        raise RuntimeError("Angulo invalido.")
                    # PDF usa Y crescente para cima: girar no sentido horario.
                    c, sn = {90: (0, -1), 180: (-1, 0), 270: (0, 1)}[angulo]
                    x = (limites["esquerda"] + limites["direita"]) / 2
                    y = (limites["inferior"] + limites["superior"]) / 2
                    a, b, cc, d, e, f = matriz.a, matriz.b, matriz.c, matriz.d, matriz.e, matriz.f
                    matriz.a, matriz.b = c*a-sn*b, sn*a+c*b
                    matriz.c, matriz.d = c*cc-sn*d, sn*cc+c*d
                    matriz.e = x + c*(e-x)-sn*(f-y)
                    matriz.f = y + sn*(e-x)+c*(f-y)
                    transformacao = (c, sn, -sn, c, x-c*x+sn*y, y-sn*x-c*y)
                else:
                    raise RuntimeError("Operacao de imagem invalida.")

                if not raw.FPDFPageObj_SetMatrix(objeto, ctypes.byref(matriz)):
                    raise RuntimeError("Falha ao transformar a imagem.")
                # O recorte do objeto (clip path) usa coordenadas da pagina.
                # Ele precisa acompanhar a imagem, ou a imagem fica invisivel
                # quando movida para fora do recorte antigo.
                raw.FPDFPageObj_TransformClipPath(objeto, *transformacao)
                novos = obter_limites(objeto)
                l, b, r, t = pagina.get_bbox()
                if (not novos or novos["direita"] <= l or novos["esquerda"] >= r
                    or novos["superior"] <= b or novos["inferior"] >= t):
                    raise RuntimeError("A imagem nao pode ficar completamente fora da pagina.")
            if not raw.FPDFPage_GenerateContent(pagina.raw):
                raise RuntimeError("Falha ao atualizar a pagina.")
            documento.save(saida)
        finally:
            pagina.close()
    finally:
        documento.close()
    print("Imagem editada com sucesso!")


if __name__ == "__main__":
    try:
        if len(sys.argv) == 3 and sys.argv[1] == "baixar-fonte":
            baixar_fonte(sys.argv[2])

        elif len(sys.argv) == 4 and sys.argv[1] == "importar-fonte":
            importar_fonte(sys.argv[2], sys.argv[3])

        elif len(sys.argv) == 3 and sys.argv[1] == "listar":
            listar_textos(sys.argv[2])

        elif len(sys.argv) == 3 and sys.argv[1] == "mapear":
            mapear_textos(sys.argv[2])

        elif len(sys.argv) == 6 and sys.argv[1] == "editar-bloco":
            substituir_bloco(sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5])

        elif len(sys.argv) in (7, 8) and sys.argv[1] == "editar":
            substituir_texto(
                sys.argv[2],
                sys.argv[3],
                int(sys.argv[4]),
                int(sys.argv[5]),
                sys.argv[6],
                sys.argv[7] if len(sys.argv) == 8 else "automatico"
            )

        elif len(sys.argv) == 7 and sys.argv[1] == "transformar-imagem":
            transformar_imagem(sys.argv[2], sys.argv[3], int(sys.argv[4]),
                               int(sys.argv[5]), json.loads(sys.argv[6]))

        elif len(sys.argv) == 7 and sys.argv[1] == "substituir-imagem":
            substituir_imagem(
                sys.argv[2],
                sys.argv[3],
                int(sys.argv[4]),
                int(sys.argv[5]),
                sys.argv[6]
            )

        else:
            print("Comando invalido.")
            sys.exit(1)

    except Exception as erro:
        print(f"Erro: {erro}", file=sys.stderr)
        sys.exit(1)