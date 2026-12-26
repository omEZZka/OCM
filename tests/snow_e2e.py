# Snow sync + liry-photo promo, headless Chromium: PHASE=before|after SHOTS=<dir> python3 tests/snow_e2e.py
# (run.sh prepares UITEST_DIR). "before" only renders the same scenes on the old code.
import subprocess, time, sys, os, json, base64, zlib, struct
from playwright.sync_api import sync_playwright
UI=os.environ['UITEST_DIR']; SHOTS=os.environ.get('SHOTS',UI); PHASE=os.environ.get('PHASE','after')
os.makedirs(SHOTS,exist_ok=True)
srv=subprocess.Popen([sys.executable,'-m','http.server','8767','--directory',UI],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(0.8)
mock=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'mock.js')).read()

def make_png(w,h,rgb):
    raw=b''.join(b'\x00'+bytes(rgb)*w for _ in range(h))
    def chunk(t,d): return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b'')
res=[];errs=[]
def chk(n,c):
    if PHASE=='before': print('INFO '+n+': '+str(bool(c))); return
    res.append(bool(c));print(('PASS ' if c else 'FAIL ')+n)
PROV={'opencode':{'name':'OpenCode Zen','models':{'quick-free':{'id':'quick-free','name':'Quick','cost':{'input':0,'output':0},'variants':{'minimal':{},'low':{}}},'plain-free':{'id':'plain-free','name':'Plain','cost':{'input':0,'output':0}}}},'liry-cloud':{'name':'Liry Cloud','options':{'baseURL':'https://hub.test/v1','apiKey':'u_test'},
  'models':{'custom:788d/liry-photo':{'name':'liry-photo','kind':'image','modalities':{'input':['text'],'output':['image']}},
            'custom:5978/claude-sonnet-5':{'name':'claude-sonnet-5'}}}}
try:
  with sync_playwright() as p:
    b=p.chromium.launch(args=["--no-sandbox"],executable_path=os.environ.get("CHROME_PATH") or None)
    ctx=b.new_context(viewport={"width":390,"height":780},device_scale_factor=2,has_touch=True,is_mobile=True)
    pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(mock)
    pg.add_init_script("localStorage.setItem('ocm.desktopSeen','true');localStorage.setItem('ocm.nickAsked','true');localStorage.setItem('ocm.aiCheck','false')")
    pg.add_init_script("localStorage.setItem('ocm.opts',JSON.stringify({theme:'light',themeV:4,anim:true,winter:true}));window.__winter=true")
    pg.goto('http://127.0.0.1:8767/index.html')
    pg.wait_for_selector('#composer .cbox textarea',timeout=8000); pg.wait_for_timeout(1400)
    pg.evaluate("async p=>{__srv.config.provider=p;window.__cfg=JSON.stringify({provider:p});await OCM.loadMeta()}",PROV)
    pg.wait_for_timeout(500)
    chk('default model is not liry-photo', 'liry-photo' not in pg.evaluate("OCM.S.model?OCM.S.model.modelID:''"))
    pg.evaluate("OCM.winter.fill(1)"); pg.wait_for_timeout(500)

    # keyboard opens: viewport shrinks, composer and cards jump up
    pg.set_viewport_size({"width":390,"height":540})
    pg.focus('#composer .cbox textarea'); pg.wait_for_timeout(70)
    pg.screenshot(path=SHOTS+'/%s_keyboard.png'%PHASE)
    chk('snow boxes match elements after keyboard resize', pg.evaluate("OCM.winter.syncError?OCM.winter.syncError()<2:false"))
    pg.wait_for_timeout(700)

    # attachment grows the composer, idea cards move/hide
    pg.set_input_files('#composer input[type=file]',{'name':'photo.jpg','mimeType':'image/jpeg','buffer':b'\xff\xd8\xff\xe0'+b'0'*200})
    pg.wait_for_timeout(70)
    pg.screenshot(path=SHOTS+'/%s_attach.png'%PHASE)
    chk('attachment chip shown','вложения' in pg.inner_text('#composer .atts').lower())
    chk('snow boxes match elements after attach', pg.evaluate("OCM.winter.syncError?OCM.winter.syncError()<2:false"))
    pg.wait_for_timeout(700)

    # side drawer: app slides right, snow must ride along frame by frame
    pg.set_viewport_size({"width":390,"height":780}); pg.wait_for_timeout(700)
    pg.evaluate("OCM.winter.fill(1)"); pg.wait_for_timeout(300)
    pg.click('.top-menu-btn'); pg.wait_for_timeout(100)
    pg.screenshot(path=SHOTS+'/%s_drawer.png'%PHASE)
    chk('snow boxes match elements mid-drawer', pg.evaluate("OCM.winter.syncError?OCM.winter.syncError()<3:false"))
    pg.wait_for_timeout(600)
    pg.evaluate("document.querySelector('.sh-root .sh-bg')?.click()"); pg.wait_for_timeout(500)

    # model picker with liry-photo promo
    pg.evaluate("OCM.openModels()"); pg.wait_for_timeout(700)
    pg.screenshot(path=SHOTS+'/%s_models.png'%PHASE)
    rows=pg.locator('.model-row').all_inner_texts()
    chk('promo row with uncensored badge', any('liry-photo' in r and 'uncensored' in r.lower() for r in rows))
    chk('liry-photo not duplicated', sum('liry-photo' in r for r in rows)==1)
    chk('promo is first row', bool(rows) and 'liry-photo' in rows[0])
    chk('liry photo logo in row', pg.evaluate("""()=>{const r=[...document.querySelectorAll('.model-row')].find(x=>x.textContent.includes('liry-photo'));
      const img=r&&r.querySelector('.model-ava img');return !!img&&img.src.startsWith('data:image')}"""))
    # promo expires after 3 days
    pg.click('.model-sheet .sh-close-btn'); pg.wait_for_timeout(500)
    pg.evaluate("OCM.store.set('liryPhotoPromoAt',Date.now()-4*864e5);OCM.openModels()"); pg.wait_for_timeout(500)
    rows=pg.locator('.model-row').all_inner_texts()
    chk('promo gone after 3 days, model still listed once', sum('liry-photo' in r for r in rows)==1 and not any('uncensored' in r.lower() for r in rows))

    # edit mode: liry-photo with attached photos
    pg.click('.model-sheet .sh-close-btn'); pg.wait_for_timeout(500)
    pg.set_viewport_size({"width":390,"height":780}); pg.evaluate("document.querySelector('#app')?.classList.remove('pushed');document.querySelectorAll('.sh-root').forEach(x=>x.remove())"); pg.wait_for_timeout(400)
    pg.evaluate("document.querySelectorAll('.att-del').forEach(x=>x.click());OCM.setModel('liry-cloud','custom:788d/liry-photo')"); pg.wait_for_timeout(300)
    png1=make_png(240,320,(70,70,78))
    png2=make_png(240,320,(150,150,158))
    pg.set_input_files('#composer input[type=file]',{'name':'hero.png','mimeType':'image/png','buffer':png1})
    pg.wait_for_timeout(400); pg.fill('#composer .cbox textarea','та же героиня в саду'); pg.click('#send'); pg.wait_for_timeout(900)
    pg.screenshot(path=SHOTS+'/%s_edit.png'%PHASE)
    reqs=pg.evaluate("window.__imgReqs||[]")
    chk('edit: one photo sent as images[1]', len(reqs)==1 and len(reqs[0]['b'].get('images') or [])==1 and reqs[0]['b']['images'][0].startswith('data:image/png'))
    chk('edit: source thumbnail in user message', pg.locator('.msg.user img').count()>=1)
    if reqs:
        pg.evaluate("b=>__imgAnswer(200,{data:[{b64_json:b}]})",base64.b64encode(png1).decode()); pg.wait_for_timeout(700)
    # user photo is styled like the AI image card: same width/radius, action pill over the corner
    chk('user photo uses ig card with action pill, no old media bar', pg.evaluate("""()=>{
      const u=document.querySelector('.msg.user .ig-user-card'),a=document.querySelector('.msg.assistant .ig-card.ig-done');
      if(!u||!a)return false;
      const uw=u.getBoundingClientRect().width,aw=a.getBoundingClientRect().width;
      return Math.abs(uw-aw)<2&&getComputedStyle(u).borderRadius===getComputedStyle(a).borderRadius
        &&u.querySelectorAll('.ig-acts button').length===3&&!document.querySelector('.msg.user .ocm-media-bar')}"""))
    pg.evaluate("""()=>{const m=document.querySelector('.msg.user .ig-user-card')?.closest('.msg');
      const s=document.querySelector('#msgs');if(m&&s)s.scrollTop=m.offsetTop+150}"""); pg.wait_for_timeout(500)
    pg.screenshot(path=SHOTS+'/%s_user_photo.png'%PHASE)
    pg.click('.msg.user .ig-user-card img'); pg.wait_for_timeout(500)
    chk('user photo tap opens preview', pg.locator('.ocm-lightbox').count()==1)
    pg.evaluate("document.querySelector('.ocm-lightbox .ibtn')?.click()"); pg.wait_for_timeout(400)
    # two photos: character then pose, order kept
    pg.set_input_files('#composer input[type=file]',[{'name':'hero.png','mimeType':'image/png','buffer':png1},{'name':'pose.png','mimeType':'image/png','buffer':png2}])
    pg.wait_for_timeout(500); pg.fill('#composer .cbox textarea','героиня в этой позе'); pg.click('#send'); pg.wait_for_timeout(900)
    reqs=pg.evaluate("window.__imgReqs||[]")
    chk('edit2: two photos in order', len(reqs)==2 and len(reqs[1]['b'].get('images') or [])==2 and reqs[1]['b']['images'][0]!=reqs[1]['b']['images'][1])
    chk('two user photos both ig cards in one message', pg.evaluate("""()=>{
      const us=[...document.querySelectorAll('.msg.user')];const last=us[us.length-1];
      return !!last&&last.querySelectorAll('.ig-user-card').length===2}"""))
    if len(reqs)>1:
        pg.evaluate("b=>__imgAnswer(200,{data:[{b64_json:b}]})",base64.b64encode(png2).decode()); pg.wait_for_timeout(700)
    # three photos and a non-photo are refused with a toast, no request
    pg.set_input_files('#composer input[type=file]',[{'name':'a.png','mimeType':'image/png','buffer':png1},{'name':'b.png','mimeType':'image/png','buffer':png2},{'name':'c.png','mimeType':'image/png','buffer':png1}])
    pg.wait_for_timeout(500); pg.fill('#composer .cbox textarea','три фото'); pg.click('#send'); pg.wait_for_timeout(600)
    chk('three photos refused', len(pg.evaluate("window.__imgReqs||[]"))==2 and 'двух' in pg.inner_text('#toast'))
    pg.evaluate("document.querySelectorAll('.att-del').forEach(x=>x.click())"); pg.wait_for_timeout(300)
    pg.set_input_files('#composer input[type=file]',{'name':'notes.txt','mimeType':'text/plain','buffer':b'hello'})
    pg.wait_for_timeout(400); pg.fill('#composer .cbox textarea','с файлом'); pg.click('#send'); pg.wait_for_timeout(600)
    chk('non-photo refused', len(pg.evaluate("window.__imgReqs||[]"))==2 and 'фото' in pg.inner_text('#toast').lower())

    # prompt must end up English even if Zen answers in Russian first
    pg.evaluate("document.querySelectorAll('.att-del').forEach(x=>x.click());window.__zenReply=['masterpiece, best quality, detailed, героиня в саду','masterpiece, best quality, detailed, a heroine in a garden, soft light']")
    pg.wait_for_timeout(300); pg.fill('#composer .cbox textarea','героиня в саду'); pg.click('#send'); pg.wait_for_timeout(1500)
    reqs=pg.evaluate("window.__imgReqs||[]")
    chk('prompt sent to generator is English', bool(reqs) and not any('\u0400'<=c<='\u04ff' for c in reqs[-1]['b'].get('prompt','')))
    if reqs:
        pg.evaluate("b=>__imgAnswer(200,{data:[{b64_json:b}]})",base64.b64encode(png1).decode()); pg.wait_for_timeout(800)
    pg.evaluate("document.querySelector('#toast')?.remove()"); pg.wait_for_timeout(200); pg.screenshot(path=SHOTS+'/%s_prompt.png'%PHASE)
    # plus menu
    pg.click('.attach-btn'); pg.wait_for_timeout(600)
    pg.screenshot(path=SHOTS+'/%s_plus.png'%PHASE)
    body=pg.inner_text('body')
    chk('plus menu has camera/photos/videos/files', all(x in body for x in ['Камера','Фото','Видео','Файлы']))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    pg.evaluate("document.querySelectorAll('.sh-root').forEach(x=>x.remove())")
    # toast like Android system: bottom center, above composer and bottom nav, long text wraps
    pg.click('.attach-btn'); pg.wait_for_timeout(400)
    pg.evaluate("OCM.toast('Не удалось отправить сообщение: сервер не ответил, попробуйте ещё раз через минуту',4000)"); pg.wait_for_timeout(500)
    pg.screenshot(path=SHOTS+'/%s_toast.png'%PHASE)
    chk('toast bottom center above composer, wraps inside screen', pg.evaluate("""()=>{
      const t=document.querySelector('#toast'),c=document.querySelector('#composer .cbox');
      if(!t||!c||!t.classList.contains('on'))return false;
      const r=t.getBoundingClientRect(),cr=c.getBoundingClientRect();
      return r.left>=16&&r.right<=innerWidth-16&&Math.abs((r.left+r.right)/2-innerWidth/2)<2
        &&r.bottom<=cr.top+2&&r.top>innerHeight/2
        &&getComputedStyle(t).color==='rgb(255, 255, 255)'}"""))
    pg.evaluate("OCM.toast('Скрываю',200)"); pg.wait_for_timeout(700)
    chk('toast auto-hides', pg.evaluate("getComputedStyle(document.querySelector('#toast')).display==='none'"))
    # photo preview
    pg.evaluate("src=>OCM.openImageLightbox(src,'Изображение','hero.png')",'data:image/png;base64,'+base64.b64encode(make_png(360,480,(90,90,98))).decode())
    pg.wait_for_timeout(600); pg.screenshot(path=SHOTS+'/%s_preview.png'%PHASE)
    chk('preview has close/download/share', pg.locator('.ocm-lightbox .ibtn').count()>=3)
    ctx.close(); b.close()
finally:
    srv.terminate()
print('---\n%d/%d checks passed'%(sum(res),len(res)))
if errs: print('ERRORS:',errs[:5])
sys.exit(0 if PHASE=='before' or (all(res) and not errs) else 1)
