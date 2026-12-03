#!/usr/bin/env python3
"""
엑셀(Summary 시트) → 대시보드 데이터(data.json) 변환 스크립트

사용법
  python scripts/build_data.py                       # data/raw/ 에서 가장 최신 엑셀 사용
  python scripts/build_data.py --xlsx 파일.xlsx       # 특정 파일 지정
  python scripts/build_data.py --out _site/data.json  # 출력 위치 지정 (기본: web/data.json)

비밀번호 보호
  환경변수 DASHBOARD_PASSWORD 가 있으면 데이터를 AES-256-GCM 으로 암호화해서 저장합니다.
  (브라우저에서 같은 비밀번호를 입력해야 숫자가 보입니다)

엑셀 양식 전제 (Summary 시트)
  - C열: 항목 블록 제목(Volume / Gross Sales / Net Sales / EBIT / EBITDA)과 법인(MSS / SS / MO / MG)
  - D열: 카테고리(WT, SN, AD, BD, WKT, SKT, Mask, Etc., Total)
  - E~P열: Y25 1~12월, R~AC열: Y26 1~12월
  - Volume 단위 MT, 금액 단위 백만원
"""
import argparse, base64, datetime as dt, glob, json, os, re, sys

import openpyxl

METRICS = [('Volume', 'volume'), ('Gross', 'gross'), ('Net', 'net'), ('EBITDA', 'ebitda'), ('EBIT', 'ebit')]
ENTITIES = ('MSS', 'SS', 'MO', 'MG')
Y25_COLS = range(4, 16)   # E~P (0-based)
Y26_COLS = range(17, 29)  # R~AC


def latest_xlsx(folder):
    files = [f for f in glob.glob(os.path.join(folder, '*.xlsx')) if not os.path.basename(f).startswith('~$')]
    if not files:
        return None
    # 파일명 끝의 날짜(예: 26.11.18)를 우선 기준으로, 없으면 수정 시각
    def key(f):
        m = re.search(r'(\d{2})\.(\d{2})\.(\d{2})', os.path.basename(f))
        return (m.group(0) if m else '', os.path.getmtime(f))
    return sorted(files, key=key)[-1]


def read_summary(path):
    ws = openpyxl.load_workbook(path, data_only=True)['Summary']
    series, metric, ent = [], None, None
    for r in ws.iter_rows(values_only=True):
        r = list(r) + [None] * (30 - len(r))
        c, cat = r[2], r[3]
        if isinstance(c, str):
            for k, v in METRICS:
                if c.strip().startswith(k):
                    metric = v
                    break
            if c.strip() in ENTITIES:
                ent = c.strip()
        if not (metric and ent and isinstance(cat, str)) or cat == 'Category':
            continue
        y25 = [float(r[i] or 0) for i in Y25_COLS]
        y26 = [float(r[i] or 0) for i in Y26_COLS]
        series.append((metric, ent, cat.strip(), y25, y26))
    if not series:
        sys.exit('Summary 시트에서 데이터를 찾지 못했습니다. 양식을 확인하세요.')
    # Y26 실적 마지막 달 = 값이 하나라도 있는 마지막 월
    last = max((i + 1 for *_, y26 in series for i, v in enumerate(y26) if v), default=0)
    rows = []
    for metric, ent, cat, y25, y26 in series:
        if not any(y25 + y26[:last]):
            continue  # 값이 전혀 없는 조합(예: MG Volume)은 제외
        for year, vals in ((2025, y25), (2026, y26[:last])):
            for m, v in enumerate(vals, 1):
                rows.append([metric, ent, cat, year, m, round(v, 3)])
    return rows, last


def encrypt(payload: bytes, password: str):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
    from cryptography.hazmat.primitives import hashes
    salt, iv, iters = os.urandom(16), os.urandom(12), 250_000
    key = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=iters).derive(password.encode('utf-8'))
    ct = AESGCM(key).encrypt(iv, payload, None)
    b64 = lambda b: base64.b64encode(b).decode()
    return {'alg': 'AES-256-GCM', 'kdf': 'PBKDF2-SHA256', 'iter': iters, 'salt': b64(salt), 'iv': b64(iv), 'ct': b64(ct)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--xlsx', help='원본 엑셀 경로 (기본: data/raw 의 최신 파일)')
    ap.add_argument('--out', default='web/data.json')
    a = ap.parse_args()
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    src = a.xlsx or latest_xlsx(os.path.join(root, 'data', 'raw'))
    if not src:
        sys.exit('data/raw 폴더에 엑셀 파일이 없습니다.')
    rows, last = read_summary(src)
    data = {
        'columns': ['metric', 'entity', 'category', 'year', 'month', 'value'],
        'rows': rows,
        'lastMonth': last,
        'source': os.path.basename(src),
        'generatedAt': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'),
    }
    pw = os.environ.get('DASHBOARD_PASSWORD', '')
    body = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    out = {'encrypted': encrypt(body.encode('utf-8'), pw)} if pw else data
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    with open(a.out, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print(f'원본: {os.path.basename(src)} | Y26 {last}월까지 | {len(rows)}행 | '
          f'{"암호화" if pw else "평문"} → {a.out}')


if __name__ == '__main__':
    main()
