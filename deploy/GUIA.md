# Poner el juego en el servidor

La página del juego es https://quizmab.com. Quien juega sigue entrando con un correo @icmab.es.

Máquina: Lightsail de 24 €, Ubuntu 24.04, 4 GB de RAM. Node, PostgreSQL y Nginx los instala el script. Tú creas la máquina, apuntas el dominio y bajas el código.

## 1. Crear la máquina

En Lightsail, crea una instancia:

- Plataforma: Linux/Unix
- Sistema: Ubuntu 24.04
- Plan: el de 24 € (4 GB, 2 vCPU, 80 GB)
- Crea la instancia

Luego crea una IP estática y asígnala a esa instancia. Anota esa IP.

## 2. Abrir los puertos

En la instancia, pestaña Redes, firewall IPv4. El puerto 22 (SSH) ya está. Añade:

- HTTP, puerto 80
- HTTPS, puerto 443

## 3. Apuntar el dominio

En el DNS de quizmab.com, crea un registro A del propio dominio hacia la IP estática. La dirección que hay que abrir es https://quizmab.com.

Comprueba, desde tu ordenador, que ya responde esa IP. Si todavía no, el certificado del paso 6 fallará y se puede pedir después.

## 4. Entrar al servidor

En Lightsail, abre la instancia y pulsa Conectar por SSH. El usuario es `ubuntu`.

## 5. Bajar el repositorio

En el servidor:

```bash
sudo apt update
sudo apt install -y git
cd ~
git clone https://github.com/IsmaelGavilan/quiz-challenge.git
cd quiz-challenge
```

## 6. Instalar y arrancar

```bash
sudo bash deploy/setup-ubuntu.sh quizmab.com
```

El script tarda unos minutos. Instala Node 22, PostgreSQL 16 y Nginx, genera las claves, crea la base, carga las preguntas y deja la clasificatoria cerrada. La gente puede registrarse; no puede jugar hasta que tú la abras.

Si al final dice que el certificado no está, el dominio aún no apunta a la máquina. Cuando lo haga:

```bash
sudo certbot --nginx -d quizmab.com --redirect
```

Hasta que haya HTTPS, el inicio de sesión no se guarda.

## 7. Crear el administrador

Una sola vez, en el servidor. Te pide usuario y contraseña por pantalla:

```bash
cd /opt/quiz-challenge/server
sudo -u quizapp bash -c 'set -a; source .env; set +a; npm run admin:init'
```

## 8. Probar

Abre `https://quizmab.com`.

- El QR de la gente apunta a esa dirección.
- Tú entras en `https://quizmab.com/admin`.
- En Eventos, abre la clasificatoria cuando quieras que se juegue. Ciérrala para parar las pruebas. Se puede volver a abrir mientras la final no haya empezado.
- La clasificación de la clasificatoria es `/ranking`. La de la final es `/ranking-final`.

## Si más adelante cambias el código

En el servidor:

```bash
cd ~/quiz-challenge
git pull
sudo bash deploy/setup-ubuntu.sh quizmab.com
```

Vuelve a poner el mismo dominio. Si ya hay partidas, no recarga las preguntas: se quedan las que están.

No copies el `.env` de tu ordenador. No ejecutes el seed: metería preguntas de demostración. No abras los puertos 3001 ni 5432.
