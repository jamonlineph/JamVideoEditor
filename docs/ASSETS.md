# Fonts, models and other files from elsewhere

Everything in the apps that was not made for JamCut, with its source and licence. Add a row with every new file.

## On-device models

Downloaded when an app is built (`scripts/fetch-models.mjs`), checked against the SHA-256 in `packages/engine/src/modelList.ts`, and included unchanged. The licence texts ship with the app as `models/LICENSES.txt`.

| File | What it does | Author and source | Licence |
|---|---|---|---|
| `whisper-base-*` (4 files) | Captions and transcripts | OpenAI, [Whisper](https://github.com/openai/whisper); [ONNX export](https://huggingface.co/onnx-community/whisper-base) | MIT |
| `ultraface-RFB-320.onnx` | Finds faces | linzai, [Ultra-Light-Fast-Generic-Face-Detector-1MB](https://github.com/Linzaer/Ultra-Light-Fast-Generic-Face-Detector-1MB) | MIT |
| `ssd_mobilenet_v1_12.onnx` | Finds people | TensorFlow authors, [TensorFlow models](https://github.com/tensorflow/models); [ONNX export](https://huggingface.co/onnxmodelzoo/ssd_mobilenet_v1_12) | Apache 2.0 |
| `u2netp.onnx` | Cuts out the main subject | Xuebin Qin and others, [U²-Net](https://github.com/xuebinqin/U-2-Net); [ONNX export](https://github.com/danielgatis/rembg) | Apache 2.0 |
| `modnet_quantized.onnx` | Cuts out people | Zhanghan Ke and others, [MODNet](https://github.com/ZHKKKe/MODNet); [ONNX export](https://huggingface.co/Xenova/modnet) | Apache 2.0 |
| `wespeaker_en_voxceleb_CAM++.onnx` | Tells speakers apart | WeSpeaker authors, [WeSpeaker](https://github.com/wenet-e2e/wespeaker), trained on VoxCeleb; [ONNX export](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-recongition-models) | CC BY 4.0 |

## Fonts

In `packages/renderer/fonts`, each with its licence file. Converted to WOFF2 with every letter kept; `scripts/build-fonts.py` makes all but the first four and writes the table.

<!-- fonts -->
| Font | Author | Licence | Source |
|---|---|---|---|
| Bebas Neue | Ryoichi Tsunekawa | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/bebasneue) |
| IBM Plex Mono | Mike Abbink, Bold Monday | SIL OFL 1.1 | [IBM/plex](https://github.com/IBM/plex) |
| Inter | Rasmus Andersson | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/inter) |
| Source Serif 4 | Frank Grießhammer | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/sourceserif4) |
| Roboto | Christian Robertson, ParaType, Font Bureau | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/roboto) |
| Nunito Sans | Vernon Adams, Jacques Le Bailly, Manvel Shmavonyan, Alexei Vanyashin | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/nunitosans) |
| Jost | Owen Earl | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/jost) |
| Montserrat | Julieta Ulanovsky, Sol Matas, Juan Pablo del Peral, Jacques Le Bailly | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/montserrat) |
| Poppins | Indian Type Foundry, Jonny Pinhorn, Ninad Kale | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/poppins) |
| Lato | Łukasz Dziedzic | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/lato) |
| Open Sans | Steve Matteson | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/opensans) |
| Raleway | Matt McInerney, Pablo Impallari, Rodrigo Fuenzalida | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/raleway) |
| Oswald | Vernon Adams, Kalapi Gajjar, Cyreal | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/oswald) |
| Rubik | Hubert and Fischer, Meir Sadan, Cyreal, Daniel Grumer, Omaima Dajani | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/rubik) |
| Work Sans | Wei Huang | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/worksans) |
| Manrope | Mikhail Sharanda | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/manrope) |
| Outfit | Smartsheet Inc, Rodrigo Fuenzalida | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/outfit) |
| Nunito | Vernon Adams, Cyreal, Jacques Le Bailly | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/nunito) |
| Quicksand | Andrew Paglinawan | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/quicksand) |
| Josefin Sans | Santiago Orozco | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/josefinsans) |
| Barlow Condensed | Jeremy Tribby | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/barlowcondensed) |
| Space Grotesk | Florian Karsten | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/spacegrotesk) |
| Syne | Bonjour Monde, Lucas Descroix, George Triantafyllakos | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/syne) |
| Urbanist | Corey Hu | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/urbanist) |
| Lexend | Bonnie Shaver-Troup, Thomas Jockin, Santiago Orozco, Héctor Gómez, Superunion | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/lexend) |
| Figtree | Erik Kennedy | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/figtree) |
| Gelasio | Eben Sorkin | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/gelasio) |
| Libre Baskerville | Impallari Type | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/librebaskerville) |
| Bodoni Moda | Owen Earl | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/bodonimoda) |
| Playfair Display | Claus Eggers Sørensen | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/playfairdisplay) |
| Lora | Cyreal | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/lora) |
| Cormorant Garamond | Christian Thalmann | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/cormorantgaramond) |
| EB Garamond | Georg Duffner, Octavio Pardo | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/ebgaramond) |
| Cinzel | Natanael Gama | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/cinzel) |
| Abril Fatface | TypeTogether | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/abrilfatface) |
| DM Serif Display | Colophon Foundry | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/dmserifdisplay) |
| Prata | Cyreal | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/prata) |
| Yeseva One | Jovanny Lemonad | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/yesevaone) |
| Roboto Slab | Christian Robertson | Apache 2.0 | [google/fonts](https://github.com/google/fonts/tree/main/apache/robotoslab) |
| Zilla Slab | Typotheque | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/zillaslab) |
| Alfa Slab One | JM Solé | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/alfaslabone) |
| Ultra | Astigmatic | Apache 2.0 | [google/fonts](https://github.com/google/fonts/tree/main/apache/ultra) |
| Anton | Vernon Adams | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/anton) |
| Archivo Black | Omnibus-Type | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/archivoblack) |
| Bowlby One | Vernon Adams | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/bowlbyone) |
| Passion One | Fontstage | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/passionone) |
| Righteous | Astigmatic | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/righteous) |
| Bungee | David Jonathan Ross | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/bungee) |
| Titan One | Rodrigo Fuenzalida | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/titanone) |
| Fredoka | Milena Brandão, Hafontia | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/fredoka) |
| Lilita One | Juan Montoreano | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/lilitaone) |
| Black Ops One | James Grieshaber, Eben Sorkin | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/blackopsone) |
| Russo One | Jovanny Lemonad | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/russoone) |
| Staatliches | Brian LaRossa, Erica Carras | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/staatliches) |
| Teko | Indian Type Foundry | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/teko) |
| Unbounded | NaN | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/unbounded) |
| Rammetto One | Vernon Adams | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/rammettoone) |
| Baloo 2 | Ek Type | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/baloo2) |
| Chango | Fontstage | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/chango) |
| Modak | Ek Type | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/modak) |
| Comic Neue | Craig Rozynski, Hrant Papazian | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/comicneue) |
| Bangers | Vernon Adams | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/bangers) |
| Luckiest Guy | Astigmatic | Apache 2.0 | [google/fonts](https://github.com/google/fonts/tree/main/apache/luckiestguy) |
| Knewave | Tyler Finck | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/knewave) |
| Sniglet | Multiple Designers | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/sniglet) |
| Permanent Marker | Font Diner | Apache 2.0 | [google/fonts](https://github.com/google/fonts/tree/main/apache/permanentmarker) |
| Caveat | Impallari Type | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/caveat) |
| Kalam | Indian Type Foundry | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/kalam) |
| Patrick Hand | Patrick Wagesreiter | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/patrickhand) |
| Shadows Into Light | Kimberly Geswein | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/shadowsintolight) |
| Indie Flower | Kimberly Geswein | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/indieflower) |
| Gloria Hallelujah | Kimberly Geswein | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/gloriahallelujah) |
| Covered By Your Grace | Kimberly Geswein | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/coveredbyyourgrace) |
| Rock Salt | Sideshow | Apache 2.0 | [google/fonts](https://github.com/google/fonts/tree/main/apache/rocksalt) |
| Amatic SC | Vernon Adams, Ben Nathan, Thomas Jockin | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/amaticsc) |
| Reenie Beanie | James Grieshaber | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/reeniebeanie) |
| Caveat Brush | Impallari Type | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/caveatbrush) |
| Pacifico | Vernon Adams, Jacques Le Bailly, Botjo Nikoltchev, Ani Petrova | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/pacifico) |
| Lobster | Impallari Type | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/lobster) |
| Dancing Script | Impallari Type | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/dancingscript) |
| Great Vibes | Robert Leuschke | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/greatvibes) |
| Sacramento | Astigmatic | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/sacramento) |
| Satisfy | Sideshow | Apache 2.0 | [google/fonts](https://github.com/google/fonts/tree/main/apache/satisfy) |
| Yellowtail | Astigmatic | Apache 2.0 | [google/fonts](https://github.com/google/fonts/tree/main/apache/yellowtail) |
| Parisienne | Astigmatic | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/parisienne) |
| Kaushan Script | Impallari Type | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/kaushanscript) |
| JetBrains Mono | JetBrains, Philipp Nurullin, Konstantin Bulenkov | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/jetbrainsmono) |
| Cousine | Steve Matteson | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/cousine) |
| Courier Prime | Alan Dague-Greene | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/courierprime) |
| Special Elite | Astigmatic | Apache 2.0 | [google/fonts](https://github.com/google/fonts/tree/main/apache/specialelite) |
| Cutive Mono | Vernon Adams | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/cutivemono) |
| Space Mono | Colophon Foundry | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/spacemono) |
| VT323 | Peter Hull | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/vt323) |
| Press Start 2P | CodeMan38 | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/pressstart2p) |
| Audiowide | Astigmatic | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/audiowide) |
| Orbitron | Matt McInerney | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/orbitron) |
| Limelight | Nicole Fally, Sorkin Type | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/limelight) |
| Shrikhand | Jonny Pinhorn | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/shrikhand) |
| Bungee Shade | David Jonathan Ross | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/bungeeshade) |
| Monoton | Vernon Adams | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/monoton) |
| Silkscreen | Jason Kottke | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/silkscreen) |
| UnifrakturMaguntia | j. \'mach\' wust | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/unifrakturmaguntia) |
| Pirata One | Rodrigo Fuenzalida, Nicolas Massi | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/pirataone) |
| New Rocker | Impallari Type | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/newrocker) |
| Grenze Gotisch | Omnibus-Type | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/grenzegotisch) |
| Mountains of Christmas | Tart Workshop | Apache 2.0 | [google/fonts](https://github.com/google/fonts/tree/main/apache/mountainsofchristmas) |
| Creepster | Sideshow | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/creepster) |
| Nosifer | Typomondo | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/nosifer) |
| Butcherman | Typomondo | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/butcherman) |
| Eater | Typomondo | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/eater) |
| Emilys Candy | Neapolitan | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/emilyscandy) |
| Henny Penny | Brownfox | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/hennypenny) |
| Cherry Bomb One | Satsuyako | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/cherrybombone) |
| Noto Sans JP | Google | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/notosansjp) |
| GFS Didot | Greek Font Society | SIL OFL 1.1 | [google/fonts](https://github.com/google/fonts/tree/main/ofl/gfsdidot) |
<!-- /fonts -->

## Programs

FFmpeg, Node.js, eSpeak NG and the libraries they use are described in the [README](../README.md).
