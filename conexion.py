import pyodbc

SERVIDOR = 'BBCITA'
BASE_DATOS = 'Biblioteca_UTNG_'


def conectar():
    texto = ('DRIVER={SQL Server};'
             'SERVER=' + SERVIDOR + ';'
             'DATABASE=' + BASE_DATOS + ';'
             'Trusted_Connection=yes;')
    return pyodbc.connect(texto)
