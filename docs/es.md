# Bbox TV

Siga el decodificador de TV **Bbox Miami** de Bouygues Telecom desde Gladys: el
canal en directo, la aplicación en pantalla y el volumen. Gladys puede ajustar
el volumen, silenciar el sonido, iniciar una aplicación, mostrar un mensaje en
la TV y encender el decodificador (Wake-on-LAN).

La integración usa la **API Bbox** local del decodificador, la que Bouygues
Telecom documentó para los desarrolladores de su programa BboxLab
(`http://<decodificador>:8080/api.bbox.lan/v0`). No confundir con la box de
internet Bbox: para la box, vea la integración **Bbox**.

> **Desarrollada sin el aparato: sus comentarios son bienvenidos.** Las
> respuestas del decodificador proceden de los SDK oficiales de Bouygues
> Telecom y de un cliente de código abierto probado en una Bbox Miami real.
> Cuéntenos cómo funciona con la suya:
> [github.com/guim31/gladys-bbox-tv/issues](https://github.com/guim31/gladys-bbox-tv/issues).

## Requisitos

- Un decodificador **Bbox Miami** (Android TV), en la misma red local que
  Gladys. Los decodificadores más recientes (Bbox 4K, Bbox TV 4K HDR) pueden no
  ofrecer esta API: la acción «Probar el decodificador» lo indica.
- Gladys 5.3 o posterior.
- Opcional: la **dirección MAC** del decodificador, para encenderlo desde
  Gladys.
- Opcional: un **App ID** y un **App Secret** de la API Bbox, si su
  decodificador los exige (ver más abajo).

## Configuración

- **Dirección del decodificador**: su dirección IP, visible en la interfaz de
  su Bbox (equipos conectados). Resérvela en la Bbox para que no cambie.
  **Déjela vacía** y Gladys busca el decodificador en la red (mDNS); la
  pantalla de instalación pide este acceso a la red.
- **Dirección MAC del decodificador**: opcional, para encender el
  decodificador por Wake-on-LAN (la pantalla de instalación también pide este
  acceso). El formato es libre (`AA:BB:CC:DD:EE:FF`, `aa-bb-…`).
- **App ID** y **App Secret**: opcionales. La API Bbox estaba abierta a los
  desarrolladores con credenciales de Bouygues Telecom: la integración obtiene
  entonces un token de la nube de Bouygues (`api.bbox.fr`) y abre una sesión en
  el decodificador. Sin ellas, la integración habla directamente con el
  decodificador. Si este lo rechaza («se necesitan App ID y App Secret»), las
  credenciales son imprescindibles.
- **Intervalo de lectura**: con qué frecuencia se lee el decodificador, de 5
  segundos a 1 minuto (10 segundos por defecto). Una lectura son tres
  peticiones pequeñas en la red local.
- **Idioma de los nombres**: los nombres de las funciones (fijados al añadir el
  dispositivo) y los textos enviados por la integración.

Después, **Probar el decodificador**: responde con el canal o la aplicación en
pantalla y el volumen, o indica qué falla.

## Dispositivos

Un dispositivo por decodificador, en la pestaña Descubrimiento. Sus funciones:

- **Encendido**: 1 cuando el decodificador responde en la red. Encenderlo envía
  un paquete Wake-on-LAN (se necesita la dirección MAC). La API Bbox no permite
  poner el decodificador en espera: apagarlo se rechaza, use su mando.
- **Número de canal**: el número del canal en directo, 0 si no hay ninguno
  (menú, replay, una aplicación). Solo lectura: la API no permite cambiar de
  canal.
- **Canal**: el nombre del canal en directo, si no la aplicación en pantalla.
- **Aplicación**: la aplicación en primer plano («BBOX TV» en los canales en
  directo, Netflix, YouTube…).
- **Volumen**: de 0 a 100, ajustable.
- **Subir volumen** y **Bajar volumen**: 5 pasos cada uno.
- **Silencio**: pone el volumen a 0, y devuelve el volumen anterior la vez
  siguiente.

Un decodificador que deja de responder está **apagado** tras dos lecturas, y su
distintivo indica «inaccesible».

## Widgets

### Bbox TV

El estado del decodificador, el canal o la aplicación en pantalla, el volumen,
y los botones **Volumen −**, **Volumen +** y **Silencio**. Mientras el
decodificador está apagado, **Encender** envía el paquete Wake-on-LAN, si hay
una dirección MAC configurada (un ajuste lo oculta). Otros ajustes ocultan los botones de volumen y Silencio.

### Aplicaciones Bbox

Cuatro botones que inician una aplicación. Escriba sus nombres en los ajustes,
como en el inicio de la Bbox (mayúsculas y acentos indiferentes): Netflix,
YouTube, france.tv y ARTE por defecto. La aplicación en pantalla aparece
marcada; un nombre que el decodificador no conoce se indica bajo los botones.

## Disparadores de escena

- **Canal cambiado**: el decodificador ha cambiado a otro canal en directo.
  Filtros: el decodificador, el número de canal. Variables: nombre del
  decodificador, número de canal, canal, número del canal anterior, canal
  anterior.
- **Aplicación abierta**: una aplicación pasa a primer plano. Filtros: el
  decodificador, el nombre exacto de la aplicación. Variables: nombre del
  decodificador, aplicación, paquete Android. El lanzador de Android TV no cuenta.

La primera lectura tras un arranque no es un evento.

## Acciones de escena

- **Mostrar un mensaje en la TV**: un mensaje corto sobre la imagen (200
  caracteres como máximo).
- **Iniciar una aplicación**: por su nombre, como en el inicio de la Bbox.
  Salida: la aplicación iniciada.

Para ajustar el volumen en una escena, use «Controlar un dispositivo» en la
función **Volumen**.

## Ejemplos de escenas

- Llaman al timbre: **Mostrar un mensaje en la TV** «Alguien llama a la
  puerta».
- Noche de cine: cuando **Aplicación abierta** sea Netflix, bajar las luces.
- Noticias de las 20 h: cuando **Canal cambiado** pase al canal 1, poner el
  volumen a 30.

## Solución de problemas

- **No responde (apagado o dirección incorrecta)**: compruebe la dirección y
  que el decodificador esté encendido. Un decodificador encontrado en la red se
  busca de nuevo cuando deja de responder (nueva dirección IP).
- **Responde, pero no con la API de Bbox**: otra cosa responde en esa dirección
  y puerto, o el decodificador no ofrece la API (modelos recientes).
- **Rechaza el acceso: se necesitan App ID y App Secret**: el decodificador
  exige una sesión; introduzca las credenciales.
- **Sin token de Bouygues Telecom**: las credenciales son incorrectas, o la
  nube de Bouygues no responde.
- **Encender no hace nada**: el Wake-on-LAN suele requerir un decodificador
  conectado por Ethernet, con su «espera en red» activada.
- Más detalles: ejecute la integración con `LOG_LEVEL=debug`.

## Limitaciones

- **Ni teclas del mando, ni cambio de canal, ni espera**: la API Bbox no los
  tiene. La Bbox Miami es un decodificador Android TV: la integración
  **Android TV Remote** de la tienda de Gladys envía las teclas del mando
  (canales, flechas, espera) con el protocolo Android TV, y funciona junto a
  esta.
- El estado de encendido es «responde en la red»: un decodificador en espera
  ligera puede seguir respondiendo y parecer encendido.
- Un decodificador por instalación.
- El App ID y el App Secret los da Bouygues Telecom: la integración no puede
  proporcionarlos. Los SDK oficiales abren una sesión en cada llamada:
  probablemente muchos decodificadores los exigen, y puede que Bouygues Telecom
  ya no los conceda. Sin ellos, ese decodificador se queda en «se necesitan App
  ID y App Secret».
- Sin relación con Bouygues Telecom. Bbox es una marca de Bouygues Telecom.
