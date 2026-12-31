# Nemo

Reproductor multimedia para Android TV, Windows e iPhone.

- Catálogo de TMDB con carátulas, sinopsis, temporadas y episodios.
- Perfiles normales e infantiles, con sus favoritos, «Seguir viendo» y ajustes.
- Los vídeos que ya tienes listos en tu cuenta de AllDebrid.
- Addons compatibles con Stremio que devuelvan enlaces de vídeo directos. No trae ninguno instalado.

Nemo no incluye ni busca contenido, y no descarga torrents. Cada persona responde de tener derecho a ver lo que abre.

## Instalar

| Dispositivo | Cómo |
|---|---|
| **Android TV / Google TV** | Descarga `Nemo-AndroidTV.apk` desde [Releases](../../releases/latest) (por ejemplo, con la app Downloader) y ábrelo. |
| **Windows** | Descarga `Nemo-Instalar.exe` desde [Releases](../../releases/latest) y ábrelo: se instala solo, con acceso directo en el escritorio y en el menú Inicio. Si prefieres no instalar nada, usa `Nemo-PC.exe`. Al no estar firmado, Windows puede mostrar un aviso. |
| **Mac** (macOS 12 o posterior) | Descarga `Nemo-Mac.dmg` (chip M1 o posterior) o `Nemo-Mac-Intel.dmg` desde [Releases](../../releases/latest), ábrelo y arrastra Nemo a Aplicaciones. No está firmado por Apple: la primera vez, Ajustes del Sistema › Privacidad y seguridad › Abrir igualmente. |
| **iPhone** | Abre la web del proyecto en Safari, pulsa Compartir y «Añadir a pantalla de inicio». |

Para la web: **Settings → Pages → Source: GitHub Actions** y después ejecuta «Web para iPhone» en la pestaña Actions.

## Configurar

En **Ajustes**: conecta AllDebrid con el código PIN, pon tu clave gratuita de TMDB y pega la dirección `manifest.json` de cada addon. En la tele, entra en **Desde el móvil**, escanea el código QR y hazlo todo desde el móvil, conectado a la misma wifi.

Esa página la sirve la propia tele por HTTP dentro de tu red, solo mientras se ve el código. Úsala en una wifi de confianza.

Las claves se guardan cifradas en cada dispositivo. No las subas nunca a este repositorio.

## Límites conocidos

- En iPhone, algunos MKV y el audio DTS o Dolby no se reproducen dentro de Nemo. El botón del reproductor los abre en VLC. En PC los reproduce el motor propio.
- 4K, HDR y Dolby dependen del televisor o aparato.
- Los perfiles no se sincronizan solos entre dispositivos: se copian desde Ajustes › Perfiles.

## Firma del APK

Nemo avisa cuando hay una versión nueva en Releases y se actualiza desde la propia app. Android solo lo permite si todas las versiones llevan la misma firma, así que el repositorio necesita dos secretos: `NEMO_KEYSTORE_B64` (almacén PKCS12 en base64, alias `nemo`) y `NEMO_KEYSTORE_PASSWORD`.

## Desarrollo

`web/` es la interfaz común, `android/` la app de TV y `desktop/` el programa de PC. Pruebas: `node --test tests/unit.test.mjs`.

## FFmpeg

Las versiones de Windows y Mac llevan dentro [FFmpeg](https://ffmpeg.org), con licencia LGPL 2.1 o posterior, como programa aparte. El texto de la licencia y el origen de la compilación van en la carpeta `ffmpeg` del programa.

## Mediabunny

En el navegador, los MKV y el sonido Dolby, DTS y TrueHD los lee [Mediabunny](https://github.com/Vanilagy/mediabunny) (MPL-2.0), con descodificadores de FFmpeg (LGPL). La licencia y el origen están en `web/motor-web`.
