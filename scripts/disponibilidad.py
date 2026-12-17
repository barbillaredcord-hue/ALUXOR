"""Comprueba producción sin iniciar sesión ni extraer registros del taller."""
import json
import re
import time
from urllib.error import HTTPError
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen

SITE = "https://brtunegocio.com/"
SUPABASE = "https://gejmzqsgxhmqnxsgxevg.supabase.co"


def fetch(url, headers=None):
    request = Request(url, headers=headers or {})
    with urlopen(request, timeout=15) as response:
        if urlsplit(response.url).netloc != urlsplit(url).netloc:
            raise ValueError("Redirección inesperada")
        return response.read().decode()


def check():
    html = fetch(SITE)
    script = re.search(r'<script[^>]+src="([^"]+)"', html)
    if not script:
        raise ValueError("Falta el módulo de inicio")
    asset = urljoin(SITE, script[1])
    if not asset.startswith(SITE):
        raise ValueError("Origen del módulo inesperado")
    bundle = fetch(asset)
    key = re.search(r"sb_publishable_[A-Za-z0-9_-]+", bundle)
    if not key or SUPABASE not in bundle:
        raise ValueError("Revisar configuración pública de Supabase")
    print("Sitio y módulo de inicio disponibles")
    headers = {"apikey": key[0]}
    health = json.loads(fetch(SUPABASE + "/auth/v1/health", headers))
    if not health.get("version"):
        raise ValueError("Respuesta de autenticación inesperada")
    print("Autenticación disponible")

    # 42501 proviene de PostgreSQL. Un 401 genérico no prueba conectividad.
    try:
        fetch(SUPABASE + "/rest/v1/profiles?select=id&limit=0", headers)
    except HTTPError as error:
        if error.code not in (401, 403) or json.load(error).get("code") != "42501":
            raise
    else:
        raise ValueError("Cambió la política de acceso anónimo a perfiles")
    print("PostgreSQL responde y mantiene la restricción de perfiles")


if __name__ == "__main__":
    try:
        check()
    except (OSError, ValueError) as failure:
        print(f"Primer intento fallido ({failure}). Reintentando en 15 segundos.")
        time.sleep(15)
        check()
