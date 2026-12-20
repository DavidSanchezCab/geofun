# geofun 🌍

Geografía para curiosos: un globo 3D para explorar, juegos para poner a prueba el mapa mental, una mini wiki y un laboratorio de proyecciones. Todo en español, con sonidos, y sin datos escritos a mano: lo que se ve se consulta en el momento a fuentes abiertas.

## Qué tiene

- **Explorar**: globo 3D (o mapa plano) con siete lentes:
  - **Geografía**: países, provincias y ciudades. Tocá un país y aparece su ficha (capital, población, idiomas, vecinos, punto más alto, curiosidades), sus divisiones internas con capitales y su línea de tiempo.
  - **Físico**: colores por altura, relieve 3D, ríos, cordilleras, desiertos, cabos y cumbres. Tocá cualquier punto y te dice la altura.
  - **Océano**: profundidad del fondo, fosas y dorsales, y capas reales de la NASA (temperatura del mar, corrientes, clorofila, hielo) con la fecha del dato.
  - **Geología**: los sismos reales del último día, la última semana o el último mes (tamaño por magnitud, color por profundidad), los límites de las placas (dónde una se hunde bajo otra) y los volcanes conocidos. Tocá un sismo y te dice cuándo fue, qué tan fuerte y qué tan hondo.
  - **Satélite**, **Noche** (luces de las ciudades y dónde es de día ahora mismo) e **Historia** (fronteras del mundo desde el 3000 a. C., con lo que venía pasando en cada época).
  - **¿Sabías que…?**: curiosidades armadas con datos (capitales más altas, vecinos sorprendentes, países doblemente sin mar, ríos más largos…).
- **Jugar**: ¿Dónde queda?, Capitales, Banderas, Provincias y capitales (de cualquier país), Ríos y ciudades, ¿Qué es esto? (accidentes geográficos vistos desde el satélite), Mares y estrechos, y ¿Cuándo pasó? Se responde tocando el mapa, eligiendo o escribiendo (perdona tildes y errores chicos).
- **Wiki**: buscador de Wikipedia con datos de Wikidata, glosario de accidentes geográficos (definición, con qué no confundirlo, ejemplos famosos y de tu país), "un día como hoy" y curiosidades.
- **Proyecciones**: 18 proyecciones con animación de una a otra y círculos de Tissot, "Tamaño real" (arrastrá países sobre Mercator) y escala.

## De dónde salen los datos

| Qué | Fuente | Licencia |
| --- | --- | --- |
| Países, mares, regiones físicas, ríos | [Natural Earth](https://www.naturalearthdata.com) vía jsDelivr | Dominio público |
| Nombres, capitales, población, hechos históricos, tipos de lugar | [Wikidata](https://www.wikidata.org) (SPARQL) | CC0 |
| Textos, imágenes, "un día como hoy" | [Wikipedia en español](https://es.wikipedia.org) | CC BY-SA |
| Mapa base vectorial y tipografías | [OpenFreeMap](https://openfreemap.org) / © OpenStreetMap | ODbL |
| Relieve y profundidad | AWS Terrain Tiles (Mapzen) | Varias abiertas |
| Satélite | Esri World Imagery | Uso con atribución |
| Luces nocturnas y datos del océano | [NASA GIBS](https://www.earthdata.nasa.gov/gibs) | Libre |
| Sismos | [USGS Earthquake Hazards](https://earthquake.usgs.gov/earthquakes/feed/) | Dominio público |
| Límites de placas | Bird (2003), PB2002, vía [fraxen/tectonicplates](https://github.com/fraxen/tectonicplates) | ODC-By |
| Provincias y estados | [geoBoundaries](https://www.geoboundaries.org) | CC BY |
| Fronteras históricas | [historical-basemaps](https://github.com/aourednik/historical-basemaps) | GPL-3.0 |
| Banderas | [flagcdn](https://flagcdn.com) | Dominio público |

## Principios

- **Nada de datos escritos a mano.** En el código hay catálogos (qué consultar y cómo mostrarlo), no hechos. Si cambia una capital o un país, la app se entera sola.
- **Se pide una vez.** Cada respuesta se guarda en la caché del navegador con un tiempo de vida (de 12 horas a 90 días según el dato) y no se vuelve a pedir mientras sirva. Desde Ajustes se ve cuánto ocupa y se puede borrar. Una vez por semana se barre lo guardado hace más de 120 días, para que no crezca para siempre.
- **Gratis y sin claves.** Ninguna fuente necesita cuenta ni API key.
- **Sin terceros de más.** Las fuentes tipográficas viajan con la app (Fontsource) en vez de pedirse a Google Fonts: abrir geofun no le pasa la IP a nadie más que a las fuentes de datos.

## Cómo correrlo

Necesita Node 22 o más nuevo.

```bash
npm install
npm run dev        # http://localhost:5173
npm run check      # tipos + lint + tests
npm run build      # versión para publicar, en dist/
```

Se publica sola en GitHub Pages (https://davidsanchezcab.github.io/geofun/) cada vez que se sube algo a `main`: lo hace `.github/workflows/pages.yml`, que corre `npm run check` y arma la app con `GEOFUN_BASE=/geofun/`. Mientras Pages esté apagado en el repo, el workflow sólo corre los tests: no publica ni falla.

### Datos móviles

Medido con un proxy que cuenta los bytes reales, en celular: abrir la app la primera vez baja unos 1,8 MB (600 KB de código y 1 MB de datos de Natural Earth, que quedan en caché); una sesión completa (un país, tres lentes, cinco preguntas, un artículo, proyecciones) unos 7 MB; volver a abrirla otro día, casi nada. Lo que más gasta es el lente Físico (relieve), que solo baja si se elige. Para que siga así: con el globo lejos no se piden mosaicos de OpenFreeMap (pesan 300-850 KB cada uno entre los zooms 2 y 3) y los juegos usan un mapa liviano.

### Líneas de tiempo

Consultarlas en vivo a Wikidata tarda de 2 a 24 segundos según el país y la hora. Las de los países del G20 (la lista también sale de Wikidata) se arman al publicar con `npm run precargar` y viajan con la app como archivos de unos 3 KB comprimidos: abren al instante y se bajan apenas se abre el país. La publicación corre también los lunes para que se renueven. Las demás se consultan en vivo y quedan guardadas 30 días; vencidas, se muestran igual mientras se renuevan por detrás.

### Consultas pesadas

Con Wikidata lento, la primera visita esperaba casi medio minuto: 26 s para los países (sin ellos no aparece el mundo ni arrancan los juegos), 32 s para los hechos de «¿Cuándo pasó?» y más para los ríos. `npm run precargar` corre esas consultas con el mismo código de la app y las deja en `datos/consultas/`, con el hash de cada consulta como nombre (unos 170 KB comprimidos en total). `sparql()` busca ahí antes de ir a Wikidata. Si igual hay que ir en vivo y los países tardan más de 10 s, el mapa arranca con lo que trae Natural Earth y se completa cuando llega la respuesta.

## Estructura

```
src/
  data/       catálogos: conceptos del glosario, capas de la NASA, proyecciones
  lib/        acceso a datos (Wikidata, Wikipedia, NASA, geometría), caché, sonidos, utilidades
  map/        el mapa (MapLibre): estilo, lentes y control
  views/      Explorar, Jugar, Wiki y Proyecciones
  components/ piezas de interfaz compartidas
```
