// Catálogo del glosario: qué conceptos mostrar y cómo se agrupan. No hay definiciones ni ejemplos
// escritos a mano: la definición y la imagen salen de Wikipedia, y los ejemplos (del mundo y de
// Argentina) se buscan en Wikidata entre los lugares que son de ese tipo.

export type LandformGroup = 'costa' | 'islas' | 'relieve' | 'agua' | 'oceano' | 'geologia'

export interface Concept {
  id: string
  wiki: string // título del artículo en Wikipedia en español
  emoji: string
  group: LandformGroup
  related: string[] // conceptos con los que se suele confundir (para comparar)
}

export const GROUPS: Record<LandformGroup, { label: string; color: string }> = {
  costa: { label: 'Costas', color: '#38bdf8' },
  islas: { label: 'Islas y mares', color: '#34d399' },
  relieve: { label: 'Relieve', color: '#f59e0b' },
  agua: { label: 'Aguas continentales', color: '#a78bfa' },
  oceano: { label: 'El océano por dentro', color: '#22d3ee' },
  geologia: { label: 'La Tierra que se mueve', color: '#fb7185' },
}

export const CONCEPTS: Concept[] = [
  { id: 'cabo', wiki: 'Cabo (geografía)', emoji: '🗡️', group: 'costa', related: ['peninsula'] },
  { id: 'peninsula', wiki: 'Península', emoji: '🫳', group: 'costa', related: ['cabo', 'isla', 'istmo'] },
  { id: 'istmo', wiki: 'Istmo', emoji: '🌉', group: 'costa', related: ['estrecho', 'peninsula'] },
  { id: 'estrecho', wiki: 'Estrecho', emoji: '↔️', group: 'costa', related: ['istmo', 'canal'] },
  { id: 'canal', wiki: 'Canal natural', emoji: '🚢', group: 'costa', related: ['estrecho'] },
  { id: 'golfo', wiki: 'Golfo', emoji: '🌊', group: 'costa', related: ['bahia'] },
  { id: 'bahia', wiki: 'Bahía', emoji: '⚓', group: 'costa', related: ['golfo'] },
  { id: 'fiordo', wiki: 'Fiordo', emoji: '🏔️', group: 'costa', related: ['ria', 'valle'] },
  { id: 'ria', wiki: 'Ría', emoji: '🐚', group: 'costa', related: ['fiordo', 'estuario'] },
  { id: 'estuario', wiki: 'Estuario', emoji: '🔀', group: 'costa', related: ['delta', 'ria'] },
  { id: 'delta', wiki: 'Delta fluvial', emoji: '🔺', group: 'costa', related: ['estuario'] },
  { id: 'acantilado', wiki: 'Acantilado', emoji: '🧱', group: 'costa', related: ['canon'] },
  { id: 'albufera', wiki: 'Albufera', emoji: '🦩', group: 'costa', related: ['laguna', 'lago'] },
  { id: 'isla', wiki: 'Isla', emoji: '🏝️', group: 'islas', related: ['peninsula', 'archipielago'] },
  { id: 'archipielago', wiki: 'Archipiélago', emoji: '🌴', group: 'islas', related: ['isla', 'atolon'] },
  { id: 'atolon', wiki: 'Atolón', emoji: '💍', group: 'islas', related: ['arrecife', 'archipielago'] },
  { id: 'arrecife', wiki: 'Arrecife de coral', emoji: '🪸', group: 'islas', related: ['atolon'] },
  { id: 'mar', wiki: 'Mar', emoji: '🐟', group: 'islas', related: ['oceano', 'lago', 'golfo'] },
  { id: 'oceano', wiki: 'Océano', emoji: '🌐', group: 'islas', related: ['mar'] },
  { id: 'montana', wiki: 'Montaña', emoji: '⛰️', group: 'relieve', related: ['cordillera', 'volcan'] },
  { id: 'cordillera', wiki: 'Cordillera', emoji: '🏔️', group: 'relieve', related: ['sierra', 'montana'] },
  { id: 'sierra', wiki: 'Sierra (geografía)', emoji: '🪨', group: 'relieve', related: ['cordillera'] },
  { id: 'volcan', wiki: 'Volcán', emoji: '🌋', group: 'relieve', related: ['montana'] },
  { id: 'meseta', wiki: 'Meseta', emoji: '🟫', group: 'relieve', related: ['llanura', 'altiplano'] },
  { id: 'altiplano', wiki: 'Altiplano', emoji: '🦙', group: 'relieve', related: ['meseta'] },
  { id: 'llanura', wiki: 'Llanura', emoji: '🌾', group: 'relieve', related: ['meseta', 'depresion'] },
  { id: 'valle', wiki: 'Valle', emoji: '🏞️', group: 'relieve', related: ['canon', 'quebrada'] },
  { id: 'canon', wiki: 'Cañón (geomorfología)', emoji: '🏜️', group: 'relieve', related: ['valle', 'quebrada'] },
  { id: 'quebrada', wiki: 'Quebrada', emoji: '🎨', group: 'relieve', related: ['canon', 'valle'] },
  { id: 'depresion', wiki: 'Depresión (geografía)', emoji: '🕳️', group: 'relieve', related: ['valle', 'llanura'] },
  { id: 'desierto', wiki: 'Desierto', emoji: '🐪', group: 'relieve', related: ['oasis'] },
  { id: 'glaciar', wiki: 'Glaciar', emoji: '🧊', group: 'relieve', related: ['fiordo'] },
  { id: 'oasis', wiki: 'Oasis', emoji: '🌴', group: 'relieve', related: ['desierto'] },
  { id: 'rio', wiki: 'Río', emoji: '🏞️', group: 'agua', related: ['estuario', 'delta'] },
  { id: 'lago', wiki: 'Lago', emoji: '💧', group: 'agua', related: ['laguna', 'mar'] },
  { id: 'laguna', wiki: 'Laguna', emoji: '🪷', group: 'agua', related: ['lago', 'albufera'] },
  { id: 'cascada', wiki: 'Cascada', emoji: '💦', group: 'agua', related: ['rio'] },
  { id: 'salar', wiki: 'Salar', emoji: '🧂', group: 'agua', related: ['lago', 'desierto'] },
  { id: 'corriente', wiki: 'Corriente marina', emoji: '🌀', group: 'oceano', related: ['termohalina'] },
  { id: 'termohalina', wiki: 'Circulación termohalina', emoji: '🔁', group: 'oceano', related: ['corriente'] },
  { id: 'marea', wiki: 'Marea', emoji: '🌙', group: 'oceano', related: [] },
  { id: 'plataforma', wiki: 'Plataforma continental', emoji: '🏖️', group: 'oceano', related: ['talud', 'llanura-abisal'] },
  { id: 'talud', wiki: 'Talud continental', emoji: '📉', group: 'oceano', related: ['plataforma', 'llanura-abisal'] },
  { id: 'llanura-abisal', wiki: 'Llanura abisal', emoji: '🌑', group: 'oceano', related: ['fosa', 'talud'] },
  { id: 'fosa', wiki: 'Fosa oceánica', emoji: '🕳️', group: 'oceano', related: ['dorsal', 'llanura-abisal'] },
  { id: 'dorsal', wiki: 'Dorsal oceánica', emoji: '🧬', group: 'oceano', related: ['fosa', 'monte-submarino'] },
  { id: 'monte-submarino', wiki: 'Monte submarino', emoji: '🗻', group: 'oceano', related: ['dorsal', 'volcan'] },
  { id: 'tectonica', wiki: 'Tectónica de placas', emoji: '🧩', group: 'geologia', related: ['placa', 'deriva'] },
  { id: 'placa', wiki: 'Placa tectónica', emoji: '🪨', group: 'geologia', related: ['tectonica', 'subduccion'] },
  { id: 'deriva', wiki: 'Deriva continental', emoji: '🚣', group: 'geologia', related: ['tectonica'] },
  { id: 'subduccion', wiki: 'Subducción', emoji: '⤵️', group: 'geologia', related: ['borde-convergente', 'fosa'] },
  { id: 'borde-convergente', wiki: 'Borde convergente', emoji: '➡️', group: 'geologia', related: ['borde-divergente', 'subduccion'] },
  { id: 'borde-divergente', wiki: 'Borde divergente', emoji: '↔️', group: 'geologia', related: ['borde-convergente', 'rift', 'dorsal'] },
  { id: 'falla-transformante', wiki: 'Falla transformante', emoji: '⇅', group: 'geologia', related: ['falla', 'borde-divergente'] },
  { id: 'falla', wiki: 'Falla', emoji: '⚡', group: 'geologia', related: ['falla-transformante', 'terremoto'] },
  { id: 'rift', wiki: 'Rift', emoji: '🪓', group: 'geologia', related: ['borde-divergente', 'valle'] },
  { id: 'terremoto', wiki: 'Terremoto', emoji: '📳', group: 'geologia', related: ['tsunami', 'falla'] },
  { id: 'hipocentro', wiki: 'Hipocentro', emoji: '🎯', group: 'geologia', related: ['epicentro'] },
  { id: 'epicentro', wiki: 'Epicentro', emoji: '📍', group: 'geologia', related: ['hipocentro'] },
  { id: 'magnitud', wiki: 'Escala sismológica de magnitud de momento', emoji: '📏', group: 'geologia', related: ['terremoto'] },
  { id: 'tsunami', wiki: 'Tsunami', emoji: '🌊', group: 'geologia', related: ['terremoto', 'marea'] },
  { id: 'cinturon-fuego', wiki: 'Cinturón de fuego del Pacífico', emoji: '🔥', group: 'geologia', related: ['subduccion', 'volcan'] },
  { id: 'punto-caliente', wiki: 'Punto caliente (geología)', emoji: '♨️', group: 'geologia', related: ['volcan', 'placa'] },
  { id: 'caldera', wiki: 'Caldera volcánica', emoji: '🥣', group: 'geologia', related: ['volcan'] },
  { id: 'geiser', wiki: 'Géiser', emoji: '⛲', group: 'geologia', related: ['punto-caliente'] },
]

export const CONCEPT_BY_ID = new Map(CONCEPTS.map((c) => [c.id, c]))

/** Conceptos que se pueden "ver" en el mapa y entran en el juego de accidentes geográficos. */
export const PLAYABLE_GROUPS: LandformGroup[] = ['costa', 'islas', 'relieve', 'agua']
