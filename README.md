# Figure Photo Grader

피규어 사진을 AI(Google Gemini · OpenAI GPT-6 Luna)로 정밀 평가하고, SQLite에 저장한 뒤 **에디토리얼 갤러리 웹 대시보드 · Excel · HTML · Lightroom XMP**로 검토·선별(Culling)하는 사진 비평 및 아카이브 플랫폼입니다.

> 심층 아키텍처, 워크플로우 및 개발 가이드는 **[WORKFLOW_AND_DEV_GUIDE.md](WORKFLOW_AND_DEV_GUIDE.md)**를 참고하세요.

<p align="center">
  <img width="100%" alt="에디토리얼 저스티파이드 모자이크 갤러리 (점수순 정렬)" src="https://github.com/user-attachments/assets/f02deb40-4a9c-474c-9d5e-85d09bb8d82b" />
</p>

<p align="center">
  <sub>AI 점수 높은 순 정렬 · 비율 보존 저스티파이드 모자이크 · 순백 종이 캔버스 &amp; 보정 점수 토글 · 다크룸 모드 지원</sub>
</p>

---

## 주요 화면 미리보기

### 1. 상세 라이트박스 & AI 비평 리포트
사진을 클릭하면 하이키 화이트 라이트박스(또는 다크룸)에서 2.4배 확대 돋보기, 세부 영역 점수, Lightroom 보정 수치 제안, SNS 규격별 크롭, 상대 모델 크로스체크 비평을 한눈에 확인할 수 있습니다.

<p align="center">
  <img width="94%" alt="상세 라이트박스 및 AI 비평 리포트" src="https://github.com/user-attachments/assets/0abd223c-1ac6-4489-a559-5baf1ef5cacb" />
</p>

### 2. 1:1 비교 (Culling) & 비주얼 사진 피커
썸네일 슬롯 카드, `⇄` 스왑, 실시간 점수 차(`A +0.5` / `동점`), 연사 빠른 비교 칩, 하단 가로 필름스트립(`←`/`→` 이동), 그리고 검색·필터가 내장된 썸네일 피커 모달을 지원합니다. 갤러리 `선택·정리` 모드에서 2장을 선택하면 즉시 `1:1 비교`로 진입할 수 있습니다.

<table>
  <tr>
    <td width="50%" align="center">
      <img alt="1:1 비교 뷰 (SG_02950-3.jpg vs SG_02920-중복-2.jpg)" src="https://github.com/user-attachments/assets/c5a30a5a-71e0-4a47-8fb0-21cb133791b3" /><br />
      <sub><b>1:1 비교 뷰</b> · SG_02950-3 / SG_02920-중복-2 · 동점(8.5) · 연사 빠른 비교</sub>
    </td>
    <td width="50%" align="center">
      <img alt="비주얼 사진 피커 모달" src="https://github.com/user-attachments/assets/941535fb-ee74-467f-b804-c9398a18afc5" /><br />
      <sub><b>비주얼 피커 모달</b> · 검색 · 필터 · A/B 배지</sub>
    </td>
  </tr>
</table>

### 3. 성장 타임라인 & 촬영 레시피 · 화각 인사이트
모노톤 큐빅 스플라인 곡선으로 일별·주별·월별·분기·누적 20컷 단위의 실력 추이를 추적하고, 6대 물리 촬영 변수와 초점거리(mm)별 강점·보완점을 API 추가 호출 없이 로컬에서 즉시 분석합니다.

<table>
  <tr>
    <td width="50%" align="center">
      <img alt="성장 타임라인 차트" src="https://github.com/user-attachments/assets/e6b591c0-ed71-4f15-a2a1-d334a1fe918e" /><br />
      <sub><b>성장 타임라인</b> · 스플라인 추이 · 크로스헤어 툴팁</sub>
    </td>
    <td width="50%" align="center">
      <img alt="인사이트 촬영 레시피 분석" src="https://github.com/user-attachments/assets/587ce6e1-5013-4a51-9af5-cc8000a26826" /><br />
      <sub><b>인사이트</b> · Golden Recipe · 점수 분포 · 4대 영역</sub>
    </td>
  </tr>
</table>

### 4. 내 점수 보정 (개인화 캘리브레이션)
직접 매긴 `내 점수` 표본으로 AI 채점과의 편향·구간별 왜곡·4대 영역 취향 민감도를 학습해, 미채점 사진 전체의 **내 기준 예상 점수**를 산출하고 갤러리 정렬·상세 모달과 즉시 연동합니다.

<p align="center">
  <img width="96%" alt="내 점수 보정 개인화 캘리브레이션 대시보드" src="https://github.com/user-attachments/assets/6e8577a7-a1f0-4f24-98d9-ff4591df799e" />
</p>

<p align="center">
  <sub><b>인사이트 → 내 점수 보정</b> · 보정 모델 선택 &amp; 수식 · 산점도(중복 좌표 그룹핑) · 구간별 편향 · 4대 영역 민감도</sub>
</p>

---

## 빠른 시작 (Windows PowerShell)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade -r .\requirements-photo-analyzer.txt
notepad .env
```

`.env` 파일에 발급받은 API 키를 입력합니다. (`OPENAI_API_KEY`는 GPT-6 Luna 단독 평가 및 앙상블/크로스체크 사용 시 필요)

```dotenv
GEMINI_API_KEY=발급받은_Gemini_API_키
OPENAI_API_KEY=발급받은_OpenAI_API_키 (선택)
```

웹 대시보드 실행:

```powershell
python .\photo_dashboard.py
# 포트/호스트 직접 지정
python .\photo_dashboard.py --host 127.0.0.1 --port 8080
```

실행 후 `http://127.0.0.1:8080` 으로 접속합니다.

---

## 지원 AI 모델 & 실행 옵션

| 티어 (`--tier`) | 모델 | 특징 |
| :--- | :--- | :--- |
| `standard` *(기본)* | `gemini-3.5-flash-lite` | 균형 잡힌 표준 화질 평가 |
| `lite` | `gemini-3.1-flash-lite` | 초고속 대량 스크리닝 |
| `pro` | `gemini-3.8-flash` | 고화질 디테일·조명 심층 비평 |
| `hydrogen` | `gemini-4-hydrogen` | 차세대 고속·고정밀 분석 |
| `luna` | `gpt-6-luna` | OpenAI 엄격 심사 모드 |
| `ensemble` | `Flash-Lite 3.5` + `GPT-6 Luna` | 주 평가 + 독립 크로스체크 |
| `ensemble-pro` | `Flash 3.8` + `GPT-6 Luna` | Pro 주 평가 + 크로스체크 |
| `ensemble-hydrogen` | `4 Hydrogen` + `GPT-6 Luna` | Hydrogen 주 평가 + 크로스체크 |

### CLI 분석 (`photo_analyzer.py`)

```powershell
# 1. 단일 사진 표준 분석
python .\photo_analyzer.py "F:\photos\sample.jpg"

# 2. 폴더 일괄 병렬 분석 (하위 폴더 포함)
python .\photo_analyzer.py "F:\photos\figure_set\" --tier hydrogen --workers 4 --recursive

# 3. 3회 병렬 채점 후 중앙값(Median) 채택 (이상치 제거)
python .\photo_analyzer.py "F:\photos\sample.jpg" --samples 3

# 4. 대량 사진 초고속 경량 선별 (Fast Mode)
python .\photo_analyzer.py "F:\photos\" --fast --workers 6

# 5. 세부 유형 강제 지정 (auto / macro / snap / staging / general)
python .\photo_analyzer.py "F:\photos\sample.jpg" --category macro

# 6. Lightroom / Capture One XMP 사이드카 동시 생성
python .\photo_analyzer.py "F:\photos\" --xmp

# 7. 단독 열람 가능한 HTML 리포트 생성
python .\photo_analyzer.py "F:\photos\sample.jpg" --html "F:\reports\report.html"
```

지원 형식: `JPEG`, `MPO` (첫 프레임), `PNG`, `WEBP`

### 일괄 재평가 (`batch_reanalyze_all.py` & 웹 모달)

```powershell
# 전체 라이브러리를 GPT-6 Luna로 병렬 재평가
python .\batch_reanalyze_all.py --model luna --concurrency 5

# 기존 Flash-Lite 평가본만 선별 교체
python .\batch_reanalyze_all.py --model luna --only-flash-lite

# RPM 제한 조절용 딜레이
python .\batch_reanalyze_all.py --model pro --delay 4.5 --concurrency 1
```

웹 대시보드에서는 **`선택·정리`** 모드로 사진을 체크한 뒤 **일괄 재평가 모달**을 열어 다음 기능을 쓸 수 있습니다:
- **모델 전면 재평가** / **크로스체크만 채워넣기 (기존 점수 보존)**
- **정밀 분석(Full)** vs **경량 분석(Fast)**
- **3회 / 5회 병렬 중앙값(Median) 채점**
- **동시 처리 병렬 수 1 ~ 50장** 및 실시간 진행률 스트림

신규 사진 업로드 모달에서도 동일한 **병렬 중앙값 채점(3회/5회)**과 **폴더명 기반 가상 컬렉션 자동 생성**을 지원합니다.

---

## 핵심 기능 요약

### 에디토리얼 웹 대시보드
- **듀얼 갤러리 모드**: `모자이크`(비율 보존 저스티파이드 그리드 · 호버 스크림) ↔ `리뷰 카드`(점수·4대 지표·태그 한눈에 보기)
- **다크룸 모드**: 상단 `◐` 버튼으로 라이트 에디토리얼 / 차콜 다크룸 전환 (`localStorage` 유지)
- **가상 컬렉션 & 날짜 세션 스코프**: N:M 앨범 분류, EXIF 2시간 단위 출사 세션 자동 칩, 기간 범위 전역 동기화
- **통계 제외(`is_excluded`)**: 프롬프트 테스트컷 등을 삭제 없이 갤러리·통계·타임라인에서 격리
- **프로그레시브 렌더링**: 40장 단위 청크 + `IntersectionObserver` 무한 스크롤

### 선별(Culling) & 평가 도구
- **연사 자동 묶기(Burst Clustering)**: 64비트 dHash + 파일명 시퀀스 + EXIF 시각 기반 `Best Pick` 자동 선별
- **1:1 비교(Compare View)**: 비주얼 슬롯 · 검색/필터 피커 · `⇄` 스왑 · 연사 빠른 비교 · 필름스트립(`←`/`→`, `S`, `A`/`B`)
- **블라인드 채점 & 블라인드 토너먼트**: AI 점수를 가린 채 직접 평가·토너먼트 선별 후 시각 차이(Gap) 리포트 확인
- **2.4배 확대 돋보기**: 원본 기준 눈동자 데칼 초점 핀·도색 마감 정밀 확인

### 인사이트 · 보정 · 내보내기
- **성장 타임라인**: 일별 · 주별 · 월별 · 분기 · 누적 20컷 스케일, 모노톤 큐빅 스플라인, AI 평균 · 상위 25% · 최고점 · 내 점수 · 4대 영역 토글
- **태그 & 화각 인사이트**: 6대 물리 촬영 변수 성적표, Golden Recipe, 노출 × 색온도 매트릭스, 24mm~100mm+ 화각별 강점·보완점
- **내 점수 보정 (Calibration)**: 직접 매긴 점수 표본 기반 AI 편향 분석, 3종 보정 모델(`선형` / `4대 영역 가중` / `단순 편향`), 갤러리 `보정 점수` 토글 및 `내 기준 보정 점수 순` 정렬 연동
- **Lightroom 추천 보정 & SNS 크롭**: 노출/대비/하이라이트/화이트밸런스 수치 제안, `4:5`·`1:1`·`16:9`·`3:4` Canvas 무손실 크롭 다운로드 & 감성 캡션
- **API 사용량 모니터링**: 모델·기간별 호출 수, 캐시 적중률, 입출력 토큰, 응답 시간 집계
- **Excel / XMP 연동**:
  ```powershell
  python .\photo_excel_manager.py export
  python .\photo_excel_manager.py import "photo_analyses.xlsx"
  python .\photo_excel_manager.py tags
  ```
  - **XMP 별점 매핑**: `9.0+` ★★★★★ (Purple) · `8.3~8.9` ★★★★☆ (Blue) · `7.5~8.2` ★★★☆☆ (Green) · `5.5~7.4` ★★☆☆☆ (Yellow) · `5.5 미만` ★☆☆☆☆ (Red)

---

## 채점 기준 (Method A 스케일 스트레칭)

점수 인플레이션을 방지하기 위해 10점 만점 절대 기준과 5대 광학·구도 체크리스트(안면/눈동자 칼초점, 노출/계조, 플라스틱 핫스팟 억제, 배경 분리, 색온도 밸런스)를 적용합니다.

| 점수 구간 | 등급 | 기준 요약 |
| :--- | :--- | :--- |
| `9.5 ~ 10.0` | **S+컷** | 5대 체크리스트 무결점 + 연출·서사 완결 (4대 지표 중 3개 이상 9.3+) |
| `9.0 ~ 9.4` | **S컷** | 치명적 결함 없는 프로 작가급 완성도·입체 공간 설계 |
| `8.3 ~ 8.9` | **A+컷** | 골든아워·림라이트·전경 보케·소품 스토리텔링이 어우러진 고완성도 버퍼존 |
| `7.5 ~ 8.2` | **A컷** | 깔끔한 배경 분리와 자연스러운 음영을 갖춘 탄탄한 수작 |
| `6.5 ~ 7.4` | **B+컷** | 단정하지만 평이한 기록 샷/일상 스냅 기준점 (앵커 6.8~7.2) |
| `5.5 ~ 6.4` | **B컷** | 미세 핀 이탈, 직사광 번들거림, 어수선한 배경 등 명확한 결함 존재 |
| `4.0 ~ 5.4` | **C컷** | 심한 흔들림, 초점 이탈, 배경 몰입감 훼손 |

### 6대 물리 촬영 레시피 태그
각 범주당 정확히 1개씩 단일 선택하여 일관되게 인덱싱합니다.
1. `shot_scale` (프레이밍 배율): `접사(페이스/디테일)`, `바스트샷(상반신)`, `풀샷(전신)`, `와이드(공간/배경 중심)`
2. `camera_angle` (카메라 앵글): `아이레벨(눈높이)`, `로우앵글(앙각)`, `하이앵글(부감)`, `더치앵글(기울임)`
3. `light_direction` (주광 방향): `순광(정면광)`, `측광(사광)`, `역광/림라이트`, `탑라이트(상단광)`, `전방위 확산광`
4. `light_quality` (빛의 성질): `소프트(부드러운 확산광)`, `하드(강한 직사광/대비)`, `컬러/네온조명`, `일상 앰비언트광`
5. `depth_of_field` (피사계 심도): `극얕은심도(배경완전흐림)`, `중간심도(배경형태인식)`, `깊은심도(팬포커스)`
6. `color_tone` (노출 및 색조): `하이키/웜톤`, `하이키/쿨톤`, `로우키/웜톤`, `로우키/쿨톤`, `뉴트럴(표준톤)`

### 심사 세부 유형 (`--category`)
- `auto` *(기본)*: AI 자동 판별
- `macro` *(접사/디테일)*: 눈동자 데칼 초점, 매크로 심도, 먼지/도색 마감, 핫스팟 억제
- `snap` *(일상/야외 스냅)*: 자연광 활용, 배경 스케일 조화, 일상 스토리텔링
- `staging` *(스튜디오/디오라마)*: 다각도 조명 입체감, 3D 공간 레이어링, 포징
- `general` *(일반 피규어)*: 왜곡 없는 화각, 배경 분리, 피부톤 밸런스

---

## 개인화 점수 보정 로직 (Calibration)

`static/js/calibration.js`는 API 추가 호출 없이 브라우저에서 직접 매긴 **`내 점수`(`user_score`)** 표본만으로 개인화된 점수 보정 모델을 실시간 학습합니다. 통계 제외(`is_excluded`) 사진은 학습과 예측 집계에서 자동 배제됩니다.

### 1. 표본 단계 및 3가지 보정 모델
모든 예측 점수는 `0.0 ~ 10.0` 범위로 클램핑 후 `0.1` 단위로 반올림됩니다.

| 모델 (`calibration_method`) | 활성화 조건 | 수식 및 특징 |
| :--- | :--- | :--- |
| **단순 편향 (`bias`)** | `3장 이상` | `예상 = AI + (내 평균 − AI 평균)` · 소표본(`3~7장`) 기본 적용 |
| **선형 보정 (`linear`)** | `8장 이상` | `예상 = a × AI + b` · 표본 `5장` 미만 기울기 `1.0` 고정, `12장` 미만은 기울기를 `1.0` 쪽으로 수축(`shrink = n / 12`), 기울기 `[0.25, 1.6]` 클램핑 |
| **4대 영역 가중 (`subscore`)** | `8장 이상` | `예상 = b0 + b1·구도 + b2·조명 + b3·색감 + b4·기술` · Ridge 회귀(`λ = 2.0`, 절편 제외 정규화)로 개인 취향 가중치 추정 |

- **추천 모델 자동 선정**: **LOO(Leave-One-Out) 교차검증 MAE**를 비교해, `10장 이상` 표본에서 4대 영역 모델의 LOO MAE가 선형 모델보다 `0.015`점 초과로 우수하면 `4대 영역 가중`을, 그렇지 않으면 `선형 보정`(`8장 미만`은 `단순 편향`)을 추천합니다.

### 2. 진단 지표 & 실전 선별 기능
- **핵심 지표**: AI ↔ 내 점수 일치도(Pearson `r`, `±0.5점` 이내 일치율), 평균 편향(`내 − AI`), 보정 전·후 평균 오차(`MAE`) 및 LOO 교차검증 오차
- **산점도 & 중복 좌표 그룹화**: `y = x` 기준선, `±0.5점` 일치 밴드, 현재 보정 회귀선 표시. 동일 좌표에 겹친 사진은 개수로 묶어 표시하며 클릭 시 목록 팝업 고정
- **구간별 편향 & 4대 영역 민감도**: `6.5 미만` · `6.5~7.4` · `7.5~8.4` · `8.5 이상` 구간별 AI 과대/과소 경향과 `구도 · 조명 · 색감 · 기술`의 상관계수(`r`) 및 회귀 가중치 시각화
- **앵커 컷**: AI와 내 시각이 `±0.3점` 이상 크게 갈린 `AI 과대평가` / `내가 더 호평` 대표 사진 최대 6장씩 비교
- **미채점 사진 선별**:
  - `내 기준 예상 A컷`: 보정 점수 상위 미채점 사진 추천
  - `우선 채점 추천`: `선형` vs `4대 영역` 예측 차이, AI `8.5+` 고득점 미검증, 희소 구간 표본 보강 가중치로 학습 효율이 높은 사진 선별

### 3. 갤러리 & 상세 모달 연동
- 갤러리 상단 **`보정 점수`** 토글 버튼으로 보정 예상 점수를 함께 표시하고, 정렬 드롭다운에서 **`내 기준 보정 점수 순`(`calibrated_desc`)**으로 정렬할 수 있습니다.
- `인사이트 → 내 점수 보정`의 **`갤러리에 보정 점수 적용 →`** 버튼으로 표시 토글과 정렬을 한 번에 적용합니다.
- 상세 라이트박스에서 미채점 사진을 열면 **내 기준 예상 점수 힌트**와 원클릭 **`{점수}점으로 채택`** 버튼이 표시됩니다.
- 선택된 보정 모델(`calibration_method`)과 갤러리 표시 상태(`gallery_calibrated_display`)는 `localStorage`에 유지됩니다.

---

## 개인정보 처리 & 저장 구조

- GPS 위치, 소유자/코멘트, MakerNote, 카메라·렌즈 일련번호는 업로드 이미지와 SQLite에 저장하지 않습니다.
- AI로 전달하는 이미지는 새로 인코딩하며, 허용 목록의 광학 EXIF(카메라/렌즈 모델, F값, 셔터속도, ISO, 초점거리)만 보존합니다. Interactions API 요청은 `store=False`로 생성합니다.
- SQLite 주요 테이블: `photo_analyses`, `photo_collections`, `photo_collection_items`, `photo_tag_catalog`, `photo_analysis_tags` (WAL 모드 + `busy_timeout=30000`).
- 고해상도 클린 원본은 `data/photo_originals/`에 보관하며, 원본이 없으면 DB 썸네일로 폴백합니다.

## 오프라인 테스트

```powershell
python -m unittest discover -s tests
```

외부 API 호출 없이 프론트엔드 DOM/JS 무결성, 성장 타임라인, 6대 레시피 태그, 가상 컬렉션, 연사 군집화, 재평가 흐름, LLM 자가치유 파서 등을 검증합니다.
