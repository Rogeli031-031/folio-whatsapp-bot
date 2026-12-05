"""Produce an internal E9 November extract from the archived operating workbook.

Usage: python extraer_acapulco.py ARCHIVO.xlsx > /secure/staging/E9-202611.json
Do not commit exports. Only economic unit, date, capacity and liters leave the sheet.
"""
from datetime import date, datetime, timedelta
from decimal import Decimal
from hashlib import sha256
import json
import sys
from openpyxl import load_workbook

START, CUTOFF, HOLIDAY = date(2026, 11, 1), date(2026, 11, 30), date(2026, 11, 16)
PUBLISHED_UNIT_COUNT = 27
HEADERS = {1:'FECHA',2:'ECO',3:'CAP',9:'VENTA',10:'BON.',11:'A-C',12:'TRASP',13:'TOTAL'}

def amount(value):
    if type(value) not in (int, float):
        raise ValueError("Non-numeric volume")
    result = Decimal(str(value))
    if not result.is_finite() or result < 0 or result > 120_000:
        raise ValueError("Invalid volume")
    return result

def main(path):
    wb = load_workbook(path, read_only=True, data_only=True)
    check = str(wb["TRASPASOS EST"]["A1"].value).strip().upper()
    if check != "E9 GAS URIBE DE ACAPULCO":
        raise ValueError("Wrong enterprise workbook")
    sheet = wb["SABANA ATS"]
    columns = next(sheet.iter_rows(min_row=3, max_row=3, max_col=14, values_only=True))
    if any(str(columns[i]).strip().upper() != v for i,v in HEADERS.items()):
        raise ValueError("An unexpected operating layout, needs independent review")
    all_days = {START + timedelta(days=i) for i in range((CUTOFF - START).days+1)}
    rows, keys, ecos = [], set(), set()
    for lineno, row in enumerate(sheet.iter_rows(min_row=4, max_col=14, values_only=True),4):
        d, n = row[1], row[2]
        if d is None and n is None or d == n == 0 and all(v in (None,0) for v in row):
            continue
        if isinstance(d, datetime):
            d = d.date()
        if isinstance(d, date) and d not in all_days:
            continue
        if d not in all_days or type(n) is not int or not 0<n<=9999:
            raise ValueError(f"Unexpected date/unit at row {lineno}")
        if (d,n) in keys:
            raise ValueError(f"Duplicate date/unit at row {lineno}")
        keys.add((d,n))
        ecos.add(n)
        vol = [amount(x) if x is not None else Decimal(0) for x in row[9:13]]
        total = amount(row[13])
        if abs(total-sum(vol)) >= Decimal("0.01"):
            raise ValueError(f"Unreconciled movement at row {lineno}")
        cap = amount(row[3])
        if not 0 < cap <= 50000:
            raise ValueError(f"Invalid capacity at row {lineno}")
        rows.append([None,d.isoformat(),n,float(cap),None,None,None,None,None,
            *(float(v) for v in vol),float(total)])
    if len(ecos)!=PUBLISHED_UNIT_COUNT or keys!={(d,n) for d in all_days for n in ecos}:
        raise ValueError("Coverage does not match the archived fleet and calendar")
    rows.sort(key=lambda r:(r[1],r[2]))
    original_sha = sha256()
    with open(path,"rb") as source:
        for block in iter(lambda:source.read(1024*1024),b""):
            original_sha.update(block)
    print(json.dumps({
        "empresa":"E9_GAS_URIBE", "hoja":"SABANA ATS", "headers":list(columns),
        "desde":START.isoformat(),"corte":CUTOFF.isoformat(),
        "calendario":[d.isoformat() for d in sorted(all_days) if d.weekday()!=6 and d!=HOLIDAY],
        "padronEconomicos":sorted(ecos), "rows":rows,
        "provenance":{"source_sha256":original_sha.hexdigest(),"rev":"2026-11","censo":"SABANA ATS E9"},
    },separators=(",",":"),ensure_ascii=False,allow_nan=False))

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Uso: extraer_acapulco.py ARCHIVO.xlsx")
    main(sys.argv[1])
