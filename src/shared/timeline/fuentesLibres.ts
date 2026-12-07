/**
 * Las letras libres que trae Recorte (Google Fonts, licencia SIL Open Font License 1.1; cada licencia está en python/fuentes/OFL-*.txt).
 * Son archivos estáticos (un solo grosor), así el monitor (CSS)
 * y el MP4 (libass) dibujan la misma letra.
 */
export interface LetraLibre {
  id: string
  nombre: string
  /** El nombre de la familia dentro del archivo (con él la encuentra libass). */
  familia: string
  /** El archivo, dentro de python/fuentes y de assets/fuentes. */
  archivo: string
  /** Su alto de línea en emes (usWinAscent + usWinDescent entre unitsPerEm). */
  linea: number
  negrita: boolean
  categoria: 'Titulares' | 'Divertidas' | 'Manuscritas' | 'Elegantes'
}

export const LETRAS_LIBRES: LetraLibre[] = [
  { id: "audiowide", nombre: "Audiowide", familia: "Audiowide", archivo: "Audiowide-Regular.ttf", linea: 1.275, negrita: false, categoria: "Divertidas" },
  { id: "boogaloo", nombre: "Boogaloo", familia: "Boogaloo", archivo: "Boogaloo-Regular.ttf", linea: 1.189, negrita: false, categoria: "Divertidas" },
  { id: "bubblegum-sans", nombre: "Bubblegum Sans", familia: "Bubblegum Sans", archivo: "BubblegumSans-Regular.ttf", linea: 1.163, negrita: false, categoria: "Divertidas" },
  { id: "coiny", nombre: "Coiny", familia: "Coiny", archivo: "Coiny-Regular.ttf", linea: 1.0, negrita: false, categoria: "Divertidas" },
  { id: "concert-one", nombre: "Concert One", familia: "Concert One", archivo: "ConcertOne-Regular.ttf", linea: 1.179, negrita: false, categoria: "Divertidas" },
  { id: "creepster", nombre: "Creepster", familia: "Creepster", archivo: "Creepster-Regular.ttf", linea: 1.169, negrita: false, categoria: "Divertidas" },
  { id: "knewave", nombre: "Knewave", familia: "Knewave", archivo: "Knewave-Regular.ttf", linea: 1.554, negrita: false, categoria: "Divertidas" },
  { id: "londrina-solid", nombre: "Londrina Solid", familia: "Londrina Solid", archivo: "LondrinaSolid-Regular.ttf", linea: 1.156, negrita: false, categoria: "Divertidas" },
  { id: "modak", nombre: "Modak", familia: "Modak", archivo: "Modak-Regular.ttf", linea: 1.506, negrita: false, categoria: "Divertidas" },
  { id: "monoton", nombre: "Monoton", familia: "Monoton", archivo: "Monoton-Regular.ttf", linea: 1.557, negrita: false, categoria: "Divertidas" },
  { id: "oleo-script", nombre: "Oleo Script", familia: "Oleo Script", archivo: "OleoScript-Regular.ttf", linea: 1.383, negrita: false, categoria: "Divertidas" },
  { id: "press-start-2p", nombre: "Press Start 2P", familia: "Press Start 2P", archivo: "PressStart2P-Regular.ttf", linea: 1.374, negrita: false, categoria: "Divertidas" },
  { id: "sansita", nombre: "Sansita", familia: "Sansita", archivo: "Sansita-Regular.ttf", linea: 1.243, negrita: false, categoria: "Divertidas" },
  { id: "shrikhand", nombre: "Shrikhand", familia: "Shrikhand", archivo: "Shrikhand-Regular.ttf", linea: 1.458, negrita: false, categoria: "Divertidas" },
  { id: "sonsie-one", nombre: "Sonsie One", familia: "Sonsie One", archivo: "SonsieOne-Regular.ttf", linea: 1.294, negrita: false, categoria: "Divertidas" },
  { id: "wendy-one", nombre: "Wendy One", familia: "Wendy One", archivo: "WendyOne-Regular.ttf", linea: 1.055, negrita: false, categoria: "Divertidas" },
  { id: "abril-fatface", nombre: "Abril Fatface", familia: "Abril Fatface", archivo: "AbrilFatface-Regular.ttf", linea: 1.349, negrita: false, categoria: "Elegantes" },
  { id: "berkshire-swash", nombre: "Berkshire Swash", familia: "Berkshire Swash", archivo: "BerkshireSwash-Regular.ttf", linea: 1.242, negrita: false, categoria: "Elegantes" },
  { id: "italiana", nombre: "Italiana", familia: "Italiana", archivo: "Italiana-Regular.ttf", linea: 1.178, negrita: false, categoria: "Elegantes" },
  { id: "rozha-one", nombre: "Rozha One", familia: "Rozha One", archivo: "RozhaOne-Regular.ttf", linea: 1.42, negrita: false, categoria: "Elegantes" },
  { id: "yeseva-one", nombre: "Yeseva One", familia: "Yeseva One", archivo: "YesevaOne-Regular.ttf", linea: 1.389, negrita: false, categoria: "Elegantes" },
  { id: "allura", nombre: "Allura", familia: "Allura", archivo: "Allura-Regular.ttf", linea: 1.72, negrita: false, categoria: "Manuscritas" },
  { id: "amatic-sc", nombre: "Amatic SC", familia: "Amatic SC", archivo: "AmaticSC-Regular.ttf", linea: 1.404, negrita: false, categoria: "Manuscritas" },
  { id: "cookie", nombre: "Cookie", familia: "Cookie", archivo: "Cookie-Regular.ttf", linea: 1.109, negrita: false, categoria: "Manuscritas" },
  { id: "courgette", nombre: "Courgette", familia: "Courgette", archivo: "Courgette-Regular.ttf", linea: 1.25, negrita: false, categoria: "Manuscritas" },
  { id: "gochi-hand", nombre: "Gochi Hand", familia: "Gochi Hand", archivo: "GochiHand-Regular.ttf", linea: 1.179, negrita: false, categoria: "Manuscritas" },
  { id: "great-vibes", nombre: "Great Vibes", familia: "Great Vibes", archivo: "GreatVibes-Regular.ttf", linea: 1.75, negrita: false, categoria: "Manuscritas" },
  { id: "handlee", nombre: "Handlee", familia: "Handlee", archivo: "Handlee-Regular.ttf", linea: 1.335, negrita: false, categoria: "Manuscritas" },
  { id: "indie-flower", nombre: "Indie Flower", familia: "Indie Flower", archivo: "IndieFlower-Regular.ttf", linea: 1.605, negrita: false, categoria: "Manuscritas" },
  { id: "kaushan-script", nombre: "Kaushan Script", familia: "Kaushan Script", archivo: "KaushanScript-Regular.ttf", linea: 1.451, negrita: false, categoria: "Manuscritas" },
  { id: "lobster", nombre: "Lobster", familia: "Lobster", archivo: "Lobster-Regular.ttf", linea: 1.49, negrita: false, categoria: "Manuscritas" },
  { id: "mr-dafoe", nombre: "Mr Dafoe", familia: "Mr Dafoe", archivo: "MrDafoe-Regular.ttf", linea: 1.397, negrita: false, categoria: "Manuscritas" },
  { id: "pacifico", nombre: "Pacifico", familia: "Pacifico", archivo: "Pacifico-Regular.ttf", linea: 1.935, negrita: false, categoria: "Manuscritas" },
  { id: "patrick-hand", nombre: "Patrick Hand", familia: "Patrick Hand", archivo: "PatrickHand-Regular.ttf", linea: 1.354, negrita: false, categoria: "Manuscritas" },
  { id: "pinyon-script", nombre: "Pinyon Script", familia: "Pinyon Script", archivo: "PinyonScript-Regular.ttf", linea: 1.548, negrita: false, categoria: "Manuscritas" },
  { id: "playball", nombre: "Playball", familia: "Playball", archivo: "Playball-Regular.ttf", linea: 1.45, negrita: false, categoria: "Manuscritas" },
  { id: "sacramento", nombre: "Sacramento", familia: "Sacramento", archivo: "Sacramento-Regular.ttf", linea: 1.459, negrita: false, categoria: "Manuscritas" },
  { id: "alfa-slab-one", nombre: "Alfa Slab One", familia: "Alfa Slab One", archivo: "AlfaSlabOne-Regular.ttf", linea: 1.565, negrita: false, categoria: "Titulares" },
  { id: "archivo-black", nombre: "Archivo Black", familia: "Archivo Black", archivo: "ArchivoBlack-Regular.ttf", linea: 1.347, negrita: false, categoria: "Titulares" },
  { id: "bangers", nombre: "Bangers", familia: "Bangers", archivo: "Bangers-Regular.ttf", linea: 1.757, negrita: false, categoria: "Titulares" },
  { id: "bebas-neue", nombre: "Bebas Neue", familia: "Bebas Neue", archivo: "BebasNeue-Regular.ttf", linea: 1.3, negrita: false, categoria: "Titulares" },
  { id: "black-ops-one", nombre: "Black Ops One", familia: "Black Ops One", archivo: "BlackOpsOne-Regular.ttf", linea: 1.426, negrita: false, categoria: "Titulares" },
  { id: "bowlby-one", nombre: "Bowlby One", familia: "Bowlby One", archivo: "BowlbyOne-Regular.ttf", linea: 1.566, negrita: false, categoria: "Titulares" },
  { id: "bungee", nombre: "Bungee", familia: "Bungee", archivo: "Bungee-Regular.ttf", linea: 2.574, negrita: false, categoria: "Titulares" },
  { id: "fjalla-one", nombre: "Fjalla One", familia: "Fjalla One", archivo: "FjallaOne-Regular.ttf", linea: 1.616, negrita: false, categoria: "Titulares" },
  { id: "lilita-one", nombre: "Lilita One", familia: "Lilita One", archivo: "LilitaOne-Regular.ttf", linea: 1.143, negrita: false, categoria: "Titulares" },
  { id: "passion-one", nombre: "Passion One", familia: "Passion One", archivo: "PassionOne-Regular.ttf", linea: 1.101, negrita: false, categoria: "Titulares" },
  { id: "paytone-one", nombre: "Paytone One", familia: "Paytone One", archivo: "PaytoneOne-Regular.ttf", linea: 1.63, negrita: false, categoria: "Titulares" },
  { id: "racing-sans-one", nombre: "Racing Sans One", familia: "Racing Sans One", archivo: "RacingSansOne-Regular.ttf", linea: 1.26, negrita: false, categoria: "Titulares" },
  { id: "righteous", nombre: "Righteous", familia: "Righteous", archivo: "Righteous-Regular.ttf", linea: 1.242, negrita: false, categoria: "Titulares" },
  { id: "rubik-mono-one", nombre: "Rubik Mono One", familia: "Rubik Mono One", archivo: "RubikMonoOne-Regular.ttf", linea: 1.238, negrita: false, categoria: "Titulares" },
  { id: "russo-one", nombre: "Russo One", familia: "Russo One", archivo: "RussoOne-Regular.ttf", linea: 1.205, negrita: false, categoria: "Titulares" },
  { id: "secular-one", nombre: "Secular One", familia: "Secular One", archivo: "SecularOne-Regular.ttf", linea: 1.455, negrita: false, categoria: "Titulares" },
  { id: "sigmar-one", nombre: "Sigmar One", familia: "Sigmar One", archivo: "SigmarOne-Regular.ttf", linea: 1.648, negrita: false, categoria: "Titulares" },
  { id: "titan-one", nombre: "Titan One", familia: "Titan One", archivo: "TitanOne-Regular.ttf", linea: 1.145, negrita: false, categoria: "Titulares" },
]
