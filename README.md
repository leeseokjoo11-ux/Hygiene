[README.md](https://github.com/user-attachments/files/35816442/README.md)
# Y26 위생용품 손익 대시보드 (PWA)

위생용품 사업의 손익 항목(Volume, Gross Sales, Net Sales, EBIT, EBITDA)을
법인(MSS 전체·SS·MO·MG)과 카테고리(WT, SN, AD, BD, WKT, SKT, Mask, Etc.)별로 분석하는 대시보드입니다.
PC·모바일에 **앱으로 설치(PWA)**할 수 있고, 오프라인에서도 마지막 데이터로 열립니다.

- **실행 주소:** https://jose7913.github.io/dashmate/hygiene-dashboard/
- **데이터 기준:** Y26 10월 실적 (Y25 1~12월, Y26 1~10월)
- **비밀번호:** 실제 손익 데이터라 암호화되어 있습니다. 비밀번호는 제출 양식으로 별도 전달합니다.

---

## 주요 기능

| 화면 | 내용 |
|---|---|
| 요약 문장 | 선택한 조건의 실적과 전년 동기 대비 증감, 카테고리별 최대·최소 증감을 자동으로 문장화 |
| 필터 | 법인, 기간(1~N월 누계 / 월별), 손익항목 |
| KPI 카드 5개 | 항목별 당기 실적, 전년 동기 대비 증감(금액·%), EBIT·EBITDA 마진 / 카드를 누르면 아래 차트 항목 전환 |
| 카테고리별 막대 | Y26 vs Y25 비교와 Δ / 막대를 누르면 월별 추이가 그 카테고리로 전환 |
| 월별 추이 | Y26·Y25 선 그래프, 마우스를 올리면 월별 값과 차이 |
| 카테고리 × 월 히트맵 | Y26 월별 값을 색 농도로 표시 (EBIT·EBITDA는 흑자 초록 / 적자 빨강) |
| 카테고리 × 손익항목 표 | 5개 항목의 값·Δ·EBIT% 한눈에 비교 |

## 기술 구성

- **화면:** HTML, CSS, JavaScript(프레임워크 없음), 차트는 [D3.js v7](https://d3js.org/)
- **PWA:** `manifest.json`(설치 정보·아이콘), `sw.js`(서비스 워커 — 화면 파일 캐시, 데이터는 네트워크 우선·실패 시 캐시)
- **데이터 변환:** `src/build_data.py` — 엑셀 Summary 시트를 읽어 `data.json`(세로형: 항목·법인·카테고리·연도·월·값) 생성
- **보안:** 공개 저장소에 올리므로 데이터를 AES-256-GCM으로 암호화하고, 브라우저에서 비밀번호로 복호화(Web Crypto API, PBKDF2-SHA256 25만 회). 원본 엑셀은 저장소에 올리지 않음
- **반응형:** PC 전체 폭부터 휴대폰(약 390px)까지 같은 화면이 자동으로 재배치되며, 라이트·다크 모드 지원

## 폴더 구조

```
hygiene-dashboard/
├── index.html        화면 구조
├── app.js            집계(누계·전년 동기·마진)와 차트 그리기
├── styles.css        디자인 (라이트/다크)
├── manifest.json     앱 설치 정보
├── sw.js             서비스 워커 (오프라인·빠른 실행)
├── data.json         암호화된 손익 데이터
├── icons/            앱 아이콘
├── vendor/d3.min.js  차트 라이브러리
└── src/
    ├── build_data.py     엑셀 → data.json 변환
    └── requirements.txt
```

## 앱으로 설치

| 기기 | 방법 |
|---|---|
| PC — Edge | ⋯ → 앱 → 이 사이트를 앱으로 설치 |
| PC — Chrome | ⋮ → 전송, 저장, 공유 → 페이지를 앱으로 설치 |
| Android — Chrome | ⋮ → 앱 설치 |
| iPhone — Safari | 공유 → 홈 화면에 추가 |

## 데이터 업데이트

```bash
pip install -r src/requirements.txt
# 비밀번호를 정하고 새 엑셀로 data.json 생성
DASHBOARD_PASSWORD='비밀번호' python src/build_data.py --xlsx 새엑셀.xlsx --out data.json
```
만들어진 `data.json`만 저장소에 다시 올리면 1~2분 뒤 반영됩니다.

## 계산 기준

- MSS 전체 = SS + MO + MG 합산. MG는 원본에 EBIT·EBITDA만 있어 Volume·매출은 "—"로 표시
- 전년 동기 = 같은 월 범위의 Y25 실적
- EBIT% = EBIT ÷ Net Sales
- 단위: Volume은 MT, 금액은 백만원
- 원본 엑셀의 Gap 열(누계 Gap, 월 YOY)과 대조해 값이 일치함을 확인
