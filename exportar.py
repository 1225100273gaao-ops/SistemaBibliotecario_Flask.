# Crear archivos de Excel (.xlsx) y Word (.docx), y leer tablas para importar.
# Usa las librerías openpyxl y python-docx (están en requirements.txt).

import csv
import io
import unicodedata

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from docx import Document
from docx.enum.section import WD_ORIENT
from docx.shared import Pt, RGBColor, Cm
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

AZUL = "253C55"


# ===================== EXCEL =====================

# titulo: texto grande arriba
# info: lista de (etiqueta, valor), ej. [("Período", "01/10/2026 - 31/10/2026")]
# columnas: encabezados de la tabla;  filas: lista de listas
def crear_excel(titulo, info, columnas, filas):
    libro = Workbook()
    hoja = libro.active
    hoja.title = titulo[:31]

    hoja.cell(row=1, column=1, value=titulo).font = Font(size=14, bold=True, color=AZUL)
    renglon = 2
    for etiqueta, valor in info:
        hoja.cell(row=renglon, column=1, value=etiqueta + ":").font = Font(bold=True)
        hoja.cell(row=renglon, column=2, value=valor).alignment = Alignment(horizontal="left")
        renglon += 1
    renglon += 1

    relleno = PatternFill("solid", fgColor=AZUL)
    for i, nombre in enumerate(columnas, start=1):
        celda = hoja.cell(row=renglon, column=i, value=nombre)
        celda.font = Font(bold=True, color="FFFFFF")
        celda.fill = relleno
        celda.alignment = Alignment(horizontal="center")
    inicio_tabla = renglon

    for fila in filas:
        renglon += 1
        for i, valor in enumerate(fila, start=1):
            hoja.cell(row=renglon, column=i, value=valor).alignment = Alignment(horizontal="left")

    # Las multas con formato de pesos
    for i, nombre in enumerate(columnas, start=1):
        if nombre.startswith("Multa"):
            for r in range(inicio_tabla + 1, renglon + 1):
                hoja.cell(row=r, column=i).number_format = '"$"#,##0.00'

    # Ancho de columnas según el texto más largo (incluye las etiquetas de arriba)
    for i, nombre in enumerate(columnas, start=1):
        textos = [str(nombre)] + [str(f[i - 1]) for f in filas]
        if i == 1:
            textos += [e + ":" for e, v in info]
        if i == 2:
            textos += [str(v) for e, v in info]
        largo = max(len(t) for t in textos)
        hoja.column_dimensions[get_column_letter(i)].width = min(max(largo + 2, 8), 60)
    hoja.freeze_panes = hoja.cell(row=inicio_tabla + 1, column=1)

    salida = io.BytesIO()
    libro.save(salida)
    salida.seek(0)
    return salida


# ===================== WORD =====================

def _sombrear(celda, color):
    propiedades = celda._tc.get_or_add_tcPr()
    sombra = OxmlElement("w:shd")
    sombra.set(qn("w:val"), "clear")
    sombra.set(qn("w:color"), "auto")
    sombra.set(qn("w:fill"), color)
    propiedades.append(sombra)


def crear_word(titulo, info, columnas, filas, horizontal=True):
    doc = Document()
    seccion = doc.sections[0]
    if horizontal:   # hoja horizontal para que quepan las columnas
        seccion.orientation = WD_ORIENT.LANDSCAPE
        seccion.page_width, seccion.page_height = seccion.page_height, seccion.page_width
    for margen in ("left_margin", "right_margin", "top_margin", "bottom_margin"):
        setattr(seccion, margen, Cm(1.8))

    estilo = doc.styles["Normal"]
    estilo.font.name = "Calibri"
    estilo.font.size = Pt(10)

    encabezado = doc.add_paragraph()
    texto = encabezado.add_run("Biblioteca UTNG")
    texto.font.size = Pt(10)
    texto.font.color.rgb = RGBColor(0x55, 0x55, 0x55)

    t = doc.add_paragraph().add_run(titulo)
    t.bold = True
    t.font.size = Pt(16)
    t.font.color.rgb = RGBColor(0x25, 0x3C, 0x55)

    for etiqueta, valor in info:
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(0)
        p.add_run(etiqueta + ": ").bold = True
        p.add_run(str(valor))
    doc.add_paragraph()

    if not filas:
        doc.add_paragraph("No hay registros.")
    else:
        tabla = doc.add_table(rows=1, cols=len(columnas))
        tabla.style = "Table Grid"
        for i, nombre in enumerate(columnas):
            celda = tabla.rows[0].cells[i]
            celda.text = ""
            run = celda.paragraphs[0].add_run(nombre)
            run.bold = True
            run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
            _sombrear(celda, AZUL)
        for fila in filas:
            celdas = tabla.add_row().cells
            for i, valor in enumerate(fila):
                celdas[i].text = str(valor)

    salida = io.BytesIO()
    doc.save(salida)
    salida.seek(0)
    return salida


# ===================== IMPORTAR =====================

# Quita acentos y espacios para comparar encabezados ("N° Adquisición" -> "nadquisicion")
def normalizar(texto):
    texto = unicodedata.normalize("NFD", str(texto or "")).encode("ascii", "ignore").decode()
    return "".join(c for c in texto.lower() if c.isalnum())


# Lee la primera tabla de un archivo .xlsx, .csv o .docx.
# Regresa (encabezados, filas) con todo como texto.
def leer_tabla(nombre_archivo, contenido):
    nombre = nombre_archivo.lower()

    if nombre.endswith(".xlsx"):
        hoja = load_workbook(io.BytesIO(contenido), data_only=True).active
        filas = [["" if v is None else str(v).strip() for v in fila] for fila in hoja.iter_rows(values_only=True)]
    elif nombre.endswith(".csv"):
        texto = contenido.decode("utf-8-sig", errors="replace")
        separador = ";" if texto.count(";") > texto.count(",") else ","
        filas = [[v.strip() for v in fila] for fila in csv.reader(io.StringIO(texto), delimiter=separador)]
    elif nombre.endswith(".docx"):
        doc = Document(io.BytesIO(contenido))
        if not doc.tables:
            raise ValueError("El documento de Word no tiene ninguna tabla.")
        filas = [[c.text.strip() for c in fila.cells] for fila in doc.tables[0].rows]
    else:
        raise ValueError("Formato no válido. Usa un archivo .xlsx, .csv o .docx.")

    filas = [f for f in filas if any(v != "" for v in f)]   # sin renglones vacíos
    # El encabezado es el primer renglón que tenga la columna "Título"
    for i, fila in enumerate(filas):
        if "titulo" in [normalizar(v) for v in fila]:
            return fila, filas[i + 1:]
    raise ValueError("No se encontró el renglón de encabezados (debe tener una columna \"Título\").")
