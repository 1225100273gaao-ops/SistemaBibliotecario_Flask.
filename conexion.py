import os
import pyodbc

SERVIDOR = os.environ.get('DB_SERVIDOR', 'localhost,1433')
BASE_DATOS = 'Biblioteca_UTNG_'
USUARIO = os.environ.get('DB_USUARIO', 'sa')
CLAVE = os.environ.get('DB_CLAVE', '')


def conectar():
    texto = ('DRIVER={ODBC Driver 18 for SQL Server};'
             'SERVER=' + SERVIDOR + ';'
             'DATABASE=' + BASE_DATOS + ';'
             'UID=' + USUARIO + ';'
             'PWD=' + CLAVE + ';'
             'TrustServerCertificate=yes;')
    return pyodbc.connect(texto)