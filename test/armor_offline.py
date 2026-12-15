"""裝甲逐格預覽：python3 test/armor_offline.py <輸出夾>（會自己打包、開本機伺服器）"""
import sys,os,subprocess,threading,http.server,functools,shutil
from playwright.sync_api import sync_playwright
out=os.path.abspath(sys.argv[1]);root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.makedirs(out+'/out',exist_ok=True);os.makedirs(out+'/models',exist_ok=True)
subprocess.run(['npx','esbuild','src/preview/armor.js','--bundle','--format=iife','--global-name=ArmorLib','--outfile='+out+'/out/armor.js','--log-level=warning'],cwd=root,check=True)
shutil.copy(root+'/test/armor_offline.html',out+'/index.html');shutil.copy(root+'/assets/armor/ArmorVisor-lite.glb',out+'/models/ArmorVisor.glb')
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=out));threading.Thread(target=srv.serve_forever,daemon=True).start()
UP="{L:{x:860,y:330,size:90},R:{x:420,y:330,size:90}}"
palm=[('1_palms',f"run(400,()=>person({{hands:{UP}}}))"),
 ('2_fist',"run(500,()=>person({hands:{L:{x:860,y:330,size:90,curl:1},R:{x:420,y:330,size:90,curl:.5}}}))"),
 ('3_back',"run(500,()=>person({hands:{L:{x:860,y:330,size:90,back:1,label:'Left'},R:{x:420,y:330,size:90,rot:.6,tilt:.6}}}))"),
 ('4_nohands',"run(500,()=>person({full:1,sw:130,sy:230}))"),
 ('5_charge',"run(1500,()=>person()).then(()=>run(560,()=>person({hands:{R:{x:430,y:330,size:100}}})))"),
 ('6_fire',"run(330,()=>person({hands:{R:{x:430,y:330,size:100}}}))"),
 ('7_fire',"run(170,()=>person({hands:{R:{x:430,y:330,size:100}}}))"),
 ('8_side',"run(1500,()=>person()).then(()=>run(920,()=>person({hands:{L:{x:850,y:330,size:100,tilt:-.8}}})))")]
F="full:1,sw:%d,sy:%d%s"
fit=[('a_near',"run(900,()=>person())"),
 ('b_far',"run(900,()=>person({"+F%(120,190,"")+"}))"),('c_farther',"run(900,()=>person({"+F%(75,250,",noface:1")+"}))"),
 ('d_turn',"run(900,()=>person({"+F%(120,190,",turn:.8")+"}))"),('e_turn_near',"run(900,()=>person({turn:-.7}))"),
 ('f_takeoff',"run(900,()=>person({"+F%(120,190,"")+"})).then(()=>{A.launch.onclick();return run(120,()=>person({"+F%(120,190,"")+"}))})"),
 ('g_landed',"run(3000,()=>person({"+F%(120,190,"")+"}))")]
# 第二個參數選哪一組：fit＝貼身、palm＝手與掌心炮
shots=fit if len(sys.argv)>2 and sys.argv[2]=='fit' else palm
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-proxy-server','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']);pg=b.new_page(viewport={'width':1280,'height':720})
    pg.on('pageerror',lambda e:print('ERR',e));pg.on('console',lambda m:m.type in('error','warning') and 'GPU stall' not in m.text and print(m.text[:300]))
    pg.goto(f'http://127.0.0.1:{srv.server_port}/index.html');print('wear',pg.evaluate('wear()'))
    pg.evaluate('run(1400,()=>person(),50)');pg.screenshot(path=out+'/0_assemble.jpg',type='jpeg');pg.evaluate('run(2300,()=>person(),50)')
    for n,js in shots:
        pg.evaluate(js);pg.screenshot(path=f'{out}/{n}.jpg',type='jpeg');print(n,pg.evaluate('A.status.textContent'))
    print('sounds',pg.evaluate('sounds'))
    b.close()
