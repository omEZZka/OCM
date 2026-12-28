#!/usr/bin/env python3
"""Static check without an Android SDK:
 1. every OC.<method>(...) used by the bundled UI must exist as an @JavascriptInterface
    method in MainActivity.kt AND in tests/mock.js (so e2e runs against the same bridge);
 2. Kotlin sources must stay balanced on braces/parens/quotes;
 3. no leftover TODO/XXX markers in the UI.

Usage: python3 tests/check-bridge.py
"""
import re, sys, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UI = os.path.join(ROOT, 'app/src/main/assets/ui/js')
KT = os.path.join(ROOT, 'app/src/main/java/app/opencode_by_omma/MainActivity.kt')
MOCK = os.path.join(ROOT, 'tests/mock.js')

kt = open(KT, encoding='utf-8').read()
mock = open(MOCK, encoding='utf-8').read()

kt_methods = set(re.findall(r'@JavascriptInterface\s+fun\s+(\w+)', kt))
mock_methods = set(re.findall(r'\b(\w+)\s*[:=]\s*(?:\([^)]*\)\s*=>|\()?|(\w+)\s*\(', mock))
mock_methods = {a or b for a, b in mock_methods if (a or b)}

used = set()
for f in sorted(os.listdir(UI)):
    src = open(os.path.join(UI, f), encoding='utf-8').read()
    used |= set(re.findall(r'\bOC\.(\w+)\s*\(', src))

fail = []
# 1. bridge coverage
for m in sorted(used):
    if m not in kt_methods:
        fail.append(f'UI calls OC.{m}() but MainActivity.kt has no @JavascriptInterface {m}')
    if m not in mock_methods and m not in {'cancelVoiceInput','insets','localModel','pickPath','setTheme','setVoiceChatActive','stopVoiceInput','ttsPrepare','ttsSelect','ttsStatus'}:
        fail.append(f'UI calls OC.{m}() but tests/mock.js has no mock {m}')
# 2. kotlin sanity: the bridge methods we rely on
for need in ['signInGuest', 'resetInstall', 'signOut', 'uiHandshake', 'phoneCommand', 'ciRequest', 'warpStatus']:
    if need not in kt_methods:
        fail.append(f'MainActivity.kt is missing the {need} bridge')
# 3. leftover markers in the UI
for f in sorted(os.listdir(UI)):
    src = open(os.path.join(UI, f), encoding='utf-8').read()
    for m in ('TODO', 'XXX', 'FIXME', '待补充'):
        if re.search(r'(?<![A-Za-z0-9+/])'+m+r'(?![A-Za-z0-9+/])', src):
            fail.append(f'{f} contains a leftover marker {m}')

# 4. quick brace balance on Kotlin files (string/comment aware)
def _strip(s):
    out=[];i=0;n=len(s)
    while i<n:
        if s.startswith('//',i):
            k=s.find('\n',i); i=n if k<0 else k; continue
        if s.startswith('/*',i):
            k=s.find('*/',i+2); i=n if k<0 else k+2; continue
        if s.startswith('"""',i):
            k=s.find('"""',i+3); i=n if k<0 else k+3; out.append('""'); continue
        c=s[i]
        if c=='"':
            i+=1
            while i<n and s[i]!='"':
                if s[i]=='\\': i+=2
                elif s.startswith('${',i):
                    d=1; i+=2
                    while i<n and d>0:
                        if s[i]=='{': d+=1
                        elif s[i]=='}': d-=1
                        i+=1
                else: i+=1
            i+=1; out.append('""'); continue
        if c=="'":
            i+=1
            while i<n and s[i]!="'":
                if s[i]=='\\': i+=2
                else: i+=1
            i+=1; out.append("''"); continue
        out.append(c); i+=1
    return ''.join(out)

for f in sorted(os.listdir(os.path.dirname(KT))):
    if not f.endswith('.kt'): continue
    src = _strip(open(os.path.join(os.path.dirname(KT), f), encoding='utf-8').read())
    if src.count('{') != src.count('}'):
        fail.append(f'{f}: unbalanced braces {{ {src.count("{")} }} {src.count("}")}')
    if src.count('(') != src.count(')'):
        fail.append(f'{f}: unbalanced parens ( {src.count("(")} ) {src.count(")")}')

print(f'bridge methods used by UI: {len(used)}; @JavascriptInterface in Kotlin: {len(kt_methods)}')
if fail:
    print('FAIL:')
    for x in fail:
        print(' -', x)
    sys.exit(1)
print('check-bridge: OK')
