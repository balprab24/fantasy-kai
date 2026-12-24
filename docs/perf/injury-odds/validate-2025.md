# Injury odds, validate

Run at `9efe866`. Left out, because the report does not say what he did in practice: 46.

<details><summary>Files</summary>

- players.csv: 26,514 rows, sha256 740f88067f767541
- games.csv: 7,548 rows, sha256 db751393d73cdd57
- stats_player_week_2014.csv: 17,601 rows, sha256 2ad4002ed8786884
- snap_counts_2014.csv: 23,864 rows, sha256 84540709d9483552
- stats_player_week_2015.csv: 17,592 rows, sha256 82b2179b8169621f
- snap_counts_2015.csv: 23,842 rows, sha256 841496252ada825c
- stats_player_week_2016.csv: 17,531 rows, sha256 d07656820dbee6f2
- snap_counts_2016.csv: 23,890 rows, sha256 a778e24e9eb665ff
- stats_player_week_2017.csv: 17,456 rows, sha256 d88f1a1751243cf7
- snap_counts_2017.csv: 23,862 rows, sha256 eab2fad2df99249d
- stats_player_week_2018.csv: 17,393 rows, sha256 db9d544c5d6b7f50
- snap_counts_2018.csv: 23,877 rows, sha256 9a408b78a55f7991
- stats_player_week_2019.csv: 17,341 rows, sha256 9b4952cc4148bd70
- snap_counts_2019.csv: 23,862 rows, sha256 0cd52be8fa57f185
- stats_player_week_2020.csv: 17,581 rows, sha256 fe9b5df7d007f4c3
- snap_counts_2020.csv: 24,999 rows, sha256 512e35f17d076eb5
- stats_player_week_2021.csv: 18,947 rows, sha256 9eb5bbeb70aba948
- snap_counts_2021.csv: 26,468 rows, sha256 8e4dae054a4749cf
- stats_player_week_2022.csv: 18,809 rows, sha256 b6ccf847fe1aba3b
- snap_counts_2022.csv: 26,381 rows, sha256 0018a4833fbf0f82
- stats_player_week_2023.csv: 18,621 rows, sha256 fb8918dfbfe11e39
- snap_counts_2023.csv: 26,540 rows, sha256 303b61aa5c33ffda
- stats_player_week_2024.csv: 18,961 rows, sha256 c5157f045df4dfef
- snap_counts_2024.csv: 26,615 rows, sha256 a2aa58efe093f8aa
- stats_player_week_2025.csv: 19,400 rows, sha256 a188e8e99a825beb
- snap_counts_2025.csv: 26,613 rows, sha256 3fc2deb0e9ad86d3
- injuries_2015.csv: 5,232 rows, sha256 fbca54ef42594cc5
- depth_charts_2015.csv: 37,058 rows, sha256 7c8e3fc562a112fa
- roster_weekly_2015.csv: 32,098 rows, sha256 725712274ab5888d
- injuries_2016.csv: 5,115 rows, sha256 504e05968cb9c54d
- depth_charts_2016.csv: 36,612 rows, sha256 1a462b965a31f70a
- roster_weekly_2016.csv: 35,020 rows, sha256 3d4df267cf07c436
- injuries_2017.csv: 5,104 rows, sha256 0d5139fbf41b0866
- depth_charts_2017.csv: 36,620 rows, sha256 cc8a9e6991236510
- roster_weekly_2017.csv: 51,321 rows, sha256 3ac91db7a03348eb
- injuries_2018.csv: 5,133 rows, sha256 4724e1f37cc3076f
- depth_charts_2018.csv: 36,560 rows, sha256 2c44efb1d96f8b8f
- roster_weekly_2018.csv: 52,238 rows, sha256 607c47caba8fc50d
- injuries_2019.csv: 5,392 rows, sha256 daddfe8e04ddc3a2
- depth_charts_2019.csv: 36,308 rows, sha256 328405d1feb09cc4
- roster_weekly_2019.csv: 51,619 rows, sha256 779816c4a213d73e
- injuries_2020.csv: 5,661 rows, sha256 706cca82824214f6
- depth_charts_2020.csv: 36,168 rows, sha256 45a315dd7f3e7837
- roster_weekly_2020.csv: 44,130 rows, sha256 77bcb04f40e040c8
- injuries_2021.csv: 5,587 rows, sha256 1049fb9ff0fe7cfc
- depth_charts_2021.csv: 37,487 rows, sha256 91e3384ff13146c7
- roster_weekly_2021.csv: 46,696 rows, sha256 9bb6bd2481554704
- injuries_2022.csv: 5,682 rows, sha256 5f0d60324e597edd
- depth_charts_2022.csv: 37,780 rows, sha256 4c64ee59666431c4
- roster_weekly_2022.csv: 46,163 rows, sha256 5a1745cc7f085241
- injuries_2023.csv: 5,599 rows, sha256 16b04e21da5aa394
- depth_charts_2023.csv: 37,327 rows, sha256 583f83842590e7e7
- roster_weekly_2023.csv: 45,655 rows, sha256 d83a7d9a7a25ac5a
- injuries_2024.csv: 6,215 rows, sha256 498bce8e13cb64b2
- depth_charts_2024.csv: 37,312 rows, sha256 f210a33774611f7f
- roster_weekly_2024.csv: 46,579 rows, sha256 8b29c2d1c6685cb8
- injuries_2025.csv: 6,068 rows, sha256 873ca1606dd575bd
- depth_charts_2025.csv: 554,215 rows, sha256 f5a4aa3fa70150e8
- roster_weekly_2025.csv: 46,849 rows, sha256 7e47bf9999ffd342

</details>

Counted on 2015-2024: 7,976 cases. Chosen on 2025: 786.


## Choices, all on 2025

| Choice | Simpler | Other | Chosen |
|---|---|---|---|
| Rest days and personal absences | counted as a body part, Brier 0.0972 | kept apart, 0.0957 | kept apart |
| Questionable by | last practice, Brier 0.0552 | and body part, 0.0552 | last practice |
| Practiced, team posted, he has no status | use his practice, Brier 0.0580 | its own rate, 0.0552 | its own rate |
| Plays while questionable (106) | his usual, RMSE 7.597 | x 0.853, 7.323 | x |
| What the next man scores (169) | his usual, RMSE 7.368 | fitted by position, 6.619 | fitted |

## How the choices read on 2025

### Before a game status

| Last practice | Cases | Said | Played | Miss |
|---|---:|---:|---:|---:|
| FULL | 422 | 96.5% | 96.2% | 0.3 |
| LIMITED | 188 | 75.0% | 61.7% | 13.3 **over 5** |
| NONE | 176 | 22.4% | 21.0% | 1.4 |

Brier score **0.0957**, against 0.2054 for always guessing the average: **53.4% lower** (the bar is 40%).


### With the game status

| Last practice | Cases | Said | Played | Miss |
|---|---:|---:|---:|---:|
| FULL | 422 | 95.9% | 96.2% | 0.3 |
| LIMITED | 188 | 63.0% | 61.7% | 1.3 |
| NONE | 176 | 18.0% | 21.0% | 3.0 |

Brier score **0.0552**, against 0.2054 for always guessing the average: **73.1% lower** (the bar is 40%).


### Next man up

| Position | Cases | Usual | Said | Scored | RMSE, said | RMSE, his usual |
|---|---:|---:|---:|---:|---:|---:|
| QB | 38 | 8.5 | 12.8 | 13.4 | 8.28 | 9.63 |
| RB | 34 | 6.5 | 9.7 | 12.4 | 9.21 | 10.51 |
| TE | 15 | 2.7 | 4.0 | 3.9 | 3.96 | 4.04 |
| WR | 82 | 3.6 | 5.1 | 4.4 | 4.53 | 4.49 |

## Frozen: `injury-odds-v1`, counted again on 2015-2025, 8,762 cases

| | Full | Limited | None |
|---|---:|---:|---:|
| All injuries | 96% (3,478 of 3,634) | 73% (1,673 of 2,304) | 11% (211 of 1,865) |
| Questionable | 89% (312 of 349) | 72% (1,079 of 1,499) | 49% (167 of 340) |
| CONCUSSION | 91% (131 of 146) | 54% (23 of 57) | 3% (1 of 124) |
| NECK | 94% (49 of 53) | 59% (10 of 26) | 10% (1 of 17) |
| SHOULDER | 97% (409 of 419) | 69% (150 of 219) | 7% (9 of 142) |
| CHEST | 97% (74 of 76) | 78% (26 of 31) | 7% (0 of 21) |
| RIBS | 97% (98 of 100) | 67% (47 of 74) | 8% (3 of 58) |
| ABDOMEN | 97% (37 of 38) | 72% (26 of 36) | 8% (1 of 28) |
| BACK | 92% (116 of 127) | 81% (46 of 53) | 17% (11 of 53) |
| ELBOW | 92% (60 of 67) | 66% (11 of 21) | 12% (2 of 15) |
| HAND | 96% (274 of 285) | 70% (60 of 87) | 7% (3 of 70) |
| HIP | 97% (176 of 181) | 80% (80 of 97) | 12% (7 of 55) |
| GROIN | 97% (105 of 107) | 77% (79 of 100) | 17% (12 of 56) |
| HAMSTRING | 96% (245 of 255) | 69% (214 of 314) | 6% (15 of 261) |
| QUAD | 96% (104 of 108) | 73% (59 of 80) | 11% (5 of 48) |
| KNEE | 96% (606 of 630) | 71% (264 of 371) | 11% (36 of 316) |
| CALF | 95% (97 of 102) | 82% (68 of 79) | 12% (10 of 79) |
| ACHILLES | 93% (8 of 10) | 67% (12 of 21) | 15% (2 of 5) |
| ANKLE | 97% (483 of 496) | 76% (291 of 379) | 12% (32 of 275) |
| FOOT | 97% (274 of 282) | 79% (178 of 223) | 13% (24 of 178) |
| ILLNESS | 92% (108 of 119) | 78% (25 of 29) | 42% (37 of 58) |
| REST | 99% (213 of 215) | 94% (83 of 88) | 98% (171 of 174) |
| NOT_INJURY | 98% (314 of 322) | 84% (16 of 19) | 68% (96 of 141) |

Doubtful 1% (3 of 277). Cleared 97% (4,294 of 4,411). Plays while questionable x 0.856.

| Next man | Start | x his usual | x the starter's |
|---|---:|---:|---:|
| QB | 1.80 | 0.45 | 0.47 |
| RB | 1.65 | 0.96 | 0.18 |
| TE | 1.86 | 0.68 | 0.12 |
| WR | 2.77 | 0.67 | -0.00 |
