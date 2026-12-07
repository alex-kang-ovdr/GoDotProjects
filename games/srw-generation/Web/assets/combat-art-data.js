/**
 * SRW V combat-art additions, 2026-12-06.
 * Original raster bytes are preserved. No generated/repainted imagery.
 * Source-pixel registrations and web cutin motion are reconstructed presentation.
 * IMPORTANT: socket overrides are valid only for their exact `asset` ID.
 * `focus` and sockets are absolute source pixels; crop is [x,y,width,height].
 */

export const COMBAT_RASTER_ASSETS = Object.freeze({
  "combat_pilots_pid_MHERO_bustup": {
    "key": "combat_pilots_pid_MHERO_bustup",
    "file": "combat-original/pilots/pid_MHERO-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_MHERO-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/soji",
    "width": 892,
    "height": 1044,
    "crop": [
      0,
      0,
      892,
      1044
    ],
    "anchor": [
      446,
      1043
    ],
    "bytes": 280964,
    "sha256": "035b4b4b191d953039ba729ec1f4018940365a5649707ef26ba42987dfe62ece",
    "alphaBounds": [
      0,
      0,
      892,
      1044
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_FHERO_bustup": {
    "key": "combat_pilots_pid_FHERO_bustup",
    "file": "combat-original/pilots/pid_FHERO-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_FHERO-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/chitose",
    "width": 590,
    "height": 1041,
    "crop": [
      0,
      0,
      590,
      1041
    ],
    "anchor": [
      295,
      1040
    ],
    "bytes": 269570,
    "sha256": "664c0fe3704cf042d2a5bae2d9b907b495356b863c6d7225b9a58ea6e59e9540",
    "alphaBounds": [
      0,
      0,
      590,
      1041
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_KAPPE_bustup": {
    "key": "combat_pilots_pid_KAPPE_bustup",
    "file": "combat-original/pilots/pid_KAPPE-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_KAPPE-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/kappei",
    "width": 514,
    "height": 830,
    "crop": [
      0,
      0,
      514,
      830
    ],
    "anchor": [
      257,
      829
    ],
    "bytes": 91392,
    "sha256": "c233a73955582eb0f0664393b5c9d5430a3403971b41eb3f5ff1a8bc26e4f740",
    "alphaBounds": [
      0,
      0,
      514,
      830
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_BANJO_bustup": {
    "key": "combat_pilots_pid_BANJO_bustup",
    "file": "combat-original/pilots/pid_BANJO-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_BANJO-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/banjo",
    "width": 744,
    "height": 1085,
    "crop": [
      0,
      0,
      744,
      1085
    ],
    "anchor": [
      372,
      1084
    ],
    "bytes": 132972,
    "sha256": "4cce2e5d9091d81b909ab6889724c308703c45dac2487236ba2f971eedc9693c",
    "alphaBounds": [
      0,
      0,
      744,
      1085
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_JUDO_bustup": {
    "key": "combat_pilots_pid_JUDO_bustup",
    "file": "combat-original/pilots/pid_JUDO-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_JUDO-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/judau",
    "width": 728,
    "height": 891,
    "crop": [
      0,
      0,
      728,
      891
    ],
    "anchor": [
      364,
      890
    ],
    "bytes": 96078,
    "sha256": "4af330a2d03184003991c4404509e15a269cb6bc63781e6657ee599a273a2fe9",
    "alphaBounds": [
      0,
      0,
      728,
      891
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_AMRO_bustup": {
    "key": "combat_pilots_pid_AMRO_bustup",
    "file": "combat-original/pilots/pid_AMRO-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_AMRO-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/amuro",
    "width": 671,
    "height": 1025,
    "crop": [
      0,
      0,
      671,
      1025
    ],
    "anchor": [
      335,
      1024
    ],
    "bytes": 134556,
    "sha256": "6fbb79e7b796fad685eb7faf4be9139003bbe23879520346d039e95aa28a3434",
    "alphaBounds": [
      0,
      0,
      671,
      1025
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_HASA_bustup": {
    "key": "combat_pilots_pid_HASA_bustup",
    "file": "combat-original/pilots/pid_HASA-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_HASA-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/hathaway",
    "width": 587,
    "height": 922,
    "crop": [
      0,
      0,
      587,
      922
    ],
    "anchor": [
      293,
      921
    ],
    "bytes": 88904,
    "sha256": "1bb960b0d4cc1d9ecfdb74f1167079779d9379d4931b864300511b4b83fc9528",
    "alphaBounds": [
      0,
      0,
      587,
      922
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_SIN_bustup": {
    "key": "combat_pilots_pid_SIN_bustup",
    "file": "combat-original/pilots/pid_SIN-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_SIN-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/shinn",
    "width": 655,
    "height": 974,
    "crop": [
      0,
      0,
      655,
      974
    ],
    "anchor": [
      327,
      973
    ],
    "bytes": 127388,
    "sha256": "00c3a452c63b91006fa77aa8e173d170c8480e653960a640a030e30b1d419219",
    "alphaBounds": [
      0,
      0,
      655,
      974
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_KIRA_bustup": {
    "key": "combat_pilots_pid_KIRA_bustup",
    "file": "combat-original/pilots/pid_KIRA-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_KIRA-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/kira",
    "width": 641,
    "height": 1008,
    "crop": [
      0,
      0,
      641,
      1008
    ],
    "anchor": [
      320,
      1007
    ],
    "bytes": 151730,
    "sha256": "de8334821d26dc142c9763743e169e1fc2de9662842ac906ade2046e5a911b99",
    "alphaBounds": [
      0,
      0,
      641,
      1008
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_SETSUNA_bustup": {
    "key": "combat_pilots_pid_SETSUNA_bustup",
    "file": "combat-original/pilots/pid_SETSUNA-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_SETSUNA-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/setsuna",
    "width": 663,
    "height": 1006,
    "crop": [
      0,
      0,
      663,
      1006
    ],
    "anchor": [
      331,
      1005
    ],
    "bytes": 98632,
    "sha256": "ccbbe5e5f0a08937bb9e677b06cd9fcc9cae6833346a5d89308229a98efd750b",
    "alphaBounds": [
      0,
      0,
      663,
      1006
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_BANAZI_bustup": {
    "key": "combat_pilots_pid_BANAZI_bustup",
    "file": "combat-original/pilots/pid_BANAZI-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_BANAZI-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/banagher",
    "width": 730,
    "height": 978,
    "crop": [
      0,
      0,
      730,
      978
    ],
    "anchor": [
      365,
      977
    ],
    "bytes": 203920,
    "sha256": "a2c942365308cfc1a8ea5f421481600c3cb2c9b88a03814b8c12ae71f750aef0",
    "alphaBounds": [
      0,
      0,
      730,
      978
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_MAITO_bustup": {
    "key": "combat_pilots_pid_MAITO_bustup",
    "file": "combat-original/pilots/pid_MAITO-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_MAITO-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/maito",
    "width": 753,
    "height": 1005,
    "crop": [
      0,
      0,
      753,
      1005
    ],
    "anchor": [
      376,
      1004
    ],
    "bytes": 212252,
    "sha256": "c58d434dc8083017611dfbb887a0322662f024aeaf0e858d7b1c1699befecc97",
    "alphaBounds": [
      0,
      0,
      753,
      1005
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_RURI_bustup": {
    "key": "combat_pilots_pid_RURI_bustup",
    "file": "combat-original/pilots/pid_RURI-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_RURI-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/ruri",
    "width": 669,
    "height": 828,
    "crop": [
      0,
      0,
      669,
      828
    ],
    "anchor": [
      334,
      827
    ],
    "bytes": 224952,
    "sha256": "5337037e1af51a0b6fd0120d053506f60949b2d707c608f348650e14ce4ecfd6",
    "alphaBounds": [
      0,
      0,
      669,
      828
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_RYOUMA_bustup": {
    "key": "combat_pilots_pid_RYOUMA_bustup",
    "file": "combat-original/pilots/pid_RYOUMA-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_RYOUMA-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/ryo-getter-robo",
    "width": 1052,
    "height": 1116,
    "crop": [
      0,
      0,
      1052,
      1116
    ],
    "anchor": [
      526,
      1115
    ],
    "bytes": 290206,
    "sha256": "179b7d39e55da7e3bab17f79a623b6dfc5db42ba964bb8bf0ff8f490d3baa887",
    "alphaBounds": [
      0,
      0,
      1052,
      1116
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_TETUYA_bustup": {
    "key": "combat_pilots_pid_TETUYA_bustup",
    "file": "combat-original/pilots/pid_TETUYA-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_TETUYA-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/tetsuya-tsurugi",
    "width": 968,
    "height": 1055,
    "crop": [
      0,
      0,
      968,
      1055
    ],
    "anchor": [
      484,
      1054
    ],
    "bytes": 126224,
    "sha256": "096b207f01fad00c1f55982a2e677616f4d5be26e18252e8ed1b0a7dac9f69cd",
    "alphaBounds": [
      0,
      0,
      968,
      1055
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_KOUZI_bustup": {
    "key": "combat_pilots_pid_KOUZI_bustup",
    "file": "combat-original/pilots/pid_KOUZI-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_KOUZI-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/koji",
    "width": 646,
    "height": 987,
    "crop": [
      0,
      0,
      646,
      987
    ],
    "anchor": [
      323,
      986
    ],
    "bytes": 95934,
    "sha256": "66fb3d1059f231ec255c35a256aa59278e68f4cb6ece6294ac406f73209d6702",
    "alphaBounds": [
      0,
      0,
      646,
      987
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_SOSUKE_bustup": {
    "key": "combat_pilots_pid_SOSUKE_bustup",
    "file": "combat-original/pilots/pid_SOSUKE-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_SOSUKE-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/sousuke",
    "width": 714,
    "height": 1009,
    "crop": [
      0,
      0,
      714,
      1009
    ],
    "anchor": [
      357,
      1008
    ],
    "bytes": 135038,
    "sha256": "ac749f56244386472d4cba78037b081a02321134f87b9bf9a6cacea3c4e6f1b7",
    "alphaBounds": [
      0,
      0,
      714,
      1009
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_TESSA_bustup": {
    "key": "combat_pilots_pid_TESSA_bustup",
    "file": "combat-original/pilots/pid_TESSA-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_TESSA-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/tessa",
    "width": 543,
    "height": 913,
    "crop": [
      0,
      0,
      543,
      913
    ],
    "anchor": [
      271,
      912
    ],
    "bytes": 168354,
    "sha256": "bd8dc322c2d6ab1fef34f63555d38ac08b3a4aee5f2624c0332147b4ddad350c",
    "alphaBounds": [
      0,
      0,
      543,
      913
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_SINZI_bustup": {
    "key": "combat_pilots_pid_SINZI_bustup",
    "file": "combat-original/pilots/pid_SINZI-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_SINZI-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/shinji",
    "width": 562,
    "height": 877,
    "crop": [
      0,
      0,
      562,
      877
    ],
    "anchor": [
      281,
      876
    ],
    "bytes": 78712,
    "sha256": "3d5fc5134d973c306c09c28d44168dd085e6286c797429482eef7c1e64c96e9d",
    "alphaBounds": [
      0,
      0,
      562,
      877
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_pilots_pid_ANJ_bustup": {
    "key": "combat_pilots_pid_ANJ_bustup",
    "file": "combat-original/pilots/pid_ANJ-bustup.webp",
    "role": "cutin",
    "provenance": "game-original",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_ANJ-bustup.webp",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/ange",
    "width": 601,
    "height": 1022,
    "crop": [
      0,
      0,
      601,
      1022
    ],
    "anchor": [
      300,
      1021
    ],
    "bytes": 176652,
    "sha256": "b2eebab6b743627d3b2f2057ed8fd112f27436f7676296041d5b987339034d5d",
    "alphaBounds": [
      0,
      0,
      601,
      1022
    ],
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_official_18_ss03_03": {
    "key": "combat_official_18_ss03_03",
    "file": "combat-original/official/18_ss03_03.jpg",
    "role": "cutin",
    "provenance": "official",
    "source": "https://srw-v.suparobo.jp/images/character/18/ss/ss03_03.jpg",
    "sourcePage": "https://srw-v.suparobo.jp/character/18.php",
    "width": 888,
    "height": 500,
    "crop": [
      0,
      0,
      888,
      500
    ],
    "anchor": [
      444,
      499
    ],
    "bytes": 40207,
    "sha256": "34ace2059a5d9a8fc9792470b464f62239ee3a60df3279b976e65eaa465d9688",
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_official_18_ss01_04": {
    "key": "combat_official_18_ss01_04",
    "file": "combat-original/official/18_ss01_04.jpg",
    "role": "cutin",
    "provenance": "official",
    "source": "https://srw-v.suparobo.jp/images/character/18/ss/ss01_04.jpg",
    "sourcePage": "https://srw-v.suparobo.jp/character/18.php",
    "width": 888,
    "height": 500,
    "crop": [
      0,
      0,
      888,
      500
    ],
    "anchor": [
      444,
      499
    ],
    "bytes": 108037,
    "sha256": "d038a72f155ae87ea852d04ef26f096ff2681f2168d979e341e1a055880eea92",
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_official_11_ss01_02": {
    "key": "combat_official_11_ss01_02",
    "file": "combat-original/official/11_ss01_02.jpg",
    "role": "cutin",
    "provenance": "official",
    "source": "https://srw-v.suparobo.jp/images/character/11/ss/ss01_02.jpg",
    "sourcePage": "https://srw-v.suparobo.jp/character/11.php",
    "width": 888,
    "height": 500,
    "crop": [
      0,
      0,
      888,
      500
    ],
    "anchor": [
      444,
      499
    ],
    "bytes": 155708,
    "sha256": "9cc05ca56e591444c1e21bd7a1935ea59677d1f43e9d30da8b4c71214b87e573",
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_official_12_ss01_05": {
    "key": "combat_official_12_ss01_05",
    "file": "combat-original/official/12_ss01_05.jpg",
    "role": "cutin",
    "provenance": "official",
    "source": "https://srw-v.suparobo.jp/images/character/12/ss/ss01_05.jpg",
    "sourcePage": "https://srw-v.suparobo.jp/character/12.php",
    "width": 888,
    "height": 500,
    "crop": [
      0,
      0,
      888,
      500
    ],
    "anchor": [
      444,
      499
    ],
    "bytes": 82763,
    "sha256": "5aebb359b507b1e3d376d64b5fdf0536da64cebc41d3cae2932b9955056bbf18",
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_official_12_ss01_04": {
    "key": "combat_official_12_ss01_04",
    "file": "combat-original/official/12_ss01_04.jpg",
    "role": "cutin",
    "provenance": "official",
    "source": "https://srw-v.suparobo.jp/images/character/12/ss/ss01_04.jpg",
    "sourcePage": "https://srw-v.suparobo.jp/character/12.php",
    "width": 888,
    "height": 500,
    "crop": [
      0,
      0,
      888,
      500
    ],
    "anchor": [
      444,
      499
    ],
    "bytes": 115855,
    "sha256": "d431c97485358712e8f33eee44bdcf023013ff437be945706fc7e577a448d0ca",
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_official_14_ss02_02": {
    "key": "combat_official_14_ss02_02",
    "file": "combat-original/official/14_ss02_02.jpg",
    "role": "cutin",
    "provenance": "official",
    "source": "https://srw-v.suparobo.jp/images/character/14/ss/ss02_02.jpg",
    "sourcePage": "https://srw-v.suparobo.jp/character/14.php",
    "width": 888,
    "height": 500,
    "crop": [
      0,
      0,
      888,
      500
    ],
    "anchor": [
      444,
      499
    ],
    "bytes": 92423,
    "sha256": "d07742c9b2f926da9767998402f9f8a573b944af13abb673a707da304eb26898",
    "usage": "combat-cutin",
    "originalFilePreserved": true
  },
  "combat_official_19_ss01_03": {
    "key": "combat_official_19_ss01_03",
    "file": "combat-original/official/19_ss01_03.jpg",
    "role": "cutin",
    "provenance": "official",
    "source": "https://srw-v.suparobo.jp/images/character/19/ss/ss01_03.jpg",
    "sourcePage": "https://srw-v.suparobo.jp/character/19.php",
    "width": 888,
    "height": 500,
    "crop": [
      0,
      0,
      888,
      500
    ],
    "anchor": [
      444,
      499
    ],
    "bytes": 161155,
    "sha256": "8e886cea92998a0cafd7a47ee76f53990db27aaba87032d9857b69ff28aae1bc",
    "usage": "combat-cutin",
    "originalFilePreserved": true
  }
});

export const COMBAT_PILOT_CUTINS = Object.freeze({
  "akito": {
    "asset": "roster_pilots_pid_AKITO_bustup",
    "crop": [
      0,
      0,
      726,
      1067
    ],
    "kind": "game-bust",
    "focus": [
      375,
      326
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/akito",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_AKITO-bustup.webp",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": true,
    "notes": "Unmodified V bust-up artwork, visually inspected. Placement/pan/zoom is a web reconstruction; this bust is not claimed to be an original animated battle-cutin frame.",
    "sourcePageSha256": "9155787170323cd69ec8ee8f557959205a91fddc2b3dd3556a5234b7d729f334",
    "battleFrames": [
      {
        "asset": "combat_official_12_ss01_05",
        "crop": [
          190,
          0,
          530,
          400
        ],
        "kind": "official-battle-crop",
        "focus": [
          416,
          214
        ],
        "focusSpace": "source-pixels",
        "sourcePage": "https://srw-v.suparobo.jp/character/12.php",
        "sourceUrl": "https://srw-v.suparobo.jp/images/character/12/ss/ss01_05.jpg",
        "provenance": "official",
        "presentation": "reconstructed-combat-cutin",
        "originalAnimationFrame": true,
        "weaponIds": [
          "roster-black-selena-3",
          "black-selena-w03"
        ],
        "frameRole": "cockpit-cutin",
        "sourceSequenceFrame": "12_ss01_05",
        "reusedExistingAsset": false,
        "notes": "Official V Black Selena close-range hand-cannon sequence ss01_05. Helmet/face crop ends above dialogue text. Does not represent the Distortion Attack sequence."
      },
      {
        "asset": "combat_official_12_ss01_04",
        "crop": [
          0,
          0,
          888,
          397
        ],
        "kind": "official-battle-crop",
        "focus": [
          461,
          243
        ],
        "focusSpace": "source-pixels",
        "sourcePage": "https://srw-v.suparobo.jp/character/12.php",
        "sourceUrl": "https://srw-v.suparobo.jp/images/character/12/ss/ss01_04.jpg",
        "provenance": "official",
        "presentation": "reconstructed-combat-cutin",
        "originalAnimationFrame": true,
        "weaponIds": [
          "roster-black-selena-3",
          "black-selena-w03"
        ],
        "frameRole": "eye-closeup",
        "sourceSequenceFrame": "12_ss01_04",
        "reusedExistingAsset": false,
        "notes": "Official V Black Selena close-range hand-cannon sequence ss01_04. Single eye closeup, before ss01_05 in the source sequence. Lower dialogue text excluded."
      }
    ]
  },
  "yurika": {
    "asset": "roster_pilots_pid_YURIKA_bustup",
    "crop": [
      0,
      0,
      684,
      960
    ],
    "kind": "game-bust",
    "focus": [
      327,
      286
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/yurika",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_YURIKA-bustup.webp",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": true,
    "notes": "Unmodified V bust-up artwork, visually inspected. Placement/pan/zoom is a web reconstruction; this bust is not claimed to be an original animated battle-cutin frame."
  },
  "roux": {
    "asset": "roster_pilots_pid_LU_bustup",
    "crop": [
      0,
      0,
      679,
      948
    ],
    "kind": "game-bust",
    "focus": [
      301,
      269
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/roux",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_LU-bustup.webp",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": true,
    "notes": "Unmodified V bust-up artwork, visually inspected. Placement/pan/zoom is a web reconstruction; this bust is not claimed to be an original animated battle-cutin frame."
  },
  "kei": {
    "asset": "roster_pilots_pid_KEY_bustup",
    "crop": [
      0,
      0,
      700,
      964
    ],
    "kind": "game-bust",
    "focus": [
      292,
      297
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/kei",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_KEY-bustup.webp",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": true,
    "notes": "Unmodified V bust-up artwork, visually inspected. Placement/pan/zoom is a web reconstruction; this bust is not claimed to be an original animated battle-cutin frame."
  },
  "mondo": {
    "asset": "roster_pilots_pid_MOND_bustup",
    "crop": [
      0,
      0,
      578,
      857
    ],
    "kind": "game-bust",
    "focus": [
      231,
      262
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/mondo",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_MOND-bustup.webp",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": true,
    "notes": "Unmodified V bust-up artwork, visually inspected. Placement/pan/zoom is a web reconstruction; this bust is not claimed to be an original animated battle-cutin frame."
  },
  "iino": {
    "asset": "roster_pilots_pid_INO_bustup",
    "crop": [
      0,
      0,
      723,
      960
    ],
    "kind": "game-bust",
    "focus": [
      282,
      251
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/iino",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_INO-bustup.webp",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": true,
    "notes": "Unmodified V bust-up artwork, visually inspected. Placement/pan/zoom is a web reconstruction; this bust is not claimed to be an original animated battle-cutin frame."
  },
  "uchuta": {
    "asset": "roster_pilots_pid_UTYU_bustup",
    "crop": [
      0,
      0,
      542,
      878
    ],
    "kind": "game-bust",
    "focus": [
      200,
      239
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/uchuta",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_UTYU-bustup.webp",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": true,
    "notes": "Unmodified V bust-up artwork, visually inspected. Placement/pan/zoom is a web reconstruction; this bust is not claimed to be an original animated battle-cutin frame."
  },
  "mao": {
    "asset": "roster_pilots_pid_MAO_bustup",
    "crop": [
      0,
      0,
      913,
      956
    ],
    "kind": "game-bust",
    "focus": [
      541,
      256
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/works/full-metal-panic/full-metal-panic",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_MAO-bustup.webp",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": true,
    "notes": "Unmodified V bust-up artwork, visually inspected. Placement/pan/zoom is a web reconstruction; this bust is not claimed to be an original animated battle-cutin frame."
  },
  "hayato": {
    "asset": "roster_pilots_pid_HAYATO_bustup",
    "crop": [
      0,
      0,
      1066,
      1098
    ],
    "kind": "game-bust",
    "focus": [
      507,
      309
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/hayato",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_HAYATO-bustup.webp",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": true,
    "notes": "Unmodified V bust-up artwork, visually inspected. Placement/pan/zoom is a web reconstruction; this bust is not claimed to be an original animated battle-cutin frame.",
    "sourcePageSha256": "439c74f4e3ce467c11266e7fb3983d2c3692bc51d6a3f5333ce8b017e1fd5174"
  },
  "keiko": {
    "asset": "roster_pilots_pid_KEIKO_bustup",
    "crop": [
      0,
      0,
      475,
      1070
    ],
    "kind": "game-bust",
    "focus": [
      179,
      468
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/keiko",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_KEIKO-bustup.webp",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": true,
    "notes": "Unmodified V bust-up artwork, visually inspected. Placement/pan/zoom is a web reconstruction; this bust is not claimed to be an original animated battle-cutin frame."
  },
  "benkei": {
    "asset": "roster_pilots_pid_BENKEI_bustup",
    "crop": [
      0,
      0,
      1343,
      965
    ],
    "kind": "game-bust",
    "focus": [
      599,
      207
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/benkei",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_BENKEI-bustup.webp",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": true,
    "notes": "Unmodified V bust-up artwork, visually inspected. Placement/pan/zoom is a web reconstruction; this bust is not claimed to be an original animated battle-cutin frame.",
    "sourcePageSha256": "32365e2b27b60a146d766686dd1685ab67d72905104a9a59350443a4aa3b254d"
  },
  "andrew": {
    "asset": "roster_pilots_pid_BALT_bustup",
    "crop": [
      0,
      0,
      892,
      1067
    ],
    "kind": "game-bust",
    "focus": [
      418,
      309
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/waltfeld",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_BALT-bustup.webp",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": true,
    "notes": "Unmodified V bust-up artwork, visually inspected. Placement/pan/zoom is a web reconstruction; this bust is not claimed to be an original animated battle-cutin frame."
  },
  "soji": {
    "asset": "combat_pilots_pid_MHERO_bustup",
    "crop": [
      0,
      0,
      892,
      1044
    ],
    "kind": "game-bust",
    "focus": [
      386,
      280
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/soji",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_MHERO-bustup.webp",
    "sourcePageSha256": "6ee93b5d3527526b7d71ed57457f38e80a51a8e2cc327e0e346bad94b1f79f60",
    "sourceAlt": "ソウジ バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "chitose": {
    "asset": "combat_pilots_pid_FHERO_bustup",
    "crop": [
      0,
      0,
      590,
      1041
    ],
    "kind": "game-bust",
    "focus": [
      286,
      391
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/chitose",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_FHERO-bustup.webp",
    "sourcePageSha256": "b49bd63b73cec85e48ab862fc12213ffea99628b64cc8c39f1cf7bcacb4c2f0e",
    "sourceAlt": "チトセ バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "kappei": {
    "asset": "combat_pilots_pid_KAPPE_bustup",
    "crop": [
      0,
      0,
      514,
      830
    ],
    "kind": "game-bust",
    "focus": [
      185,
      252
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/kappei",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_KAPPE-bustup.webp",
    "sourcePageSha256": "f5be37e9a512f4fca58cbcd3a5390728468433cca7aa090e377b650e15c39474",
    "sourceAlt": "神勝平 バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "banjo": {
    "asset": "combat_pilots_pid_BANJO_bustup",
    "crop": [
      0,
      0,
      744,
      1085
    ],
    "kind": "game-bust",
    "focus": [
      269,
      337
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/banjo",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_BANJO-bustup.webp",
    "sourcePageSha256": "0aa038d25a90235a66288b4ede87a10a20165c45576efaa00b0f9fc284c9fd31",
    "sourceAlt": "破嵐万丈 バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "judau": {
    "asset": "combat_pilots_pid_JUDO_bustup",
    "crop": [
      0,
      0,
      728,
      891
    ],
    "kind": "game-bust",
    "focus": [
      326,
      257
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/judau",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_JUDO-bustup.webp",
    "sourcePageSha256": "2ceaf5fd15bf000555158c7d90cd5c9450ff30737124342cac10eb50ff1e52b0",
    "sourceAlt": "ジュドー バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "amuro": {
    "asset": "combat_pilots_pid_AMRO_bustup",
    "crop": [
      0,
      0,
      671,
      1025
    ],
    "kind": "game-bust",
    "focus": [
      289,
      264
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/amuro",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_AMRO-bustup.webp",
    "sourcePageSha256": "7e7b41a1325702442978c0bbb92c5783f489d37c27cc183c9ff32d6e5da4054b",
    "sourceAlt": "アムロ バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "hathaway": {
    "asset": "combat_pilots_pid_HASA_bustup",
    "crop": [
      0,
      0,
      587,
      922
    ],
    "kind": "game-bust",
    "focus": [
      207,
      258
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/hathaway",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_HASA-bustup.webp",
    "sourcePageSha256": "8808a777a2ea762895fc4596596a158a9c089a92fdafeb83f3298cd06a1ad1f2",
    "sourceAlt": "ハサウェイ バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "shinn": {
    "asset": "combat_pilots_pid_SIN_bustup",
    "crop": [
      0,
      0,
      655,
      974
    ],
    "kind": "game-bust",
    "focus": [
      284,
      290
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/shinn",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_SIN-bustup.webp",
    "sourcePageSha256": "cd875fc7cbef91bfecd3d37f14274b8985a9e70593ca15cb2065f758dca127d7",
    "sourceAlt": "シン バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "kira": {
    "asset": "combat_pilots_pid_KIRA_bustup",
    "crop": [
      0,
      0,
      641,
      1008
    ],
    "kind": "game-bust",
    "focus": [
      248,
      291
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/kira",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_KIRA-bustup.webp",
    "sourcePageSha256": "1ae39a649e81516fba85f23132f112fc634d34efb3d0a1eafe64c49bdcb3b0ef",
    "sourceAlt": "キラ バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "setsuna": {
    "asset": "combat_pilots_pid_SETSUNA_bustup",
    "crop": [
      0,
      0,
      663,
      1006
    ],
    "kind": "game-bust",
    "focus": [
      286,
      283
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/setsuna",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_SETSUNA-bustup.webp",
    "sourcePageSha256": "98541aea18bbe23df63e57b1eb78d91daa5e2dac75195339eccfab5864b919cf",
    "sourceAlt": "刹那 バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "banagher": {
    "asset": "combat_pilots_pid_BANAZI_bustup",
    "crop": [
      0,
      0,
      730,
      978
    ],
    "kind": "game-bust",
    "focus": [
      291,
      267
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/banagher",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_BANAZI-bustup.webp",
    "sourcePageSha256": "c446340b1f6d6576890890b05161bee9e85aed6bb1b5ef1f219dd6b518b43acb",
    "sourceAlt": "バナージ バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "maito": {
    "asset": "combat_pilots_pid_MAITO_bustup",
    "crop": [
      0,
      0,
      753,
      1005
    ],
    "kind": "game-bust",
    "focus": [
      390,
      338
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/maito",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_MAITO-bustup.webp",
    "sourcePageSha256": "cbaba0b915df96345adfd85823f557bed12ff98beb46ed9f813d5a852f3e2106",
    "sourceAlt": "舞人 バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied.",
    "battleFrames": [
      {
        "asset": "combat_official_11_ss01_02",
        "crop": [
          200,
          14,
          490,
          365
        ],
        "kind": "official-battle-crop",
        "focus": [
          443,
          137
        ],
        "focusSpace": "source-pixels",
        "sourcePage": "https://srw-v.suparobo.jp/character/11.php",
        "sourceUrl": "https://srw-v.suparobo.jp/images/character/11/ss/ss01_02.jpg",
        "provenance": "official",
        "presentation": "reconstructed-combat-cutin",
        "originalAnimationFrame": true,
        "weaponIds": [
          "roster-mightgaine-3",
          "mightgaine-w03"
        ],
        "frameRole": "cockpit-cutin",
        "sourceSequenceFrame": "11_ss01_02",
        "reusedExistingAsset": false,
        "notes": "Official V Mightgaine Dourinken sequence ss01_02. Pilot and cockpit controls; no dialogue text. Specific to the observed Dourinken scene, not Signal Beam."
      }
    ]
  },
  "ruri": {
    "asset": "combat_pilots_pid_RURI_bustup",
    "crop": [
      0,
      0,
      669,
      828
    ],
    "kind": "game-bust",
    "focus": [
      319,
      233
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/ruri",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_RURI-bustup.webp",
    "sourcePageSha256": "a00b35ef7559d2fc1038f0e0e595655e36dc23f0c2d0708bb1bbbf9342ecff3d",
    "sourceAlt": "ルリ バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "ryo-getter-robo": {
    "asset": "combat_pilots_pid_RYOUMA_bustup",
    "crop": [
      0,
      0,
      1052,
      1116
    ],
    "kind": "game-bust",
    "focus": [
      461,
      354
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/ryo-getter-robo",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_RYOUMA-bustup.webp",
    "sourcePageSha256": "dc85c376d3667b8677463813f672b40952b452620fb5988e48707e9120bcddde",
    "sourceAlt": "竜馬 バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied.",
    "battleFrames": [
      {
        "asset": "ryomaCutin",
        "crop": [
          3,
          3,
          882,
          395
        ],
        "kind": "official-battle-crop",
        "focus": [
          487,
          283
        ],
        "focusSpace": "source-pixels",
        "sourcePage": "https://srw-v.suparobo.jp/character/13.php",
        "sourceUrl": "https://srw-v.suparobo.jp/images/character/13/ss/ss02_01.jpg",
        "provenance": "official",
        "presentation": "reconstructed-combat-cutin",
        "originalAnimationFrame": true,
        "weaponIds": [
          "getterbeam",
          "roster-getter-6",
          "getter-w06"
        ],
        "frameRole": "pilot-cutin",
        "sourceSequenceFrame": "13_ss02_01",
        "reusedExistingAsset": true,
        "notes": "Official V Shin Getter-1 Getter Beam sequence ss02_01. Existing official-ryoma-cutin.jpg has identical SHA256; reuse it. Crop ends at y=398 before the green dialogue HUD. Not the Getter Razor scene."
      }
    ]
  },
  "tetsuya-tsurugi": {
    "asset": "combat_pilots_pid_TETUYA_bustup",
    "crop": [
      0,
      0,
      968,
      1055
    ],
    "kind": "game-bust",
    "focus": [
      408,
      298
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/tetsuya-tsurugi",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_TETUYA-bustup.webp",
    "sourcePageSha256": "270672b63bdefe1ba28ab1925efe1358942418491a41f4f9d47de3a01e57e0e9",
    "sourceAlt": "剣鉄也 バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied.",
    "battleFrames": [
      {
        "asset": "combat_official_14_ss02_02",
        "crop": [
          210,
          0,
          678,
          398
        ],
        "kind": "official-battle-crop",
        "focus": [
          439,
          152
        ],
        "focusSpace": "source-pixels",
        "sourcePage": "https://srw-v.suparobo.jp/character/14.php",
        "sourceUrl": "https://srw-v.suparobo.jp/images/character/14/ss/ss02_02.jpg",
        "provenance": "official",
        "presentation": "reconstructed-combat-cutin",
        "originalAnimationFrame": true,
        "weaponIds": [
          "roster-great-mazinger-4",
          "great-mazinger-w04"
        ],
        "frameRole": "pilot-cutin",
        "sourceSequenceFrame": "14_ss02_02",
        "reusedExistingAsset": false,
        "notes": "Official V Great Mazinger Breast Burn sequence ss02_02. Helmeted Tetsuya; crop excludes the green dialogue HUD. Do not use as Emperor G Great Blaster footage."
      }
    ]
  },
  "koji": {
    "asset": "combat_pilots_pid_KOUZI_bustup",
    "crop": [
      0,
      0,
      646,
      987
    ],
    "kind": "game-bust",
    "focus": [
      266,
      296
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/koji",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_KOUZI-bustup.webp",
    "sourcePageSha256": "82e103dfac9f0881e03c98f05424661ac835925078c039d98e7a3ef2dc1b0254",
    "sourceAlt": "甲児 バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "sousuke": {
    "asset": "combat_pilots_pid_SOSUKE_bustup",
    "crop": [
      0,
      0,
      714,
      1009
    ],
    "kind": "game-bust",
    "focus": [
      336,
      278
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/sousuke",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_SOSUKE-bustup.webp",
    "sourcePageSha256": "78be31bf16f85588d750a19ccead6246190b9bc5dddc97cb13cb1960fdd9f9f2",
    "sourceAlt": "宗介 バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "tessa": {
    "asset": "combat_pilots_pid_TESSA_bustup",
    "crop": [
      0,
      0,
      543,
      913
    ],
    "kind": "game-bust",
    "focus": [
      270,
      285
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/tessa",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_TESSA-bustup.webp",
    "sourcePageSha256": "fcfbfdbdf717a7e58db97cdc34b3b06e6ad190e28305023ada4810c6d6cbaa44",
    "sourceAlt": "テッサ バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "shinji": {
    "asset": "combat_pilots_pid_SINZI_bustup",
    "crop": [
      0,
      0,
      562,
      877
    ],
    "kind": "game-bust",
    "focus": [
      267,
      254
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/shinji",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_SINZI-bustup.webp",
    "sourcePageSha256": "6f5ae36348c448bc2dc8ca8aee0ec0f2f28af01934b17f5d01acbfddf75f15f4",
    "sourceAlt": "シンジ バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied."
  },
  "ange": {
    "asset": "combat_pilots_pid_ANJ_bustup",
    "crop": [
      0,
      0,
      601,
      1022
    ],
    "kind": "game-bust",
    "focus": [
      314,
      397
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw.waterbeetles.dev/ja/pilots/ange",
    "sourceUrl": "https://srw-assets.waterbeetles.dev/srw_v/pilots/pid_ANJ-bustup.webp",
    "sourcePageSha256": "73664968d4e7cb1582a0567292d6cfad706c54dcfd947d8922b4d91d7f30e046",
    "sourceAlt": "アンジュ バストアップ — スーパーロボット大戦V",
    "provenance": "game-original",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": false,
    "notes": "Unmodified V bust-up artwork found in an actual V-labelled img element on the source page, then visually inspected. Placement/pan/zoom is a web reconstruction; no battle animation timing is implied.",
    "battleFrames": [
      {
        "asset": "combat_official_19_ss01_03",
        "crop": [
          122,
          0,
          675,
          398
        ],
        "kind": "official-battle-crop",
        "focus": [
          374,
          221
        ],
        "focusSpace": "source-pixels",
        "sourcePage": "https://srw-v.suparobo.jp/character/19.php",
        "sourceUrl": "https://srw-v.suparobo.jp/images/character/19/ss/ss01_03.jpg",
        "provenance": "official",
        "presentation": "reconstructed-combat-cutin",
        "originalAnimationFrame": true,
        "weaponIds": [
          "roster-villkiss-7",
          "villkiss-w07"
        ],
        "frameRole": "pilot-closeup",
        "sourceSequenceFrame": "19_ss01_03",
        "reusedExistingAsset": false,
        "notes": "Official V Villkiss high-mobility attack sequence ss01_03. Pilot face closeup above dialogue text. This is not the handgun cutin from the separate Charge sequence ss02."
      }
    ]
  },
  "nine": {
    "asset": "roster_official_original_chara04",
    "crop": [
      0,
      0,
      452,
      603
    ],
    "kind": "official-character-art",
    "focus": [
      195,
      94
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw-v.suparobo.jp/character/original.php",
    "sourceUrl": "https://srw-v.suparobo.jp/images/character/original/chara04.png",
    "provenance": "official",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": false,
    "reusedExistingAsset": true,
    "notes": "Official V character illustration of Nine, viewed directly and reused unchanged. This is character art, not an original combat animation frame."
  },
  "okita": {
    "asset": "combat_official_18_ss03_03",
    "crop": [
      0,
      0,
      888,
      394
    ],
    "kind": "official-battle-crop",
    "focus": [
      449,
      221
    ],
    "focusSpace": "source-pixels",
    "sourcePage": "https://srw-v.suparobo.jp/character/18.php",
    "sourceUrl": "https://srw-v.suparobo.jp/images/character/18/ss/ss03_03.jpg",
    "provenance": "official",
    "presentation": "reconstructed-combat-cutin",
    "originalAnimationFrame": true,
    "weaponIds": [
      "roster-space-battleship-yamato-6",
      "space-battleship-yamato-w06"
    ],
    "frameRole": "captain-cutin",
    "sourceSequenceFrame": "18_ss03_03",
    "reusedExistingAsset": false,
    "notes": "Official V Yamato full-salvo sequence ss03_03. Captain upper-body cutin only; all dialogue/name/HUD pixels below y=402 excluded. Not a wave-motion gun shot.",
    "battleFrames": [
      {
        "asset": "combat_official_18_ss03_03",
        "crop": [
          0,
          0,
          888,
          394
        ],
        "kind": "official-battle-crop",
        "focus": [
          449,
          221
        ],
        "focusSpace": "source-pixels",
        "sourcePage": "https://srw-v.suparobo.jp/character/18.php",
        "sourceUrl": "https://srw-v.suparobo.jp/images/character/18/ss/ss03_03.jpg",
        "provenance": "official",
        "presentation": "reconstructed-combat-cutin",
        "originalAnimationFrame": true,
        "weaponIds": [
          "roster-space-battleship-yamato-6",
          "space-battleship-yamato-w06"
        ],
        "frameRole": "captain-cutin",
        "sourceSequenceFrame": "18_ss03_03",
        "reusedExistingAsset": false,
        "notes": "Official V Yamato full-salvo sequence ss03_03. Captain upper-body cutin only; all dialogue/name/HUD pixels below y=402 excluded. Not a wave-motion gun shot."
      },
      {
        "asset": "combat_official_18_ss01_04",
        "crop": [
          196,
          18,
          680,
          374
        ],
        "kind": "official-battle-crop",
        "focus": [
          528,
          204
        ],
        "focusSpace": "source-pixels",
        "sourcePage": "https://srw-v.suparobo.jp/character/18.php",
        "sourceUrl": "https://srw-v.suparobo.jp/images/character/18/ss/ss01_04.jpg",
        "provenance": "official",
        "presentation": "reconstructed-combat-cutin",
        "originalAnimationFrame": true,
        "weaponIds": [
          "roster-space-battleship-yamato-4",
          "space-battleship-yamato-w04"
        ],
        "frameRole": "captain-closeup",
        "sourceSequenceFrame": "18_ss01_04",
        "reusedExistingAsset": false,
        "notes": "Official V Yamato shock-cannon sequence ss01_04. Face closeup crop ends at y=392, above the lower HUD and dialogue portrait. No association with other Yamato weapons is asserted."
      }
    ]
  }
});

export const COMBAT_SOCKET_OVERRIDES = Object.freeze({
  "space-battleship-yamato": {
    "asset": "roster_units_rid_YMT_0_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_YMT_0-art.webp",
    "sourceFile": "roster/units/rid_YMT_0-art.webp",
    "sourceSha256": "eaee815ff2adead748542eaad3a2f2d9788e23b6e49f0d09459637c65558da38",
    "sourceSize": [
      803,
      412
    ],
    "crop": [
      0,
      0,
      803,
      412
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        350,
        140
      ],
      "muzzle2": [
        422,
        125
      ],
      "muzzle3": [
        502,
        122
      ],
      "weapon": [
        390,
        151
      ],
      "waveGun": [
        46,
        136
      ],
      "bow": [
        18,
        64
      ],
      "bridge": [
        550,
        108
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "803×412 V ship raster viewed directly. muzzle / muzzle2 / muzzle3 are the three visible forward deck turret groups; waveGun is the large lower bow opening, not the small upper bow hole. The wave-gun opening identity is corroborated by the official Yamato 2199 mechanical drawing; no animation frame is supplied by this registration. No humanoid chest/abdomen/hand socket is invented for this ship.",
    "supplementalIdentityReference": "https://www.yamato2199.net/about/images/mechanic/mechanic_p1.png",
    "supplementalIdentityLimit": "The 2199 mechanical design corroborates bow-opening identity only. No non-V image file is included and no V wave-gun motion/timing is claimed."
  },
  "vangnex": {
    "asset": "roster_units_rid_VANX_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_VANX-art.webp",
    "sourceFile": "roster/units/rid_VANX-art.webp",
    "sourceSha256": "fc0d378ea98f7d038ad12c6d6bd0d50f1b91cf9c17a59483cca8e237779ba3a6",
    "sourceSize": [
      412,
      292
    ],
    "crop": [
      0,
      0,
      412,
      292
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        8,
        235
      ],
      "weapon": [
        81,
        188
      ],
      "hand": [
        138,
        158
      ],
      "hand2": [
        311,
        192
      ],
      "head": [
        208,
        53
      ],
      "chest": [
        204,
        112
      ],
      "abdomen": [
        200,
        142
      ],
      "backpack": [
        345,
        108
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "412×292 V raster viewed directly. The long rifle extends toward the lower left; muzzle is its visible front opening. Rear black equipment is registered as backpack only, not a verified exhaust nozzle."
  },
  "vangray": {
    "asset": "roster_units_rid_VANGRI_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_VANGRI-art.webp",
    "sourceFile": "roster/units/rid_VANGRI-art.webp",
    "sourceSha256": "31c7f51277f8d0acfb935265a66e2c22326ea92d39413b6940dca4a7fcc97117",
    "sourceSize": [
      333,
      319
    ],
    "crop": [
      0,
      0,
      333,
      319
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        9,
        239
      ],
      "weapon": [
        55,
        196
      ],
      "hand": [
        108,
        165
      ],
      "hand2": [
        231,
        205
      ],
      "head": [
        162,
        99
      ],
      "chest": [
        152,
        132
      ],
      "abdomen": [
        150,
        166
      ],
      "backpack": [
        252,
        97
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "333×319 V raster viewed directly. The held rifle points down-left and its barrel ends at the lower-left tip. Chest and waist are registered separately from the weapon. The attack-specific large cannon seen in official battle screenshots is not present in this standing raster."
  },
  "granvang": {
    "asset": "roster_units_rid_GRNVNG_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_GRNVNG-art.webp",
    "sourceFile": "roster/units/rid_GRNVNG-art.webp",
    "sourceSha256": "a2871e59da654c68c5df3796bdce1005b96d18c9b6e0a3e1101f41c1aefb6109",
    "sourceSize": [
      298,
      350
    ],
    "crop": [
      0,
      0,
      298,
      350
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "weapon": [
        34,
        211
      ],
      "hand": [
        34,
        211
      ],
      "hand2": [
        207,
        218
      ],
      "head": [
        117,
        91
      ],
      "chest": [
        108,
        138
      ],
      "abdomen": [
        106,
        176
      ],
      "backpack": [
        195,
        75
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "298×350 V raster viewed directly. The visible weapon point is the forward fist. No barrel or exhaust is visibly open in this pose; no muzzle or thruster coordinate is asserted."
  },
  "grungust": {
    "asset": "roster_units_rid_GRGST_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_GRGST-art.webp",
    "sourceFile": "roster/units/rid_GRGST-art.webp",
    "sourceSha256": "018df4ff9ac0a374a2dea3a1300731b417c006bbefaefeca8fc6660a9c7acae0",
    "sourceSize": [
      388,
      369
    ],
    "crop": [
      0,
      0,
      388,
      369
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "weapon": [
        24,
        257
      ],
      "hand": [
        24,
        257
      ],
      "hand2": [
        291,
        185
      ],
      "head": [
        159,
        79
      ],
      "chest": [
        145,
        146
      ],
      "abdomen": [
        156,
        188
      ],
      "backpack": [
        276,
        117
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "388×369 V raster viewed directly. Forward hand and central gold chest detail are separate points. A sword is partially stowed behind the right side, so its blade tip is not used as a forward muzzle."
  },
  "huckebein": {
    "asset": "roster_units_rid_HYBIN_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_HYBIN-art.webp",
    "sourceFile": "roster/units/rid_HYBIN-art.webp",
    "sourceSha256": "74d53f231a018492900d5c9b92501e1732be156a8b3370e66bcb0d657d6fc6f8",
    "sourceSize": [
      224,
      312
    ],
    "crop": [
      0,
      0,
      224,
      312
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "weapon": [
        26,
        198
      ],
      "hand": [
        26,
        198
      ],
      "hand2": [
        169,
        199
      ],
      "head": [
        88,
        105
      ],
      "chest": [
        95,
        147
      ],
      "abdomen": [
        88,
        180
      ],
      "backpack": [
        190,
        41
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "224×312 V raster viewed directly. Both fists are visible, but no handheld rifle or black-hole cannon is drawn in this pose. Weapon uses the visible forward hand; no barrel position is invented."
  },
  "daitarn-3": {
    "asset": "roster_units_rid_DTN3_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_DTN3-art.webp",
    "sourceFile": "roster/units/rid_DTN3-art.webp",
    "sourceSha256": "fe4001a9686562876ee8a68876eeaa63a9c5040f1fb768543f6427620f7204c3",
    "sourceSize": [
      342,
      472
    ],
    "crop": [
      0,
      0,
      342,
      472
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "weapon": [
        55,
        311
      ],
      "hand": [
        55,
        311
      ],
      "hand2": [
        287,
        300
      ],
      "head": [
        147,
        111
      ],
      "chest": [
        146,
        200
      ],
      "abdomen": [
        151,
        275
      ],
      "backpack": [
        264,
        158
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "342×472 V raster viewed directly. head is specifically the red forehead sun jewel (Sun Attack origin), not the torso center. The visible pose carries no rifle."
  },
  "zeta-gundam": {
    "asset": "roster_units_rid_ZGN_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_ZGN-art.webp",
    "sourceFile": "roster/units/rid_ZGN-art.webp",
    "sourceSha256": "75238b5a2b79eb8bb4a6d6759f8e605adbcfe60f8c365325570d1119f1481c26",
    "sourceSize": [
      360,
      284
    ],
    "crop": [
      0,
      0,
      360,
      284
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        6,
        223
      ],
      "weapon": [
        71,
        183
      ],
      "hand": [
        145,
        153
      ],
      "hand2": [
        303,
        175
      ],
      "head": [
        198,
        73
      ],
      "chest": [
        211,
        115
      ],
      "abdomen": [
        204,
        151
      ],
      "backpack": [
        322,
        77
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "360×284 V raster viewed directly. Rifle barrel terminates at the lower-left pointed opening. The large right-side shield/back equipment is distinct from the torso."
  },
  "zz-gundam": {
    "asset": "roster_units_rid_ZZGD_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_ZZGD-art.webp",
    "sourceFile": "roster/units/rid_ZZGD-art.webp",
    "sourceSha256": "43a14f8eb1028d469e5593408dcbde153adc98cecc40be10dd7efd608877e41c",
    "sourceSize": [
      370,
      338
    ],
    "crop": [
      0,
      0,
      370,
      338
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        10,
        266
      ],
      "muzzle2": [
        45,
        284
      ],
      "weapon": [
        113,
        214
      ],
      "hand": [
        143,
        201
      ],
      "hand2": [
        292,
        202
      ],
      "head": [
        193,
        72
      ],
      "chest": [
        193,
        149
      ],
      "abdomen": [
        185,
        193
      ],
      "backpack": [
        270,
        69
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "370×338 V raster viewed directly. The two visible openings of the double beam rifle have independent source coordinates. head is the forehead cannon panel used by the Hi Mega Cannon, above the face."
  },
  "nu": {
    "asset": "roster_units_rid_NGD_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_NGD-art.webp",
    "sourceFile": "roster/units/rid_NGD-art.webp",
    "sourceSha256": "feb85a6a4e6b25ac0796133913008b344c77d8fcb4631efca301ef30d27614cd",
    "sourceSize": [
      387,
      364
    ],
    "crop": [
      0,
      0,
      387,
      364
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        6,
        295
      ],
      "weapon": [
        62,
        259
      ],
      "hand": [
        114,
        248
      ],
      "head": [
        165,
        164
      ],
      "chest": [
        176,
        214
      ],
      "abdomen": [
        175,
        243
      ],
      "backpack": [
        270,
        118
      ],
      "funnelRack": [
        248,
        70
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "387×364 V raster viewed directly. The held rifle's forward opening is low-left. Fin-funnel rack and the torso are explicitly distinct. funnelRack marks the visible stored rack, not a claim about an original launch trajectory."
  },
  "destiny-gundam": {
    "asset": "roster_units_rid_DSGD_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_DSGD-art.webp",
    "sourceFile": "roster/units/rid_DSGD-art.webp",
    "sourceSha256": "139b3ec86409f2d5bae71a10f2c6d71ce0c5bf332e75907eee3a5635506bf2ff",
    "sourceSize": [
      431,
      305
    ],
    "crop": [
      0,
      0,
      431,
      305
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        47,
        261
      ],
      "weapon": [
        106,
        210
      ],
      "hand": [
        168,
        181
      ],
      "hand2": [
        351,
        153
      ],
      "head": [
        255,
        90
      ],
      "chest": [
        262,
        129
      ],
      "abdomen": [
        253,
        162
      ],
      "backpack": [
        354,
        142
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "431×305 V raster viewed directly. The long down-left rifle barrel and the opposite palm/fist have separate coordinates. Wing artwork is not treated as a measured exhaust nozzle."
  },
  "strike-freedom-gundam": {
    "asset": "roster_units_rid_SFRGD_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_SFRGD-art.webp",
    "sourceFile": "roster/units/rid_SFRGD-art.webp",
    "sourceSha256": "9539ecccb74ad4c5813e58e3e1b347151be0c435886590b644169c4a5e3d7022",
    "sourceSize": [
      428,
      303
    ],
    "crop": [
      0,
      0,
      428,
      303
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        7,
        230
      ],
      "muzzle2": [
        306,
        273
      ],
      "weapon": [
        41,
        200
      ],
      "hand": [
        91,
        153
      ],
      "hand2": [
        245,
        194
      ],
      "head": [
        151,
        79
      ],
      "chest": [
        126,
        122
      ],
      "abdomen": [
        133,
        156
      ],
      "backpack": [
        275,
        146
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "428×303 V raster viewed directly. Both handheld beam-rifle tips are independently registered. abdomen is the red central waist cannon detail. Stored DRAGOON wing panels are not substituted for rifle muzzles."
  },
  "00-qan-t": {
    "asset": "roster_units_rid_OOQT_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_OOQT-art.webp",
    "sourceFile": "roster/units/rid_OOQT-art.webp",
    "sourceSha256": "be522c16765d3dca62e9276e8187be8f09663f7a20e579d54142662549d5b210",
    "sourceSize": [
      443,
      285
    ],
    "crop": [
      0,
      0,
      443,
      285
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "weapon": [
        90,
        220
      ],
      "swordTip": [
        5,
        273
      ],
      "hand": [
        184,
        164
      ],
      "hand2": [
        342,
        156
      ],
      "head": [
        255,
        77
      ],
      "chest": [
        249,
        117
      ],
      "abdomen": [
        244,
        144
      ],
      "backpack": [
        320,
        86
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "443×285 V raster viewed directly. The visible GN Sword is in blade form: the blade tip is provided as swordTip, not declared to be a gun barrel. The shield/sword-bit assembly is behind the right shoulder."
  },
  "unicorn-gundam": {
    "asset": "roster_units_rid_UCG_0_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_UCG_0-art.webp",
    "sourceFile": "roster/units/rid_UCG_0-art.webp",
    "sourceSha256": "95fc0824d46fbff2ed56594a4818aefe77880dd82af9b1bd415a6c27fd921ad8",
    "sourceSize": [
      340,
      317
    ],
    "crop": [
      0,
      0,
      340,
      317
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        4,
        262
      ],
      "weapon": [
        87,
        214
      ],
      "hand": [
        147,
        197
      ],
      "head": [
        213,
        107
      ],
      "chest": [
        193,
        159
      ],
      "abdomen": [
        192,
        193
      ],
      "backpack": [
        282,
        125
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "340×317 V Unicorn-mode raster viewed directly. The held rifle terminates at the far lower-left. Coordinates are not shared with the differently posed Destroy-mode official PNG."
  },
  "unicorn-gundam-ntd": {
    "asset": "roster_official_10_chara",
    "source": "https://srw-v.suparobo.jp/images/character/10/chara.png",
    "sourceFile": "roster/official/10-chara.png",
    "sourceSha256": "d1c60d5865a8059ea2bca20fff3cb9e7a68bc82962637f4fddaa5dd47e311c62",
    "sourceSize": [
      750,
      548
    ],
    "crop": [
      0,
      0,
      750,
      548
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        8,
        436
      ],
      "weapon": [
        115,
        350
      ],
      "hand": [
        233,
        242
      ],
      "hand2": [
        616,
        298
      ],
      "head": [
        448,
        196
      ],
      "chest": [
        450,
        260
      ],
      "abdomen": [
        453,
        327
      ],
      "backpack": [
        556,
        101
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "750×548 official V Destroy-mode PNG viewed directly. The beam-magnum muzzle is near the bottom-left corner and the forward hand is at the weapon grip. These coordinates are bound only to this official asset."
  },
  "great-mightgaine": {
    "asset": "roster_units_rid_GMTGN_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_GMTGN-art.webp",
    "sourceFile": "roster/units/rid_GMTGN-art.webp",
    "sourceSha256": "1ffa1b354847900744efd2c4201c18173ec84f71a8db25fbdb4766e025d5625e",
    "sourceSize": [
      397,
      387
    ],
    "crop": [
      0,
      0,
      397,
      387
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "weapon": [
        46,
        212
      ],
      "hand": [
        46,
        212
      ],
      "hand2": [
        255,
        222
      ],
      "head": [
        153,
        104
      ],
      "chest": [
        127,
        147
      ],
      "abdomen": [
        125,
        214
      ],
      "backpack": [
        318,
        81
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "397×387 V raster viewed directly. Center chest turbine and both fists are visible. The sword and Perfect Cannon are absent in this pose, so no fictitious gun muzzle is supplied."
  },
  "mightgaine": {
    "asset": "roster_units_rid_MTGN_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_MTGN-art.webp",
    "sourceFile": "roster/units/rid_MTGN-art.webp",
    "sourceSha256": "68d68b338dee58c41e011542b6570d157fcb4b5083cdb360c8dcaf9dc36e1b21",
    "sourceSize": [
      297,
      353
    ],
    "crop": [
      0,
      0,
      297,
      353
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "weapon": [
        32,
        195
      ],
      "hand": [
        32,
        195
      ],
      "hand2": [
        205,
        202
      ],
      "head": [
        108,
        54
      ],
      "chest": [
        85,
        125
      ],
      "abdomen": [
        97,
        203
      ],
      "backpack": [
        234,
        87
      ],
      "face": [
        123,
        82
      ],
      "head2": [
        117,
        65
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "297×353 V raster viewed directly. Center gold turbine and forward fist are measured separately. The standing source image has no drawn sword, so weapon uses the visible fist only. head/head2 locate the two forehead signal lamps; face preserves the separate facial center."
  },
  "nadesico-c": {
    "asset": "roster_units_rid_NDSCC_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_NDSCC-art.webp",
    "sourceFile": "roster/units/rid_NDSCC-art.webp",
    "sourceSha256": "32e9ef2374b50a715dfd87acfea3bf733034c40693211b0acc02e1810b85c517",
    "sourceSize": [
      930,
      345
    ],
    "crop": [
      0,
      0,
      930,
      345
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        14,
        151
      ],
      "weapon": [
        107,
        145
      ],
      "bow": [
        14,
        151
      ],
      "hull": [
        499,
        171
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "930×345 V ship raster viewed directly. The forward central bow aperture is at the far left. No humanoid body sockets or unobserved wing barrels/exhausts are assigned. The bow point is a visual registration; this does not recover the original gravity-blast weapon frames."
  },
  "black-selena": {
    "asset": "roster_official_12_chara",
    "source": "https://srw-v.suparobo.jp/images/character/12/chara.png",
    "sourceFile": "roster/official/12-chara.png",
    "sourceSha256": "aaf0fb28e4f3d0cb97718622ef4a8c55311c26965075337a4f4c8b5454e9c67f",
    "sourceSize": [
      775,
      585
    ],
    "crop": [
      0,
      0,
      775,
      585
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        30,
        372
      ],
      "muzzle2": [
        449,
        237
      ],
      "weapon": [
        87,
        322
      ],
      "hand": [
        136,
        282
      ],
      "head": [
        239,
        153
      ],
      "chest": [
        245,
        216
      ],
      "abdomen": [
        259,
        287
      ],
      "backpack": [
        437,
        86
      ],
      "thruster": [
        439,
        455
      ],
      "thruster2": [
        290,
        491
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "775×585 official V PNG viewed directly. The two white hand-cannon openings have distinct coordinates. The two yellow aft exhaust openings are visible and are registered independently as thrusters."
  },
  "getter": {
    "asset": "roster_units_rid_SG1_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_SG1-art.webp",
    "sourceFile": "roster/units/rid_SG1-art.webp",
    "sourceSha256": "404a3f790d05131b6a113ba32ffe656c2f9e5b02b244f721a34c8ca33bf05a31",
    "sourceSize": [
      655,
      324
    ],
    "crop": [
      0,
      0,
      655,
      324
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "weapon": [
        156,
        242
      ],
      "bladeTip": [
        10,
        287
      ],
      "hand": [
        251,
        201
      ],
      "hand2": [
        479,
        145
      ],
      "head": [
        322,
        99
      ],
      "chest": [
        350,
        146
      ],
      "abdomen": [
        322,
        185
      ],
      "backpack": [
        416,
        91
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "655×324 V Shin Getter-1 raster viewed directly. The pale abdominal segment is at (322,185), separate from the upper red chest/green panel and the tomahawk grip. The held axe is not a gun muzzle."
  },
  "shin-getter-2": {
    "asset": "roster_units_rid_SG2_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_SG2-art.webp",
    "sourceFile": "roster/units/rid_SG2-art.webp",
    "sourceSha256": "9cee6443ada663e61f244534cf1a56bda2b675fd2d75d52f6d53919e3d4746fb",
    "sourceSize": [
      447,
      302
    ],
    "crop": [
      0,
      0,
      447,
      302
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "weapon": [
        101,
        113
      ],
      "drillTip": [
        8,
        154
      ],
      "hand": [
        381,
        150
      ],
      "head": [
        247,
        87
      ],
      "chest": [
        244,
        134
      ],
      "abdomen": [
        265,
        173
      ],
      "backpack": [
        324,
        64
      ],
      "thruster": [
        325,
        52
      ],
      "thruster2": [
        253,
        23
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "447×302 V raster viewed directly. The left drill tip, right claw, and the two open dark rear nozzles are independently registered. Drill tip is not labelled as a projectile muzzle."
  },
  "shin-getter-3": {
    "asset": "roster_units_rid_SG3_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_SG3-art.webp",
    "sourceFile": "roster/units/rid_SG3-art.webp",
    "sourceSha256": "74000556438072608f6a62d7c86715720c70ffa757f64926c22f23979de3962f",
    "sourceSize": [
      483,
      251
    ],
    "crop": [
      0,
      0,
      483,
      251
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        155,
        45
      ],
      "muzzle2": [
        154,
        87
      ],
      "muzzle3": [
        299,
        34
      ],
      "muzzle4": [
        299,
        73
      ],
      "weapon": [
        31,
        191
      ],
      "hand": [
        31,
        191
      ],
      "hand2": [
        345,
        178
      ],
      "head": [
        222,
        27
      ],
      "chest": [
        228,
        86
      ],
      "abdomen": [
        199,
        147
      ],
      "backpack": [
        400,
        95
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "483×251 V raster viewed directly. Four dark round shoulder launcher openings are individually registered; their positions are not computed from a common ratio. Front fists remain separate from these launchers."
  },
  "shin-getter-dragon": {
    "asset": "roster_units_rid_SGD_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_SGD-art.webp",
    "sourceFile": "roster/units/rid_SGD-art.webp",
    "sourceSha256": "149bac8529559904afc686e1e9a50e0ecb8560058678ea2d83e5097f68752496",
    "sourceSize": [
      996,
      454
    ],
    "crop": [
      0,
      0,
      996,
      454
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        118,
        325
      ],
      "weapon": [
        655,
        167
      ],
      "hand": [
        655,
        167
      ],
      "head": [
        576,
        66
      ],
      "chest": [
        571,
        105
      ],
      "abdomen": [
        580,
        144
      ],
      "dragonHead": [
        130,
        270
      ],
      "hull": [
        576,
        257
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "996×454 V raster viewed directly. muzzle is the large dragon jaw opening, while head/chest/abdomen locate the small upper humanoid body. This mixed silhouette is not assigned generic humanoid percentages."
  },
  "mazinger": {
    "asset": "roster_units_rid_MAZINGS_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_MAZINGS-art.webp",
    "sourceFile": "roster/units/rid_MAZINGS-art.webp",
    "sourceSha256": "732de5a5e25b8cf65360f01fc0c961d127c505b6e0f2fcd6d6e1f5880a288f6e",
    "sourceSize": [
      564,
      296
    ],
    "crop": [
      0,
      0,
      564,
      296
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "weapon": [
        128,
        186
      ],
      "hand": [
        128,
        186
      ],
      "hand2": [
        311,
        132
      ],
      "head": [
        216,
        88
      ],
      "mouth": [
        209,
        113
      ],
      "chest": [
        212,
        145
      ],
      "abdomen": [
        226,
        180
      ],
      "backpack": [
        360,
        59
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "564×296 V Mazinger Z raster viewed directly. Breast Fire origin is the red V-shaped chest plate at (212,145). The forward rocket-punch fist is far left of the chest; mouth is a separate registration."
  },
  "mazinger-zero": {
    "asset": "roster_units_rid_MAZINZERO_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_MAZINZERO-art.webp",
    "sourceFile": "roster/units/rid_MAZINZERO-art.webp",
    "sourceSha256": "5cce8ad1a5bae258fd77058a8c1a47631a8146529d10c6e85897629a15f93977",
    "sourceSize": [
      502,
      473
    ],
    "crop": [
      0,
      0,
      502,
      473
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "weapon": [
        80,
        327
      ],
      "hand": [
        80,
        327
      ],
      "hand2": [
        309,
        316
      ],
      "head": [
        166,
        197
      ],
      "mouth": [
        169,
        220
      ],
      "chest": [
        171,
        240
      ],
      "abdomen": [
        168,
        281
      ],
      "backpack": [
        302,
        193
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "502×473 V ZERO raster viewed directly. Red chest plates, abdominal segment, and fist positions are specific to this large ring-wing stance; Mazinger Z coordinates are not reused."
  },
  "mazin-emperor-g": {
    "asset": "roster_units_rid_MAZINENG_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_MAZINENG-art.webp",
    "sourceFile": "roster/units/rid_MAZINENG-art.webp",
    "sourceSha256": "37c2d128da9c631ea25d5c37533c5afc6b61f9cf7e80b183113995c178c04de0",
    "sourceSize": [
      420,
      392
    ],
    "crop": [
      0,
      0,
      420,
      392
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "weapon": [
        133,
        250
      ],
      "hand": [
        133,
        250
      ],
      "hand2": [
        347,
        249
      ],
      "head": [
        234,
        107
      ],
      "mouth": [
        235,
        123
      ],
      "chest": [
        227,
        154
      ],
      "abdomen": [
        234,
        193
      ],
      "backpack": [
        365,
        180
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "420×392 V raster viewed directly. Great Blaster origin is the red chest V at (227,154), consistent with the official V special-page battle screenshots. The chest point is not the lowered fist."
  },
  "arx-7-arbalest": {
    "asset": "roster_units_rid_ARBRST_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_ARBRST-art.webp",
    "sourceFile": "roster/units/rid_ARBRST-art.webp",
    "sourceSha256": "d33666da3ed5d5b8be8eb1b9bf6d0462a5d02c43b14321a8e80c428f40c7d36a",
    "sourceSize": [
      265,
      232
    ],
    "crop": [
      0,
      0,
      265,
      232
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        8,
        125
      ],
      "weapon": [
        59,
        105
      ],
      "hand": [
        113,
        111
      ],
      "hand2": [
        221,
        119
      ],
      "head": [
        158,
        29
      ],
      "chest": [
        146,
        67
      ],
      "abdomen": [
        147,
        103
      ],
      "backpack": [
        221,
        62
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "265×232 V raster viewed directly. The visible shotgun muzzle is at the far-left round opening; forward grip and torso are measured separately."
  },
  "arx-8-laevatein": {
    "asset": "roster_units_rid_RETEIN_F_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_RETEIN_F-art.webp",
    "sourceFile": "roster/units/rid_RETEIN_F-art.webp",
    "sourceSha256": "106fdda610b4c405e1d6e2f6b72e671603ba80e4790d84096d70fb71f7ceae9b",
    "sourceSize": [
      344,
      285
    ],
    "crop": [
      0,
      0,
      344,
      285
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        8,
        23
      ],
      "muzzle2": [
        19,
        41
      ],
      "weapon": [
        66,
        63
      ],
      "hand": [
        109,
        108
      ],
      "hand2": [
        253,
        148
      ],
      "head": [
        184,
        48
      ],
      "chest": [
        171,
        94
      ],
      "abdomen": [
        167,
        139
      ],
      "backpack": [
        223,
        28
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "344×285 V full-equipment raster viewed directly. Two visible forward barrel openings point upper-left. Coordinates apply only to this rid_RETEIN_F pose and are not copied to other Laevatein variants."
  },
  "evangelion-unit-01": {
    "asset": "roster_units_rid_EVA1J_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_EVA1J-art.webp",
    "sourceFile": "roster/units/rid_EVA1J-art.webp",
    "sourceSha256": "78653d20706e96289a6a0455ce054b77898554d00c8d2f481a75663fa33336f0",
    "sourceSize": [
      544,
      338
    ],
    "crop": [
      0,
      0,
      544,
      338
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "weapon": [
        21,
        179
      ],
      "hand": [
        21,
        179
      ],
      "hand2": [
        228,
        150
      ],
      "head": [
        119,
        114
      ],
      "chest": [
        133,
        148
      ],
      "abdomen": [
        146,
        183
      ],
      "backpack": [
        213,
        55
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "544×338 V raster viewed directly. The body occupies the left half of the image; the right half contains a long umbilical cable. No rifle is present and no cable-relative humanoid percentage is used."
  },
  "villkiss": {
    "asset": "roster_units_rid_VRKS_art",
    "source": "https://srw-assets.waterbeetles.dev/srw_v/units/rid_VRKS-art.webp",
    "sourceFile": "roster/units/rid_VRKS-art.webp",
    "sourceSha256": "19d9f981b0b6de6f0fbd37dab32b16b50490379553725ee3598991c185308505",
    "sourceSize": [
      373,
      258
    ],
    "crop": [
      0,
      0,
      373,
      258
    ],
    "coordinateSpace": "source-pixels",
    "sourceOrientation": "unflipped",
    "facing": -1,
    "sockets": {
      "muzzle": [
        6,
        194
      ],
      "weapon": [
        75,
        152
      ],
      "hand": [
        136,
        123
      ],
      "hand2": [
        229,
        140
      ],
      "head": [
        163,
        54
      ],
      "chest": [
        177,
        94
      ],
      "abdomen": [
        174,
        121
      ],
      "backpack": [
        271,
        65
      ]
    },
    "provenance": "visually-registered-source-pixels",
    "measurement": "Manual visual registration on the exact source image; rounded integer source pixels. Not extracted original game attachment/bone data.",
    "notes": "373×258 V raster viewed directly. The carried rifle extends diagonally to the bottom-left; its narrow terminal opening is at (6,194). Torso and rear wing assembly are registered separately."
  }
});

export const COMBAT_ART_PROVENANCE = Object.freeze({
  "version": 6,
  "recordedDate": "2026-12-06",
  "game": "Super Robot Wars V (2017)",
  "scope": "Original V raster preservation, original V public battle-screen crops, and manually inspected source-pixel attachment points for a reconstructed web battle presentation.",
  "stats": {
    "newRasterFiles": 27,
    "newGameBustFiles": 20,
    "newOfficialBattleScreenshots": 7,
    "newRasterBytes": 3940578,
    "cutinPilots": 34,
    "gameBustPilots": 32,
    "officialCharacterArtPilots": 1,
    "officialBattleOnlyPilots": 1,
    "battleFrameCrops": 8,
    "battleFramePilots": 6,
    "reusedExistingCutinRasters": 14,
    "socketUnits": 30,
    "registeredSocketPoints": 238
  },
  "sources": [
    {
      "site": "https://srw.waterbeetles.dev",
      "assetRoot": "https://srw-assets.waterbeetles.dev/srw_v/",
      "use": "V-only original bust img URLs actually observed on individual pilot pages. V labels and pilot identity were checked; changed filename stems were resolved from page context, never by guessing URLs."
    },
    {
      "site": "https://srw-v.suparobo.jp/",
      "use": "Official V character PNG and original public battle JPGs. Existing original files reused where identical; new JPGs copied byte-for-byte from the observed official references."
    }
  ],
  "coordinateContract": {
    "crop": "[x,y,width,height], unscaled pixels in the complete source file",
    "focus": "[x,y], unscaled pixels in the complete source file, not relative to crop",
    "sockets": "[x,y], unscaled/unflipped pixels in the complete source file. Apply only when the active baseFrame asset equals the override asset. Transform exactly once with sprite scale/facing/camera."
  },
  "preservation": {
    "sourceFilesUnmodified": true,
    "pixelRepainting": false,
    "imageGeneration": false,
    "crossGameAssetSubstitution": false,
    "romExtraction": false,
    "sourceSha256Recorded": true,
    "cropBoundsValidated": true,
    "focusBoundsValidated": true,
    "socketBoundsValidated": true,
    "visibleImagesManuallyInspected": true,
    "auditFile": "combat-original/provenance-audit.json"
  },
  "limitations": [
    "Bust art is authentic V artwork but not original battle animation. All UI presentation remains reconstructed-combat-cutin.",
    "Official battle screenshots are original still frames. Their crops exclude original dialogue/HUD and are restricted to the actually observed weapon IDs; no full motion sequence or frame-perfect timing is recovered.",
    "Socket positions are manually measured render attachments on these exact static poses. They are not original animation bone data or recovered game weapon-origin metadata.",
    "Only visible, specifically inspected openings/fists/body points are registered. Missing barrels, hidden thrusters, torpedo tubes, and hangar openings are intentionally unasserted.",
    "The Yamato wave-gun opening identity has a supplemental official 2199 mechanical-design reference; V wave-gun animation remains unverified.",
    "V bust images for Velt, Lottie, and Okita were not observed on the inspected public archive pages. Okita uses two weapon-restricted official V battle crops. Nine uses existing official V character art."
  ]
});
