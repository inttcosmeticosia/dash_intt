import csv
import json
import re
import unicodedata
from pathlib import Path
import openpyxl

import argparse
import tempfile
from datetime import datetime, timezone
import pdfplumber

parser = argparse.ArgumentParser(description='Recria a carga inicial a partir dos seis arquivos do projeto INTT.')
parser.add_argument('--fontes', required=True, type=Path)
parser.add_argument('--saida', type=Path, default=Path(__file__).resolve().parents[2] / 'src/data/estoque-inicial.json')
parser.add_argument('--data-posicao', default='2026-12-10')
args = parser.parse_args()
reference_date = datetime.strptime(args.data_posicao, '%Y-%m-%d').date().isoformat()
source_dir = args.fontes
DEST = args.saida
scratch = tempfile.TemporaryDirectory(prefix='intt-estoque-')
ROOT = Path(scratch.name)
for source_name in ['kit de produtos.csv', 'produto semi acabado].csv']:
    raw = (source_dir / source_name).read_bytes()
    try:
        content = raw.decode('utf-8-sig')
    except UnicodeDecodeError:
        content = raw.decode('cp1252')
    (ROOT / (source_name + '.txt')).write_text(content, encoding='utf8', newline='')
for source_name in ['produto estoque acabado.pdf', 'produto estoque semi acabado.pdf', 'relação de kit.pdf']:
    with pdfplumber.open(source_dir / source_name) as pdf:
        (ROOT / (source_name + '.txt')).write_text('\n\n'.join(page.extract_text(layout=False) or '' for page in pdf.pages), encoding='utf8')

def code(value):
    return re.sub(r'\s+', '', str(value or '')).upper()

def number(value):
    if value is None or str(value).strip() == '': return None
    if isinstance(value, (int, float)): return value
    value = str(value).strip().replace('.', '').replace(',', '.')
    try: return float(value)
    except ValueError: return None

def canonical(value):
    value = unicodedata.normalize('NFD', value).encode('ascii', 'ignore').decode().upper()
    value = re.sub(r'\b\d+(?:[.,]\d+)?\s*(?:GR|G|ML|MG|KG)\b', ' ', value)
    value = re.sub(r'\b(?:KIT|INTT)\b', ' ', value)
    return re.sub(r'[^A-Z0-9]', '', value)

items = []
group = ''
text = (ROOT / 'produto estoque acabado.pdf.txt').read_text(encoding='utf8')
pattern = re.compile(r'^([A-Z][A-Z0-9 ]*?\d+)\s+(\d{6})-(.*?)\s+(UNI|UN|KG|KLG|MI|ML|LT|L|PC|PCT|UND|CXA|KIT)\s+([\d.,-]+)\s+([\d.,-]+)\s+Compra:\s*([\d.,-]+)\s+([\d.,-]+)\s+([\d.,-]+)\s+([\d.,-]+)$')
pdf_lines = text.splitlines()
for line_index, line in enumerate(pdf_lines):
    if line.startswith('Grupo: '): group = re.sub(r'\s*\(\d+\)$', '', line[7:])
    split_purchase = re.match(r'^(.*?\s(?:UNI|UN|KG|KLG|MI|ML|LT|L|PC|PCT|UND|CXA|KIT))\s+([\d.,-]+)\s+([\d.,-]+)\s+([\d.,-]+)\s+([\d.,-]+)\s+([\d.,-]+)$', line)
    if split_purchase and line_index+1 < len(pdf_lines) and re.match(r'^[\d.,-]+$', pdf_lines[line_index+1]):
        prefix, physical, reserved, stock, sold, average = split_purchase.groups()
        line = f'{prefix} {physical} {reserved} Compra: {pdf_lines[line_index+1]} {stock} {sold} {average}'
    match = pattern.match(line)
    if not match: continue
    sku, erp, description, unit, physical, reserved, incoming, stock, sold, avg = match.groups()
    items.append(dict(id='acabado:'+erp, code=sku.strip(), erpCode=erp, description=description.strip(), kind='acabado', group=group, unit=unit, stock=number(stock), physical=number(physical), reserved=number(reserved), incoming=number(incoming), monthlyAverage=number(avg), leadTimeDays=None, minimumStock=None, source='produto estoque acabado.pdf', sourceRow=line.split()[0]))

rows = list(csv.reader((ROOT / 'produto semi acabado].csv.txt').open(encoding='utf8'), delimiter=';'))
group = ''
for index, row in enumerate(rows):
    if not row: continue
    if row[0].startswith('Grupo: '): group = re.sub(r'\s*\(\d+\)$', '', row[0][7:])
    if len(row) < 19 or not re.match(r'^[A-Z][A-Z0-9 ]*\d+$', row[0].strip()): continue
    vals = [v.strip() for v in row if v.strip()]
    if len(vals) != 9 or not re.match(r'^\d{6}-', vals[1]):
        print('INSUMO NAO PADRAO', index + 1, vals)
        continue
    sku, desc, unit, physical, reserved, purchase, stock, sold, avg = vals
    erp, description = desc.split('-', 1)
    items.append(dict(id='insumo:'+erp, code=sku.strip(), erpCode=erp, description=description.strip(), kind='insumo', group=group, unit=unit, stock=number(stock), physical=number(physical), reserved=number(reserved), incoming=number(purchase.replace('Compra:', '').strip()), monthlyAverage=None, leadTimeDays=None, minimumStock=None, source='produto semi acabado].csv', sourceRow=index+1))

kits = []
current = None
pending = None
for i, row in enumerate(csv.reader((ROOT / 'kit de produtos.csv.txt').open(encoding='utf8'), delimiter=';')):
    vals = [v.strip() for v in row if v.strip()]
    if not vals: continue
    m = re.match(r'^KIT:\s*(\d+)\s*-\s*(.*?)\s*\(([^)]+)\)\s*$', vals[0])
    if m:
        if pending: raise ValueError(f'Componente sem código auxiliar: {pending}')
        current = dict(id=m[1], description=m[2].strip(), productCode=m[3].strip(), components=[], productId=None, linkSource=None)
        kits.append(current)
        pending = None
        continue
    if not current: continue
    if re.match(r'^\d{3}\.\d{3}$', vals[0]) and len(vals) >= 3:
        if pending: raise ValueError(f'Componente sem código auxiliar: {pending}')
        # O exportador separa a linha de ID/descricao da linha com o codigo auxiliar.
        pending = dict(erpCode=vals[0].replace('.', ''), code='', description=vals[-2], quantity=number(vals[-1]), sourceRow=i+1)
        continue
    if pending and vals and re.fullmatch(r'[A-Z][A-Z0-9 _.-]*\d+[A-Z0-9 _.-]*', vals[0], re.I):
        pending['code'] = vals[0].strip()
        if pending['quantity'] is None or pending['quantity'] <= 0: raise ValueError(f'Quantidade inválida: {pending}')
        current['components'].append(pending)
        pending = None
if pending: raise ValueError(f'Componente sem código auxiliar: {pending}')

book = openpyxl.load_workbook(source_dir / 'PROJETO ANALISE ESTOQUE IA (1).xlsx', data_only=False)
workbook_erp = {}
for row in book['BANCO'].values:
    match = re.match(r'^(\d{6})-(.+)$', str(row[1] or '').strip())
    if row[0] and match:
        workbook_erp.setdefault(code(row[0]), set()).add(match[1])
parameters_without_balance = {}
stock_erp = {item['erpCode'] for item in items}
def find_item(kind, raw_code):
    exact = [item for item in items if item['kind'] == kind and item['code'].upper() == str(raw_code or '').strip().upper()]
    if len(exact) == 1: return exact[0]
    normalized = [item for item in items if item['kind'] == kind and code(item['code']) == code(raw_code)]
    return normalized[0] if len(normalized) == 1 else None
for row in list(book['PRODUTO ACABADO'].values)[3:]:
    item = find_item('acabado', row[0])
    parameter_source = 'PROJETO ANALISE ESTOQUE IA (1).xlsx / PRODUTO ACABADO'
    if item:
        item['leadTimeDays'] = number(row[4])
        item['minimumStock'] = number(row[5])
        item['parameterSource'] = parameter_source
    else:
        erp_codes = workbook_erp.get(code(row[0]), set())
        lead, minimum = number(row[4]), number(row[5])
        if len(erp_codes) == 1 and (lead is not None or minimum is not None):
            erp = next(iter(erp_codes))
            if erp not in stock_erp:
                parameters_without_balance[erp] = dict(code=str(row[0]).strip(), erpCode=erp,
                    description=str(row[1]).strip(), leadTimeDays=lead, minimumStock=minimum,
                    parameterSource=parameter_source)
for row in list(book['INSUMOS'].values)[3:]:
    item = find_item('insumo', row[0])
    if item:
        lead = number(row[4]); minimum = number(row[5])
        item['leadTimeDays'] = max(item['leadTimeDays'] or 0, lead or 0) if lead is not None else item['leadTimeDays']
        item['minimumStock'] = max(item['minimumStock'] or 0, minimum or 0) if minimum is not None else item['minimumStock']
        item['parameterSource'] = 'PROJETO ANALISE ESTOQUE IA (1).xlsx / INSUMOS'

explicit = {}
for row in list(book['ESTRUTURA PRODUTO'].values)[3:]:
    if row[0] and row[2] and number(row[4]):
        product = find_item('acabado', row[0])
        if product: explicit.setdefault(product['id'], []).append(dict(code=str(row[2]).strip(), quantity=number(row[4]), description=str(row[3]), erpCode='', sourceRow=None))

finished = [item for item in items if item['kind'] == 'acabado']
name_map = {}
for item in finished: name_map.setdefault(canonical(item['description']), []).append(item)
for kit in kits:
    product_by_code = find_item('acabado', kit.get('productCode'))
    exact = [p for p in finished if p['erpCode'] == kit['id']]
    structural = [pid for pid, parts in explicit.items() if sorted((code(p['code']), p['quantity']) for p in parts) == sorted((code(p['code']), p['quantity']) for p in kit['components'])]
    name = name_map.get(canonical(kit['description']), [])
    if product_by_code:
        kit['productId'] = product_by_code['id']; kit['linkSource'] = 'codigo_auxiliar'
    elif len(structural) == 1:
        kit['productId'] = structural[0]; kit['linkSource'] = 'estrutura_planilha'
    elif len(exact) == 1:
        kit['productId'] = exact[0]['id']; kit['linkSource'] = 'codigo_erp'
    elif len(name) == 1:
        kit['productId'] = name[0]['id']; kit['linkSource'] = 'nome_exato_normalizado'

# Um produto com mais de um kit distinto precisa de escolha manual.
for product in finished:
    linked = [k for k in kits if k['productId'] == product['id']]
    if len(linked) > 1:
        authoritative = [k for k in linked if k['linkSource'] == 'codigo_auxiliar'] or [k for k in linked if k['linkSource'] == 'estrutura_planilha']
        keep = authoritative[0] if len(authoritative) == 1 else None
        for kit in linked:
            if kit is not keep: kit['productId'] = None; kit['linkSource'] = None
    if not any(k['productId'] == product['id'] for k in kits) and product['id'] in explicit:
        kits.append(dict(id='estrutura-'+product['code'], description='Estrutura '+product['description'], productId=product['id'], linkSource='estrutura_planilha', components=explicit[product['id']]))

duplicates = {item['id']: [other for other in items if other['id'] == item['id']] for item in items if sum(other['id'] == item['id'] for other in items) > 1}
if duplicates:
    print(json.dumps({'duplicates':duplicates},ensure_ascii=False))
assert len({item['id'] for item in items}) == len(items)
assert all(item['stock'] is not None for item in items)
assert len(finished) == 302, 'A carga inicial esperava 302 produtos. Revise o relatório antes de substituir a base.'
assert len(items) - len(finished) == 612, 'A carga inicial esperava 612 insumos.'
assert len(kits) == 567, 'A carga inicial esperava 567 kits.'
for item in items: item['referenceDate'] = reference_date
dataset = dict(schemaVersion=1, referenceDate=reference_date, updatedAt=datetime.now(timezone.utc).isoformat(), items=items, kits=kits,
    settings=dict(safetyDays=0, targetDays=60, considerIncoming=False),
    parametersWithoutBalance=list(parameters_without_balance.values()),
    sources=[dict(name=name, kind=kind, importedAt=datetime.now(timezone.utc).isoformat(), referenceDate=reference_date, rows=count) for name,kind,count in [
        ('produto estoque acabado.pdf','acabados',len(finished)),('produto semi acabado].csv','insumos',len(items)-len(finished)),('kit de produtos.csv','kits',len(kits)),('PROJETO ANALISE ESTOQUE IA (1).xlsx','parametros',sum(item['leadTimeDays'] is not None for item in items)),('relação de kit.pdf','referência / kits',567),('produto estoque semi acabado.pdf','referência / insumos',612)]])
DEST.parent.mkdir(parents=True, exist_ok=True)
DEST.write_text(json.dumps(dataset, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
print(json.dumps({'items':len(items),'finished':len(finished),'inputs':len(items)-len(finished),'kits':len(kits),'linked':sum(k['productId'] is not None for k in kits),'parameters':sum(i['leadTimeDays'] is not None for i in items),'finishedParseLines':sum(bool(re.match(r'^[A-Z]+\d+\s+\d{6}-',s)) for s in text.splitlines()), 'seed':str(DEST)},ensure_ascii=False))
