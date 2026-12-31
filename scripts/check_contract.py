#!/usr/bin/env python3
"""
Static contract check: compares the REAL Spring Boot source (DTO records, enums, controller mappings) with the React
frontend (src/api/types.ts and the endpoint strings in src/api/*.ts). Fails if the frontend uses an endpoint, DTO field
or enum value that the backend does not define. Needs no running server and no dependencies beyond Python 3.
Usage: python3 scripts/check_contract.py
"""
import re, sys, glob, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
JAVA = ROOT / 'backend/src/main/java'
TS_TYPES = ROOT / 'frontend/src/api/types.ts'
TS_API = ROOT / 'frontend/src/api'
problems = []

def strip_java(src):
    src = re.sub(r'/\*.*?\*/', '', src, flags=re.S)
    return re.sub(r'(?<!:)//.*', '', src)

def split_top(s):
    out, depth, cur, instr = [], 0, '', False
    for ch in s:
        if ch == '"': instr = not instr
        if not instr:
            if ch in '(<': depth += 1
            elif ch in ')>': depth -= 1
            elif ch == ',' and depth == 0:
                out.append(cur); cur = ''; continue
        cur += ch
    if cur.strip(): out.append(cur)
    return out

def strip_annotations(p):
    p = p.strip()
    while p.startswith('@'):
        m = re.match(r'@\w+(\.\w+)*', p); p = p[m.end():].lstrip()
        if p.startswith('('):
            d = 0
            for i, ch in enumerate(p):
                d += ch == '('; d -= ch == ')'
                if d == 0: p = p[i + 1:].lstrip(); break
    return p

records, enums = {}, {}
for f in glob.glob(str(JAVA / '**/*.java'), recursive=True):
    src = strip_java(open(f).read())
    for m in re.finditer(r'\brecord\s+(\w+)(?:<[^>]*>)?\s*\(', src):
        i, d = m.end() - 1, 0
        for j in range(i, len(src)):
            d += src[j] == '('; d -= src[j] == ')'
            if d == 0: break
        fields = [strip_annotations(p).split()[-1] for p in split_top(src[i + 1:j]) if p.strip()]
        records[m.group(1)] = fields
    for m in re.finditer(r'\benum\s+(\w+)\s*\{', src):
        i, depth, instr, end = m.end(), 0, False, None
        for j in range(i, len(src)):          # constants end at the first top-level ';' or the closing '}'
            ch = src[j]
            if ch == '"': instr = not instr
            if instr: continue
            if ch == '(': depth += 1
            elif ch == ')': depth -= 1
            elif depth == 0 and ch in ';}': end = j; break
        enums[m.group(1)] = [re.match(r'\s*(\w+)', c).group(1) for c in split_top(src[i:end]) if c.strip()]

ts = open(TS_TYPES).read()
ifaces = {}   # name -> (parent, omitted fields, own fields)
for m in re.finditer(r'export interface (\w+)(?:<[^>]*>)?\s*(?:extends\s+([^{]+?))?\s*\{(.*?)\n?\}', ts, flags=re.S):
    parent, omitted = None, set()
    if m.group(2):
        om = re.match(r'Omit<(\w+),\s*([^>]+)>', m.group(2).strip())
        if om: parent, omitted = om.group(1), set(re.findall(r"'(\w+)'", om.group(2)))
        else: parent = m.group(2).strip()
    ifaces[m.group(1)] = (parent, omitted, re.findall(r'(\w+)\??\s*:', m.group(3)))
def ts_fields(name):
    parent, omitted, own = ifaces[name]
    return set(own) | ((ts_fields(parent) - omitted) if parent else set())

pairs = {  # Java record -> TS interface
 'AuthResponse': 'AuthResponse', 'UserResponse': 'User', 'RegisterRequest': 'RegisterRequest', 'LoginRequest': 'LoginRequest',
 'ProductResponse': 'Product', 'AdminProductResponse': 'AdminProduct', 'ProductUpsertRequest': 'ProductUpsert', 'MovementResponse': 'StockMovement',
 'CartItemResponse': 'CartItem', 'CartResponse': 'Cart', 'CheckoutRequest': 'CheckoutRequest',
 'OrderItemResponse': 'OrderItem', 'PaymentResponse': 'PaymentSummary', 'StatusHistoryResponse': 'StatusHistoryEntry',
 'AppConfigResponse': 'AppConfig', 'Option': 'ConfigOption',
 'OrderSummaryResponse': 'OrderSummary', 'OrderDetailResponse': 'OrderDetail', 'AdminStatsResponse': 'AdminStats', 'PageResponse': 'Page',
}
for j, t in pairs.items():
    if j not in records: problems.append(f'Java record {j} not found'); continue
    if t not in ifaces: problems.append(f'TS interface {t} not found'); continue
    jf, tf = set(records[j]), ts_fields(t)
    if jf != tf:
        problems.append(f'{j} vs {t}: only in backend {sorted(jf - tf)}; only in frontend {sorted(tf - jf)}')

enum_pairs = {'Role': 'Role', 'OrderStatus': 'OrderStatus', 'PaymentStatus': 'PaymentStatus', 'PaymentScenario': 'PaymentScenario',
              'Availability': 'Availability', 'CartIssue': 'CartIssue', 'MovementType': 'MovementType'}
for j, t in enum_pairs.items():
    m = re.search(r'export type ' + t + r'\s*=\s*([^;]+);', ts)
    tvals = set(re.findall(r"'(\w+)'", m.group(1))) if m else set()
    if set(enums.get(j, [])) != tvals:
        problems.append(f'enum {j}: backend {sorted(enums.get(j, []))} vs frontend {sorted(tvals)}')

# ---- endpoints ----
norm = lambda p: re.sub(r'\{[^}]*\}', '{}', re.sub(r'\$\{[^}]*\}', '{}', p)).rstrip('/') or '/'
backend = set()
for f in glob.glob(str(JAVA / '**/*Controller.java'), recursive=True):
    src = strip_java(open(f).read())
    base = re.search(r'@RequestMapping\("([^"]*)"\)', src)
    base = base.group(1) if base else ''
    for m in re.finditer(r'@(Get|Post|Put|Patch|Delete)Mapping(?:\("([^"]*)"\))?', src):
        backend.add((m.group(1).upper(), norm(base + (m.group(2) or ''))))
frontend = set()
for f in glob.glob(str(TS_API / '*.ts')):
    src = open(f).read()
    for m in re.finditer(r"apiClient\s*\.(get|post|put|patch|delete)(?:<[^()]*?>)?\(\s*([`'\"])(.+?)\2", src):
        path = m.group(3)
        alt = re.search(r"\$\{[^}]*\?\s*'(\w+)'\s*:\s*'(\w+)'\}", path)
        paths = [re.sub(r"\$\{[^}]*\?\s*'\w+'\s*:\s*'\w+'\}", a, path) for a in alt.groups()] if alt else [path]
        for p in paths: frontend.add((m.group(1).upper(), norm(p)))
for e in sorted(frontend - backend):
    problems.append(f'frontend calls {e[0]} {e[1]} but the backend defines no such endpoint')

print(f'Backend records: {len(records)}, enums: {len(enums)}, endpoints: {len(backend)}')
print(f'Frontend endpoint calls: {len(frontend)}   |   DTO pairs checked: {len(pairs)}   |   enums checked: {len(enum_pairs)}')
unused = sorted(backend - frontend)
if unused: print('Backend endpoints the UI does not call (informational):', ', '.join(f'{m} {p}' for m, p in unused))
if problems:
    print('\nCONTRACT MISMATCHES:'); [print(' -', p) for p in problems]; sys.exit(1)
print('OK: every frontend endpoint, DTO field and enum value exists in the backend source.')
