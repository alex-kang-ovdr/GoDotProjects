# Palworld Windrise — Google Drive Archive Manifest

본 브랜치(`PlayHub-JavaGames-PalWorld`)는 Google Drive `Palworld/` 폴더의 원본 아카이브 3종을 SHA-256 무결성 검증과 함께 보관·관리하며, 이를 기반으로 `Web/` 실행본을 비주얼·연출·사운드 효과·이펙트 중심으로 폴리싱합니다.

## 보관된 Google Drive 원본 아카이브 (`Archive/GoogleDrive/`)

| 파일명 | Drive ID | 수정 시각 (UTC) | 크기 | SHA-256 | 용도 |
|---|---|---|---|---|---|
| `palworld-windrise-archive.zip` | `1mlU-8LRS2MwQgyEOcnWsEwzOBOnh9sqe` | `2026-12-06T06:22:29Z` | 888.4 KB | `3BE96E6A4D7BA4DA64FFA42A77EB23B29831494521335F8C9CC2F824D4D96520` | 초기 v01–v02 원본 아카이브 |
| `palworld-windrise-update-20261207.zip` | `1rgtSyyzj1lgLTO2bpXKeOLt7YlsMuHEJ` | `2026-12-07T02:09:37Z` | 2.8 MB | `F8817DA17EAD2D239F32287083DD7E3CD0E9473BFEA458460465102897210F1E` | v03–v05 (`v05-8a585f22`, 300종 팰 로스터·테스트 3종 포함) |
| `palworld-sfx-polish-20261207.zip` | `1vQCB_KzeQMzeY_mMhiYdo_PtKhSZvAoj` | `2026-12-07T06:23:49Z` | 6.9 KB | `8E943182F9DF6B7E62304A1B6354A883A4D166108AEAAAAFDFB96EE9B372A5F3` | Web Audio API 18종 프로시저럴 SFX 폴리싱 모듈 (`PalSFX`) |

## 소스 및 테스트 이관 내역 (`Source/`)

- `Source/tests.mjs`, `Source/tests-catalog.mjs`, `Source/tests-integration.mjs`: `v05-8a585f22` 원본 회귀 테스트 3종 (`../Web/` 기준 실행)
- `Source/tests-polish.mjs`: 비주얼·연출·공간 사운드·확장 VFX 폴리싱 회귀 테스트
- `Source/sfx-polish-reference/`: `palworld-sfx-polish-20261207.zip` 원본 참고 문서(`INTEGRATION_ko.md`) 및 실험실(`palworld_sfx_lab.html`)
- `Source/REFERENCES.md`, `Source/UPSTREAM_README.md`: 업스트림 v05 설계·출처 문서 보존
