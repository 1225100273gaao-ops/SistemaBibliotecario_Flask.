# Sistema Bibliotecario UTNG - versión web con Flask + SQL Server
# Para correrla:  python app.py   y abrir  http://127.0.0.1:5000

import datetime
import os
import re
from flask import Flask, render_template, request, jsonify, session, send_file
from conexion import conectar
from exportar import crear_excel, crear_word, leer_tabla, normalizar

app = Flask(__name__)
# Clave para firmar la cookie de sesión. En un servidor real ponla en la variable de entorno CLAVE_SECRETA.
app.secret_key = os.environ.get("CLAVE_SECRETA", "utng-biblioteca-cambia-esta-clave")

TIPOS_ARCHIVO = {
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
}


# ===================== PROTECCIÓN DE LA API =====================
# Todo /api/... necesita sesión iniciada, excepto el login y la consulta del catálogo
# (la Consulta pública lee GET /api/libros sin iniciar sesión).
@app.before_request
def revisar_sesion():
    ruta = request.path
    if not ruta.startswith("/api/"):
        return None
    if ruta in ("/api/login", "/api/sesion", "/api/logout"):
        return None
    if ruta == "/api/libros" and request.method == "GET":
        return None
    if "admin_id" not in session:
        return jsonify({"ok": False, "mensaje": "Tu sesión terminó. Vuelve a iniciar sesión."}), 401
    return None


# ===================== AYUDAS =====================

# Fecha de SQL Server -> "dd/mm/aaaa".
# El driver {SQL Server} a veces regresa las columnas DATE como texto "aaaa-mm-dd".
def fecha_texto(valor):
    if valor is None:
        return ""
    if isinstance(valor, str):
        valor = datetime.datetime.strptime(valor[:10], "%Y-%m-%d")
    return valor.strftime("%d/%m/%Y")


def dinero(valor):
    return float(valor or 0)


# Saca el texto del error que manda SQL Server (RAISERROR de triggers y procedimientos).
# pyodbc lo entrega así: "('42000', '[42000] [Microsoft][ODBC SQL Server Driver][SQL Server]Mensaje (50000) ...')"
def mensaje_sql(error):
    texto = str(error.args[1]) if len(error.args) > 1 else str(error)
    if "[SQL Server]" in texto:
        texto = texto.split("[SQL Server]")[1]
    return texto.split(" (50000)")[0].split(" (3609)")[0].strip()


# Convierte una fila de la vista vw_Prestamos a diccionario
def fila_a_prestamo(f):
    return {
        "id": f.Id,
        "libros": f.Libros or "",
        "totalLibros": f.TotalLibros,
        "usuario": f.Usuario,
        "rol": f.Rol,
        "prestamo": fecha_texto(f.FechaPrestamo),
        "vence": fecha_texto(f.FechaVence),
        "devuelto": fecha_texto(f.FechaDevolucion),
        "estado": f.Estado,
        "retraso": f.DiasRetraso,
        "multa": dinero(f.Multa),
        "pagada": bool(f.MultaPagada)
    }


# ===================== PÁGINA PRINCIPAL =====================

@app.route("/")
def index():
    return render_template("index.html")


# ===================== INICIO DE SESIÓN =====================

@app.route("/api/login", methods=["POST"])
def login():
    datos = request.get_json()
    con = conectar()
    cursor = con.cursor()
    cursor.execute("SELECT Id, Nombre FROM Administradores WHERE Correo = ? AND Contrasena = ?",
                   datos["correo"], datos["password"])
    fila = cursor.fetchone()
    con.close()

    if fila is None:
        return jsonify({"ok": False})
    session["admin_id"] = fila[0]
    session["admin_nombre"] = fila[1]
    return jsonify({"ok": True, "id": fila[0], "nombre": fila[1]})


# ¿Hay alguien con sesión iniciada? (se revisa al abrir la página)
@app.route("/api/sesion", methods=["GET"])
def ver_sesion():
    if "admin_id" not in session:
        return jsonify({"ok": False})
    return jsonify({"ok": True, "id": session["admin_id"], "nombre": session["admin_nombre"]})


@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"ok": True})


# ===================== INICIO (tarjetas) =====================

@app.route("/api/resumen", methods=["GET"])
def resumen():
    con = conectar()
    cursor = con.cursor()
    cursor.execute("SELECT MaterialesDisponibles, PrestamosActivos, DevolucionesVencidas FROM vw_ResumenInicio")
    f = cursor.fetchone()
    con.close()
    return jsonify({"disponibles": f[0], "activos": f[1], "vencidas": f[2]})


# ===================== LIBROS =====================

# Convierte una fila de la tabla Libros al formato que usa libros.js
def fila_a_libro(fila):
    return {
        "id": fila[0],
        "adquisicion": fila[1],
        "titulo": fila[2],
        "autor": fila[3],
        "editorial": fila[4],
        "isbn": fila[5],
        "clasificacion": fila[6],
        "anio": str(fila[7]),
        "ubicacion": fila[8],
        "disponible": "Sí" if fila[9] else "No"
    }


# Lista de todos los libros
@app.route("/api/libros", methods=["GET"])
def listar_libros():
    con = conectar()
    cursor = con.cursor()
    cursor.execute("SELECT Id, Adquisicion, Titulo, Autor, Editorial, ISBN, "
                   "Clasificacion, Anio, Ubicacion, Disponible FROM Libros ORDER BY Id")
    libros = []
    for fila in cursor.fetchall():
        libros.append(fila_a_libro(fila))
    con.close()
    return jsonify(libros)


# Agregar un libro nuevo
@app.route("/api/libros", methods=["POST"])
def agregar_libro():
    l = request.get_json()
    con = conectar()
    try:
        cursor = con.cursor()
        cursor.execute("INSERT INTO Libros (Adquisicion, Titulo, Autor, Editorial, ISBN, "
                       "Clasificacion, Anio, Ubicacion, Disponible) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                       l["adquisicion"], l["titulo"], l["autor"], l["editorial"], l["isbn"],
                       l["clasificacion"], int(l["anio"]), l["ubicacion"], l["disponible"] == "Sí")
        con.commit()
        return jsonify({"ok": True})
    except Exception:
        return jsonify({"ok": False, "mensaje": "No se pudo guardar. Revisa que el N° de adquisición no esté repetido."})
    finally:
        con.close()   # la conexión se cierra siempre, aunque haya error


# Editar un libro
@app.route("/api/libros/<int:id>", methods=["PUT"])
def editar_libro(id):
    l = request.get_json()
    con = conectar()
    try:
        cursor = con.cursor()
        cursor.execute("UPDATE Libros SET Adquisicion = ?, Titulo = ?, Autor = ?, Editorial = ?, ISBN = ?, "
                       "Clasificacion = ?, Anio = ?, Ubicacion = ?, Disponible = ? WHERE Id = ?",
                       l["adquisicion"], l["titulo"], l["autor"], l["editorial"], l["isbn"],
                       l["clasificacion"], int(l["anio"]), l["ubicacion"], l["disponible"] == "Sí", id)
        con.commit()
        return jsonify({"ok": True})
    except Exception:
        return jsonify({"ok": False, "mensaje": "No se pudo guardar. Revisa que el N° de adquisición no esté repetido."})
    finally:
        con.close()   # la conexión se cierra siempre, aunque haya error


# Eliminar un libro
@app.route("/api/libros/<int:id>", methods=["DELETE"])
def eliminar_libro(id):
    con = conectar()
    try:
        cursor = con.cursor()
        cursor.execute("DELETE FROM Libros WHERE Id = ?", id)
        con.commit()
        return jsonify({"ok": True})
    except Exception:
        return jsonify({"ok": False, "mensaje": "No se puede eliminar: este libro aparece en un préstamo."})
    finally:
        con.close()   # la conexión se cierra siempre, aunque haya error


# Columnas del catálogo al exportar. Al importar se esperan las mismas.
COLUMNAS_CATALOGO = ["N° Adquisición", "Título", "Autor", "Editorial", "ISBN",
                     "Clasificación", "Año", "Ubicación", "Disponible"]


def hoy_texto():
    return datetime.datetime.now().strftime("%d/%m/%Y %H:%M")


def mandar_archivo(salida, formato, nombre):
    return send_file(salida, mimetype=TIPOS_ARCHIVO[formato], as_attachment=True,
                     download_name=nombre + "_" + datetime.date.today().strftime("%Y-%m-%d") + "." + formato)


# Exportar catálogo:  /api/libros/exportar?formato=xlsx   (o docx)
@app.route("/api/libros/exportar", methods=["GET"])
def exportar_catalogo():
    formato = request.args.get("formato", "xlsx")
    if formato not in TIPOS_ARCHIVO:
        return jsonify({"ok": False, "mensaje": "Formato no válido."})
    con = conectar()
    cursor = con.cursor()
    cursor.execute("SELECT Adquisicion, Titulo, Autor, Editorial, ISBN, Clasificacion, Anio, Ubicacion, Disponible "
                   "FROM Libros ORDER BY Titulo, Adquisicion")
    filas = [[f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[7], "Sí" if f[8] else "No"] for f in cursor.fetchall()]
    con.close()

    info = [("Total de ejemplares", len(filas)),
            ("Disponibles", sum(1 for f in filas if f[8] == "Sí")),
            ("Generado", hoy_texto()),
            ("Por", session.get("admin_nombre", ""))]
    if formato == "xlsx":
        salida = crear_excel("Catálogo de materiales", info, COLUMNAS_CATALOGO, filas)
    else:
        salida = crear_word("Catálogo de materiales", info, COLUMNAS_CATALOGO, filas)
    return mandar_archivo(salida, formato, "catalogo_biblioteca")


# Importar catálogo desde un archivo .xlsx, .csv o .docx (primera tabla).
# Los encabezados deben ser los mismos que los del archivo exportado.
@app.route("/api/libros/importar", methods=["POST"])
def importar_catalogo():
    archivo = request.files.get("archivo")
    if archivo is None or archivo.filename == "":
        return jsonify({"ok": False, "mensaje": "Selecciona un archivo."})
    try:
        encabezados, filas = leer_tabla(archivo.filename, archivo.read())
    except Exception as e:
        return jsonify({"ok": False, "mensaje": "No se pudo leer el archivo: " + str(e)})

    # ¿En qué columna está cada dato?
    claves = {"adquisicion": "adquisicion", "titulo": "titulo", "autor": "autor", "editorial": "editorial",
              "isbn": "isbn", "clasificacion": "clasificacion", "ano": "anio", "anio": "anio",
              "ubicacion": "ubicacion", "disponib": "disponible"}
    posicion = {}
    for i, nombre in enumerate(encabezados):
        n = normalizar(nombre)
        for clave, campo in claves.items():
            if clave in n and campo not in posicion:
                posicion[campo] = i
    faltan = [c for c in ["adquisicion", "titulo", "autor", "editorial", "isbn", "clasificacion", "anio", "ubicacion"]
              if c not in posicion]
    if faltan:
        return jsonify({"ok": False, "mensaje": "Al archivo le faltan columnas: " + ", ".join(faltan) +
                        ". Usa los mismos encabezados que el archivo exportado."})

    def valor(fila, campo):
        i = posicion.get(campo)
        if i is None or i >= len(fila):
            return ""
        texto = str(fila[i]).strip()
        return texto[:-2] if texto.endswith(".0") else texto   # Excel guarda 2009 como 2009.0

    con = conectar()
    try:
        cursor = con.cursor()
        cursor.execute("SELECT Adquisicion FROM Libros")
        existentes = set(f[0].strip().upper() for f in cursor.fetchall())
        agregados, omitidos, errores = 0, 0, []

        for numero, fila in enumerate(filas, start=1):
            libro = {c: valor(fila, c) for c in posicion}
            if all(libro[c] == "" for c in libro):
                continue
            # Cómo se nombra el renglón en los mensajes de error
            cual = "Libro %d de la tabla" % numero + (" (" + libro["adquisicion"] + ")" if libro["adquisicion"] else "")
            if any(libro[c] == "" for c in ["adquisicion", "titulo", "autor", "editorial", "isbn",
                                            "clasificacion", "anio", "ubicacion"]):
                errores.append(cual + ": faltan datos.")
                continue
            if not (libro["anio"].isdigit() and len(libro["anio"]) == 4):
                errores.append(cual + ": el año \"" + libro["anio"] + "\" no es válido.")
                continue
            if libro["adquisicion"].upper() in existentes:
                omitidos += 1   # ya está en el catálogo
                continue
            disponible = normalizar(libro.get("disponible", "")) not in ("no", "0", "false", "falso")
            cursor.execute("INSERT INTO Libros (Adquisicion, Titulo, Autor, Editorial, ISBN, "
                           "Clasificacion, Anio, Ubicacion, Disponible) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                           libro["adquisicion"], libro["titulo"], libro["autor"], libro["editorial"],
                           libro["isbn"], libro["clasificacion"], int(libro["anio"]), libro["ubicacion"], disponible)
            existentes.add(libro["adquisicion"].upper())
            agregados += 1

        con.commit()
        return jsonify({"ok": True, "agregados": agregados, "omitidos": omitidos, "errores": errores[:15]})
    except Exception as e:
        con.rollback()
        return jsonify({"ok": False, "mensaje": "No se pudo importar: " + mensaje_sql(e)})
    finally:
        con.close()


# ===================== ROLES =====================

# Reglas de préstamo de cada rol (se muestran en "Nuevo préstamo")
@app.route("/api/roles", methods=["GET"])
def listar_roles():
    con = conectar()
    cursor = con.cursor()
    cursor.execute("SELECT Id, Nombre, PuedePedir, DiasPrestamo, MaxLibros, MultaPorDia FROM Roles ORDER BY Id")
    roles = []
    for f in cursor.fetchall():
        roles.append({"id": f[0], "nombre": f[1], "puedePedir": bool(f[2]),
                      "dias": f[3], "maxLibros": f[4], "multaPorDia": dinero(f[5])})
    con.close()
    return jsonify(roles)


# ===================== USUARIOS =====================

@app.route("/api/usuarios", methods=["GET"])
def listar_usuarios():
    con = conectar()
    cursor = con.cursor()
    cursor.execute("SELECT u.Id, u.Nombre, u.Apellido, u.Telefono, u.Correo, r.Nombre "
                   "FROM Usuarios u JOIN Roles r ON r.Id = u.IdRol ORDER BY u.Id")
    usuarios = []
    for f in cursor.fetchall():
        usuarios.append({"id": f[0], "nombre": f[1], "apellido": f[2],
                         "telefono": f[3] or "", "correo": f[4] or "", "rol": f[5]})
    con.close()
    return jsonify(usuarios)


# ---------- Validación de datos de usuario ----------

ROLES_VALIDOS = ["Administrador", "Docente", "Alumno", "Alumno en Estadía"]
ROLES_CON_PRESTAMO = ["Docente", "Alumno", "Alumno en Estadía"]

# Solo letras (con acentos, ñ y ü), espacios, apóstrofo, punto y guion. Ej. "María José", "O'Neil", "Pérez-Gil"
PATRON_NOMBRE = re.compile(r"^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+([ '.\-][A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)*\.?$")
# usuario@dominio.ext
PATRON_CORREO = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,}$")


def texto_limpio(valor):
    # Quita espacios al inicio y al final, y deja un solo espacio entre palabras
    return " ".join(str(valor or "").split())


# Revisa y limpia los datos de un usuario.
#   u: diccionario con rol, nombre, apellido, telefono, correo, contrasena
#   es_nuevo: True al agregar (la contraseña del administrador es obligatoria)
#   roles_permitidos: roles que se aceptan (en "Nuevo préstamo" no se acepta Administrador)
# Regresa (datos_limpios, lista_de_errores). Si la lista está vacía, los datos son correctos.
def validar_usuario(u, es_nuevo, roles_permitidos=None):
    roles_permitidos = roles_permitidos or ROLES_VALIDOS
    errores = []

    rol = texto_limpio(u.get("rol"))
    nombre = texto_limpio(u.get("nombre"))
    apellido = texto_limpio(u.get("apellido"))
    telefono = str(u.get("telefono") or "").strip()
    correo = str(u.get("correo") or "").strip().lower()
    contrasena = str(u.get("contrasena") or "")

    # Las reglas de administrador solo aplican si ese rol está permitido aquí
    es_admin = rol == "Administrador" and rol in roles_permitidos

    # Rol
    if rol == "":
        errores.append("Selecciona un rol.")
    elif rol not in roles_permitidos:
        errores.append("El rol \"" + rol + "\" no es válido.")

    # Nombre y apellido: obligatorios, sin números ni símbolos, con largo razonable
    for etiqueta, valor, maximo in (("nombre", nombre, 60), ("apellido", apellido, 80)):
        if valor == "":
            errores.append("El " + etiqueta + " es obligatorio.")
        elif len(valor) < 2:
            errores.append("El " + etiqueta + " debe tener al menos 2 letras.")
        elif len(valor) > maximo:
            errores.append("El " + etiqueta + " no puede tener más de " + str(maximo) + " caracteres.")
        elif not PATRON_NOMBRE.match(valor):
            errores.append("El " + etiqueta + " solo puede tener letras y espacios (sin números ni símbolos).")

    # Teléfono: solo números y exactamente 10 dígitos.
    # Se aceptan espacios, guiones y paréntesis al escribirlo, pero se guardan solo los dígitos.
    telefono_digitos = re.sub(r"[\s\-()]", "", telefono)
    if telefono == "":
        if rol in ROLES_CON_PRESTAMO:
            errores.append("El teléfono es obligatorio.")
    elif not telefono_digitos.isdigit():
        errores.append("El teléfono solo puede tener números (sin letras ni símbolos).")
    elif len(telefono_digitos) != 10:
        errores.append("El teléfono debe tener exactamente 10 dígitos (escribiste " +
                       str(len(telefono_digitos)) + ").")

    # Correo: formato válido; obligatorio para administradores (lo usan para iniciar sesión)
    if correo == "":
        if es_admin:
            errores.append("Un administrador necesita correo para iniciar sesión.")
    elif len(correo) > 120:
        errores.append("El correo no puede tener más de 120 caracteres.")
    elif not PATRON_CORREO.match(correo):
        errores.append("El correo no tiene un formato válido (ejemplo: nombre@utng.edu.mx).")

    # Contraseña: solo cuenta para administradores
    if es_admin:
        if contrasena == "":
            if es_nuevo:
                errores.append("Un administrador necesita contraseña.")
        elif len(contrasena) < 4:
            errores.append("La contraseña debe tener al menos 4 caracteres.")
        elif len(contrasena) > 100:
            errores.append("La contraseña no puede tener más de 100 caracteres.")
        elif contrasena != contrasena.strip():
            errores.append("La contraseña no puede empezar ni terminar con espacios.")
    else:
        contrasena = ""   # docentes y alumnos no inician sesión

    datos = {"rol": rol, "nombre": nombre, "apellido": apellido,
             "telefono": telefono_digitos or None, "correo": correo or None,
             "contrasena": contrasena or None}
    return datos, errores


# ¿El correo ya lo tiene otro usuario?  (id_actual: el usuario que se está editando)
def correo_repetido(cursor, correo, id_actual=None):
    if not correo:
        return False
    cursor.execute("SELECT COUNT(*) FROM Usuarios WHERE Correo = ? AND Id <> ?", correo, id_actual or 0)
    return cursor.fetchone()[0] > 0


# El teléfono es el identificador de la persona: no se puede repetir
def telefono_repetido(cursor, telefono, id_actual=None):
    if not telefono:
        return False
    cursor.execute("SELECT COUNT(*) FROM Usuarios WHERE Telefono = ? AND Id <> ?", telefono, id_actual or 0)
    return cursor.fetchone()[0] > 0


def solo_digitos(texto):
    return re.sub(r"\D", "", str(texto or ""))


# Busca a una persona por su teléfono (lo usa "Nuevo préstamo" para autocompletar)
#   /api/usuarios/buscar?telefono=4621234567
@app.route("/api/usuarios/buscar", methods=["GET"])
def buscar_usuario_por_telefono():
    telefono = solo_digitos(request.args.get("telefono"))
    if len(telefono) != 10:
        return jsonify({"ok": False, "mensaje": "El teléfono debe tener exactamente 10 dígitos."})
    con = conectar()
    cursor = con.cursor()
    cursor.execute("SELECT u.Id, u.Nombre, u.Apellido, u.Telefono, u.Correo, r.Nombre, r.PuedePedir "
                   "FROM Usuarios u JOIN Roles r ON r.Id = u.IdRol WHERE u.Telefono = ?", telefono)
    f = cursor.fetchone()
    if f is None:
        con.close()
        return jsonify({"ok": True, "encontrado": False})
    cursor.execute("SELECT COUNT(*) FROM vw_Adeudos WHERE IdUsuario = ?", f[0])
    adeudos = cursor.fetchone()[0]
    con.close()
    return jsonify({"ok": True, "encontrado": True, "adeudos": adeudos, "puedePedir": bool(f[6]),
                    "usuario": {"id": f[0], "nombre": f[1], "apellido": f[2], "telefono": f[3] or "",
                                "correo": f[4] or "", "rol": f[5]}})


def respuesta_errores(errores):
    return jsonify({"ok": False, "mensaje": "Revisa los datos:\n- " + "\n- ".join(errores)})


@app.route("/api/usuarios", methods=["POST"])
def agregar_usuario():
    u, errores = validar_usuario(request.get_json() or {}, True)
    if errores:
        return respuesta_errores(errores)
    con = conectar()
    try:
        cursor = con.cursor()
        if correo_repetido(cursor, u["correo"]):
            return respuesta_errores(["El correo " + u["correo"] + " ya está registrado con otro usuario."])
        if telefono_repetido(cursor, u["telefono"]):
            return respuesta_errores(["El teléfono " + u["telefono"] + " ya está registrado con otro usuario."])
        cursor.execute("INSERT INTO Usuarios (IdRol, Nombre, Apellido, Telefono, Correo, Contrasena) "
                       "SELECT Id, ?, ?, ?, ?, ? FROM Roles WHERE Nombre = ?",
                       u["nombre"], u["apellido"], u["telefono"], u["correo"], u["contrasena"], u["rol"])
        con.commit()
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"ok": False, "mensaje": "No se pudo guardar el usuario: " + mensaje_sql(e)})
    finally:
        con.close()


@app.route("/api/usuarios/<int:id>", methods=["PUT"])
def editar_usuario(id):
    u, errores = validar_usuario(request.get_json() or {}, False)
    if errores:
        return respuesta_errores(errores)
    if id == session.get("admin_id") and u["rol"] != "Administrador":
        return respuesta_errores(["No puedes quitarte el rol de Administrador mientras tienes la sesión iniciada."])
    con = conectar()
    try:
        cursor = con.cursor()
        cursor.execute("SELECT COUNT(*) FROM Usuarios WHERE Id = ?", id)
        if cursor.fetchone()[0] == 0:
            return jsonify({"ok": False, "mensaje": "El usuario ya no existe."})
        if correo_repetido(cursor, u["correo"], id):
            return respuesta_errores(["El correo " + u["correo"] + " ya está registrado con otro usuario."])
        if telefono_repetido(cursor, u["telefono"], id):
            return respuesta_errores(["El teléfono " + u["telefono"] + " ya está registrado con otro usuario."])

        cursor.execute("UPDATE Usuarios SET IdRol = (SELECT Id FROM Roles WHERE Nombre = ?), "
                       "Nombre = ?, Apellido = ?, Telefono = ?, Correo = ? WHERE Id = ?",
                       u["rol"], u["nombre"], u["apellido"], u["telefono"], u["correo"], id)
        if u["rol"] == "Administrador":
            # La contraseña solo se cambia si se escribió una nueva
            if u["contrasena"]:
                cursor.execute("UPDATE Usuarios SET Contrasena = ? WHERE Id = ?", u["contrasena"], id)
            # Un administrador no se puede quedar sin contraseña
            cursor.execute("SELECT COUNT(*) FROM Usuarios WHERE Id = ? AND Contrasena IS NULL", id)
            if cursor.fetchone()[0] > 0:
                con.rollback()
                return respuesta_errores(["Escribe una contraseña para este administrador."])
        else:
            # Si deja de ser administrador ya no necesita contraseña
            cursor.execute("UPDATE Usuarios SET Contrasena = NULL WHERE Id = ?", id)
        con.commit()
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"ok": False, "mensaje": "No se pudo guardar el usuario: " + mensaje_sql(e)})
    finally:
        con.close()


@app.route("/api/usuarios/<int:id>", methods=["DELETE"])
def eliminar_usuario(id):
    if id == session.get("admin_id"):
        return jsonify({"ok": False, "mensaje": "No puedes eliminar tu propio usuario mientras tienes la sesión iniciada."})
    con = conectar()
    try:
        cursor = con.cursor()
        cursor.execute("DELETE FROM Usuarios WHERE Id = ?", id)
        con.commit()
        return jsonify({"ok": True})
    except Exception:
        return jsonify({"ok": False, "mensaje": "No se puede eliminar: este usuario tiene préstamos registrados."})
    finally:
        con.close()


# ===================== PRÉSTAMOS =====================

@app.route("/api/prestamos", methods=["GET"])
def listar_prestamos():
    con = conectar()
    cursor = con.cursor()
    cursor.execute("SELECT * FROM vw_Prestamos ORDER BY Id DESC")
    prestamos = [fila_a_prestamo(f) for f in cursor.fetchall()]
    con.close()
    return jsonify(prestamos)


# Detalle de un préstamo con sus libros
@app.route("/api/prestamos/<int:id>", methods=["GET"])
def detalle_prestamo(id):
    con = conectar()
    cursor = con.cursor()
    cursor.execute("SELECT * FROM vw_Prestamos WHERE Id = ?", id)
    f = cursor.fetchone()
    if f is None:
        con.close()
        return jsonify({"ok": False, "mensaje": "El préstamo no existe."})
    prestamo = fila_a_prestamo(f)
    cursor.execute("SELECT l.Titulo, l.Adquisicion, d.Cantidad FROM DetallePrestamo d "
                   "JOIN Libros l ON l.Id = d.IdLibro WHERE d.IdPrestamo = ? ORDER BY l.Id", id)
    prestamo["detalle"] = [{"titulo": r[0], "adquisicion": r[1], "cantidad": r[2]} for r in cursor.fetchall()]
    con.close()
    prestamo["ok"] = True
    return jsonify(prestamo)


# Registrar un préstamo nuevo.
# Recibe: { usuario: {telefono, nombre, apellido, correo, rol}, libros: [ids] }
# La persona se identifica por su teléfono.
# El administrador que lo registra se toma de la sesión.
@app.route("/api/prestamos", methods=["POST"])
def registrar_prestamo():
    datos = request.get_json() or {}
    libros = datos.get("libros", [])
    persona = datos.get("usuario") or {}
    telefono = solo_digitos(persona.get("telefono"))

    errores = []
    if str(persona.get("telefono") or "").strip() == "":
        errores.append("Escribe el teléfono de la persona.")
    elif not re.fullmatch(r"[\d\s\-()]+", str(persona.get("telefono"))):
        errores.append("El teléfono solo puede tener números (sin letras ni símbolos).")
    elif len(telefono) != 10:
        errores.append("El teléfono debe tener exactamente 10 dígitos (escribiste " + str(len(telefono)) + ").")
    if len(libros) == 0:
        errores.append("Agrega al menos un libro.")
    if errores:
        return respuesta_errores(errores)

    con = conectar()
    try:
        cursor = con.cursor()

        # 1. Buscar a la persona por su teléfono.
        #    Si ya existe se usan sus datos guardados; si no, se valida y se da de alta.
        cursor.execute("SELECT Id FROM Usuarios WHERE Telefono = ?", telefono)
        fila = cursor.fetchone()
        if fila is not None:
            id_usuario = fila[0]
        else:
            u, errores = validar_usuario(persona, True, ROLES_CON_PRESTAMO)
            if not errores and correo_repetido(cursor, u["correo"]):
                errores.append("El correo " + u["correo"] + " ya está registrado con otro usuario "
                               "(con otro teléfono).")
            if errores:
                return respuesta_errores(errores)
            cursor.execute("INSERT INTO Usuarios (IdRol, Nombre, Apellido, Telefono, Correo) "
                           "OUTPUT INSERTED.Id "
                           "SELECT Id, ?, ?, ?, ? FROM Roles WHERE Nombre = ?",
                           u["nombre"], u["apellido"], u["telefono"], u["correo"], u["rol"])
            id_usuario = cursor.fetchone()[0]

        # 2. Crear el préstamo (el procedimiento calcula la fecha de vencimiento y revisa adeudos)
        cursor.execute("SET NOCOUNT ON; DECLARE @id INT; "
                       "EXEC sp_CrearPrestamo @IdUsuario = ?, @IdAdministrador = ?, @IdPrestamo = @id OUTPUT; "
                       "SELECT @id;", id_usuario, session.get("admin_id"))
        id_prestamo = cursor.fetchone()[0]

        # 3. Agregar los libros (el trigger revisa disponibilidad y máximo de libros)
        for id_libro in libros:
            cursor.execute("INSERT INTO DetallePrestamo (IdPrestamo, IdLibro) VALUES (?, ?)",
                           id_prestamo, int(id_libro))

        con.commit()
        return jsonify({"ok": True, "id": id_prestamo})
    except Exception as e:
        try:
            con.rollback()
        except Exception:
            pass
        return jsonify({"ok": False, "mensaje": "No se pudo registrar el préstamo: " + mensaje_sql(e)})
    finally:
        con.close()


# Registrar la devolución (el procedimiento calcula retraso y multa)
@app.route("/api/prestamos/<int:id>/devolucion", methods=["POST"])
def registrar_devolucion(id):
    datos = request.get_json()
    con = conectar()
    try:
        cursor = con.cursor()
        cursor.execute("EXEC sp_RegistrarDevolucion @IdPrestamo = ?, @EstadoLibro = ?, "
                       "@Observaciones = ?, @IdAdministrador = ?",
                       id, datos.get("estado", "Buen estado"),
                       datos.get("observaciones") or None, session.get("admin_id"))
        con.commit()
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"ok": False, "mensaje": "No se pudo registrar la devolución: " + mensaje_sql(e)})
    finally:
        con.close()


# Préstamos vencidos y multas sin pagar
@app.route("/api/adeudos", methods=["GET"])
def listar_adeudos():
    con = conectar()
    cursor = con.cursor()
    cursor.execute("SELECT Id, Libros, Usuario, Rol, FechaVencia, DiasRetraso, Estado, Multa "
                   "FROM vw_Adeudos ORDER BY FechaVencia")
    adeudos = []
    for f in cursor.fetchall():
        adeudos.append({"id": f[0], "libros": f[1] or "", "usuario": f[2], "rol": f[3],
                        "vence": fecha_texto(f[4]), "retraso": f[5], "estado": f[6], "multa": dinero(f[7])})
    con.close()
    return jsonify(adeudos)


# Botón "Marcar pagada"
@app.route("/api/prestamos/<int:id>/pagar", methods=["POST"])
def marcar_pagada(id):
    con = conectar()
    try:
        cursor = con.cursor()
        cursor.execute("EXEC sp_MarcarMultaPagada @IdPrestamo = ?", id)
        con.commit()
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"ok": False, "mensaje": "No se pudo marcar como pagada: " + mensaje_sql(e)})
    finally:
        con.close()


# ===================== REPORTES =====================

# Consulta los datos de un reporte.
#   tipo: prestamos, devoluciones o adeudos
#   desde / hasta: aaaa-mm-dd (opcionales)
#   estado: Activo, Vencido o Devuelto (opcional, solo préstamos)
#   texto: busca en libros y usuario (opcional)
def datos_reporte(tipo, desde=None, hasta=None, estado=None, texto=None):
    if tipo == "prestamos":
        consulta = "SELECT * FROM vw_Prestamos WHERE 1 = 1"
        campo = "FechaPrestamo"
        orden = "FechaPrestamo, Id"
    elif tipo == "devoluciones":
        consulta = ("SELECT vp.*, dv.EstadoLibro, dv.Observaciones FROM vw_Prestamos vp "
                    "JOIN Devoluciones dv ON dv.IdPrestamo = vp.Id WHERE 1 = 1")
        campo = "vp.FechaDevolucion"
        orden = "vp.FechaDevolucion, vp.Id"
    elif tipo == "adeudos":
        consulta = ("SELECT * FROM vw_Prestamos WHERE MultaPagada = 0 "
                    "AND (Estado = 'Vencido' OR (Estado = 'Devuelto' AND Multa > 0))")
        campo = "FechaVence"
        orden = "FechaVence, Id"
    else:
        return None

    parametros = []
    if desde:
        consulta += " AND " + campo + " >= ?"
        parametros.append(desde)
    if hasta:
        consulta += " AND " + campo + " <= ?"
        parametros.append(hasta)
    consulta += " ORDER BY " + orden

    con = conectar()
    cursor = con.cursor()
    cursor.execute(consulta, *parametros)
    filas = []
    for f in cursor.fetchall():
        p = fila_a_prestamo(f)
        if tipo == "devoluciones":
            p["estadoLibro"] = f.EstadoLibro
            p["observaciones"] = f.Observaciones or ""
        filas.append(p)
    con.close()

    if estado:
        filas = [p for p in filas if p["estado"] == estado]
    if texto:
        texto = texto.lower()
        filas = [p for p in filas if texto in (p["libros"] + " " + p["usuario"]).lower()]
    return filas


# /api/reportes/prestamos?desde=2026-10-01&hasta=2026-10-31&estado=Vencido&texto=ana
@app.route("/api/reportes/<tipo>", methods=["GET"])
def reporte(tipo):
    filas = datos_reporte(tipo, request.args.get("desde"), request.args.get("hasta"),
                          request.args.get("estado"), request.args.get("texto"))
    if filas is None:
        return jsonify([])
    return jsonify(filas)


# Columnas de cada reporte al exportar (las mismas que se ven en pantalla)
def columnas_reporte(tipo):
    if tipo == "prestamos":
        return (["Id", "Libros", "Usuario", "Rol", "Préstamo", "Vence", "Estado", "Multa"],
                lambda p: [p["id"], p["libros"], p["usuario"], p["rol"], p["prestamo"], p["vence"],
                           p["estado"], p["multa"]])
    if tipo == "devoluciones":
        return (["Id", "Libros", "Usuario", "Rol", "Préstamo", "Vencía", "Devuelto", "Retraso (días)",
                 "Multa", "Estado del libro", "Observaciones"],
                lambda p: [p["id"], p["libros"], p["usuario"], p["rol"], p["prestamo"], p["vence"],
                           p["devuelto"], p["retraso"], p["multa"], p["estadoLibro"], p["observaciones"]])
    return (["Id", "Libros", "Usuario", "Rol", "Vencía", "Retraso (días)", "Estado", "Multa"],
            lambda p: [p["id"], p["libros"], p["usuario"], p["rol"], p["vence"], p["retraso"],
                       p["estado"], p["multa"]])


def resumen_reporte(tipo, filas):
    usuarios_unicos = len(set(p["usuario"] for p in filas))
    multas = sum(p["multa"] for p in filas)
    if tipo == "prestamos":
        return [("Préstamos realizados", len(filas)), ("Usuarios únicos", usuarios_unicos),
                ("Materiales prestados", sum(p["totalLibros"] for p in filas)),
                ("Total de multas", "$%.2f" % multas)]
    if tipo == "devoluciones":
        return [("Devoluciones registradas", len(filas)), ("Usuarios únicos", usuarios_unicos),
                ("Con retraso", sum(1 for p in filas if p["retraso"] > 0)),
                ("Total de multas", "$%.2f" % multas)]
    return [("Adeudos registrados", len(filas)), ("Usuarios únicos", usuarios_unicos),
            ("Materiales sin devolver", sum(p["totalLibros"] for p in filas if p["estado"] == "Vencido")),
            ("Total por cobrar", "$%.2f" % multas)]


def fecha_corta(iso):   # "2026-10-01" -> "01/10/2026"
    return datetime.datetime.strptime(iso, "%Y-%m-%d").strftime("%d/%m/%Y")


# /api/reportes/prestamos/exportar?formato=xlsx&desde=...&hasta=...&estado=...&texto=...
@app.route("/api/reportes/<tipo>/exportar", methods=["GET"])
def exportar_reporte(tipo):
    formato = request.args.get("formato", "xlsx")
    desde, hasta = request.args.get("desde"), request.args.get("hasta")
    filas = datos_reporte(tipo, desde, hasta, request.args.get("estado"), request.args.get("texto"))
    if filas is None or formato not in TIPOS_ARCHIVO:
        return jsonify({"ok": False, "mensaje": "Reporte o formato no válido."})

    nombres = {"prestamos": "Préstamos", "devoluciones": "Devoluciones", "adeudos": "Adeudos"}
    if desde or hasta:
        periodo = (fecha_corta(desde) if desde else "Inicio") + " - " + (fecha_corta(hasta) if hasta else "Hoy")
    else:
        periodo = "Todo el historial"
    info = [("Período", periodo)]
    if request.args.get("estado"):
        info.append(("Estado", request.args.get("estado")))
    if request.args.get("texto"):
        info.append(("Búsqueda", request.args.get("texto")))
    info += [("Generado", hoy_texto()), ("Por", session.get("admin_nombre", ""))]
    info += resumen_reporte(tipo, filas)

    columnas, convertir = columnas_reporte(tipo)
    tabla = [convertir(p) for p in filas]
    titulo = "Reporte de " + nombres[tipo].lower()
    if formato == "xlsx":
        salida = crear_excel(titulo, info, columnas, tabla)
    else:
        # En Word la multa se ve mejor con signo de pesos
        i = columnas.index("Multa")
        for fila in tabla:
            fila[i] = "$%.2f" % fila[i]
        salida = crear_word(titulo, info, columnas, tabla)
    return mandar_archivo(salida, formato, "reporte_" + tipo)


if __name__ == "__main__":
    app.run(debug=True)
