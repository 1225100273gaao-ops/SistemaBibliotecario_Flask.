SISTEMA BIBLIOTECARIO UTNG - FLASK + SQL SERVER
===============================================

PASOS PARA CORRERLA
-------------------
1. En SQL Server Management Studio abre Biblioteca_UTNG_.sql y ejecútalo completo (F5).
   Crea la base Biblioteca_UTNG_ con sus tablas, vistas, triggers, procedimientos
   y datos de ejemplo.  OJO: si la base ya existe, la borra y la vuelve a crear.

2. Abre conexion.py y cambia SERVIDOR por tu "Server name" de SSMS.
   Ejemplo:  SERVIDOR = r'localhost\SQLEXPRESS'
   Por defecto entra con Windows Authentication.

3. En la terminal, dentro de esta carpeta:
       pip install -r requirements.txt
       python app.py
   (requirements.txt instala flask, pyodbc, openpyxl y python-docx;
    las dos últimas sirven para exportar e importar Excel y Word)

4. Abre http://127.0.0.1:5000
   Usuario: admin@utng.edu.mx   Contraseña: 1234
   (también: laura.gomez@utng.edu.mx / 1234)
   Desde el login también se puede entrar a la Consulta pública sin contraseña.

ESTRUCTURA
----------
SistemaBibliotecario_Flask/
├── app.py                (servidor Flask y rutas /api/...)
├── exportar.py           (crea archivos Excel/Word y lee archivos para importar)
├── conexion.py           (datos para conectarse a SQL Server)
├── Biblioteca_UTNG_.sql  (script de la base de datos)
├── actualizar_telefono_unico.sql (para una base ya creada: teléfono sin repetir)
├── requirements.txt      (flask y pyodbc)
├── templates/index.html
└── static/
    ├── css/styles.css
    └── js/
        ├── app.js        (navegación entre pantallas y gráficas)
        ├── libros.js     (login, consulta y gestión de libros, tarjetas de Inicio)
        ├── comun.js      (funciones compartidas, descargas y cerrar sesión)
        ├── usuarios.js   (pantalla Usuarios)
        ├── prestamos.js  (pantalla Préstamos: nuevo, detalle, devolución, adeudos)
        └── reportes.js   (pantalla Reportes y exportación a .csv)

RUTAS DE LA API
---------------
POST   /api/login                       revisa correo y contraseña (vista Administradores) e inicia sesión
GET    /api/sesion                      ¿hay sesión iniciada?
POST   /api/logout                      cierra la sesión
GET    /api/resumen                     tarjetas de Inicio
GET    /api/libros                      lista de libros
POST   /api/libros                      agrega un libro
PUT    /api/libros/<id>                 edita un libro
DELETE /api/libros/<id>                 elimina un libro (no deja si está en un préstamo)
GET    /api/libros/exportar?formato=xlsx|docx   descarga el catálogo en Excel o Word
POST   /api/libros/importar             importa libros desde .xlsx, .docx (primera tabla) o .csv
GET    /api/roles                       reglas de préstamo por rol
GET    /api/usuarios                    lista de usuarios
POST   /api/usuarios                    agrega un usuario
PUT    /api/usuarios/<id>               edita un usuario (contraseña vacía = no se cambia)
DELETE /api/usuarios/<id>               elimina un usuario (no deja si tiene préstamos)
GET    /api/prestamos                   lista de préstamos (vista vw_Prestamos)
GET    /api/prestamos/<id>              detalle de un préstamo con sus libros
GET    /api/usuarios/buscar?telefono=   busca a una persona por teléfono (autocompleta "Nuevo préstamo")
POST   /api/prestamos                   registra un préstamo; la persona se identifica por teléfono
                                        (si no existe, la da de alta en Usuarios)
POST   /api/prestamos/<id>/devolucion   registra la devolución (sp_RegistrarDevolucion)
GET    /api/adeudos                     préstamos vencidos y multas sin pagar
POST   /api/prestamos/<id>/pagar        marca la multa como pagada
GET    /api/reportes/<tipo>?desde=&hasta=   tipo = prestamos, devoluciones o adeudos
                                        (fechas aaaa-mm-dd, opcionales; también estado= y texto=)
GET    /api/reportes/<tipo>/exportar?formato=xlsx|docx&...   descarga el reporte en Excel o Word

SESIÓN
------
Todas las rutas /api/... piden sesión iniciada, menos /api/login, /api/sesion,
/api/logout y GET /api/libros (lo usa la Consulta pública).
Sin sesión, la página solo deja ver el Login y la Consulta pública.
La clave que firma la sesión está en app.py (app.secret_key). Si lo subes a un
servidor, cámbiala o ponla en la variable de entorno CLAVE_SECRETA.

IMPORTAR CATÁLOGO
-----------------
La forma más fácil: en Gestión exporta el catálogo a Excel, agrega renglones
debajo de la tabla y vuelve a importarlo. Se requieren las columnas
N° Adquisición, Título, Autor, Editorial, ISBN, Clasificación, Año y Ubicación
(Disponible es opcional). Los N° de adquisición que ya existen se omiten.

NUEVO PRÉSTAMO: TELÉFONO COMO IDENTIFICADOR
-------------------------------------------
Al escribir los 10 dígitos del teléfono se busca a la persona en Usuarios:
- Si existe, se llenan solos nombre, apellido, correo y rol (bloqueados; se editan en Usuarios)
  y avisa si tiene adeudos.
- Si no existe, se llenan sus datos y se da de alta al registrar el préstamo.
El teléfono no se puede repetir entre usuarios.
Si tu base ya estaba creada, ejecuta actualizar_telefono_unico.sql (no borra datos).

REGLAS QUE REVISA LA BASE DE DATOS
----------------------------------
- Días de préstamo, máximo de libros y multa por día según el rol (tabla Roles).
- No se presta un libro que no está disponible.
- No se presta a quien tiene adeudos pendientes.
- Al prestar, el libro queda como No disponible; al devolverlo, vuelve a Sí
  (si se devuelve como "Perdido" se queda en No).
- El estado (Activo / Vencido / Devuelto) y la multa se calculan con la fecha de hoy.
