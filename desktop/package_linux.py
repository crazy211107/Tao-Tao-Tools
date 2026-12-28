"""Cross-build Linux archives without running any downloaded target executable."""
import gzip, hashlib, io, json, os, shutil, struct, sys, tarfile, tempfile, time, urllib.request, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
CACHE = ROOT/'node_modules/.cache/linux-desktop'
OUT = ROOT/'output'
VERSION = '45.7.0'
# Pinned from the npm electron package checksums.json, verified before extraction.
HASHES = {
 'linux-x64': '12d485d751fd7b301898d7186704f8826e639d9d246be12edc7f3bb0090e768d',
 'linux-arm64': '34f0aa414768e9703a00dc64fcd9e318ed4a65fa182e4ccac5e6b2e86c1121a8',
 'win32-x64': '911cf1d9f6f0af55971f53a3e316b5c22706eaba6c54095f976446932c3cfd82',
}
APP='taotao-tools'
BUILD='4.15.4'
ENTRY=f"""[Desktop Entry]
Type=Application
Name=TaoTao Tools
Name[zh_CN]=涛涛工具箱
Comment=Developer tools, MongoDB, Kafka and TDengine
Exec={APP}
Icon={APP}
Terminal=false
Categories=Development;Utility;
StartupWMClass=TaoTao Tools
Actions=Kafka;TDengine;MongoDB;

[Desktop Action MongoDB]
Name=MongoDB
Exec={APP} --mongo

[Desktop Action Kafka]
Name=Kafka
Exec={APP} --kafka

[Desktop Action TDengine]
Name=TDengine
Exec={APP} --tdengine
"""

def runtime(platform):
    name=f'electron-v{VERSION}-{platform}.zip'
    file=CACHE/name
    if not file.exists():
        tmp=file.with_suffix('.partial')
        with urllib.request.urlopen(f'https://github.com/electron/electron/releases/download/v{VERSION}/{name}',timeout=120) as res, tmp.open('wb') as target:
            shutil.copyfileobj(res,target)
        if hashlib.sha256(tmp.read_bytes()).hexdigest()!=HASHES[platform]:
            raise ValueError('Download checksum failed')
        tmp.replace(file)
    if hashlib.sha256(file.read_bytes()).hexdigest()!=HASHES[platform]:
        raise ValueError('Runtime integrity failure')
    return zipfile.ZipFile(file)

def assets():
    import subprocess
    manifest = "import {driverFiles} from './desktop/mongo-files.mjs';console.log(JSON.stringify(driverFiles))"
    for filename in json.loads(subprocess.check_output(['node','--input-type=module','-e',manifest])):
        yield filename,Path(filename).read_bytes()
    yield 'package.json',json.dumps(dict(name=APP,productName='TaoTao Tools',version=BUILD,main='desktop/linux.mjs',type='module')).encode()
    for path in [Path('desktop')/x for x in ['backend.mjs','linux.mjs','linux-protocol.mjs']]+[Path('src/kafkaQuery.js'),Path('src/kafkaWrite.js'),Path('src/tdPlan.js'),Path('src/window/cards.js'),Path('src/window/knowledge.json'),Path('src/window/Apache-LICENSE.txt'),Path('design/home-v1/README.md')]+list(Path('server').glob('*.mjs')):
        yield path.as_posix(),path.read_bytes()
    for file in [*Path('src/wallpaper').glob('*.txt'),Path('src/wallpaper/koi/LICENSE')]:
        yield file.as_posix(),file.read_bytes()
    for folder,dest in [('dist','web'),('node_modules/kafkajs','node_modules/kafkajs')]:
        for file in Path(folder).rglob('*'):
            if not file.is_file() or file.is_symlink():continue
            rel=file.relative_to(folder).as_posix()
            if folder=='dist' and not (rel.startswith('assets/') or rel in ['index.html','mark.svg','icon-192.png','icon-512.png','box.webp','manifest.webmanifest']):continue
            if folder!='dist' and not (rel.startswith('src/') or rel in ['index.js','package.json','LICENSE']):continue
            yield dest+'/'+rel,file.read_bytes()
    for p,meta in json.loads(Path('package-lock.json').read_text(encoding='utf8'))['packages'].items():
        if p and not meta.get('dev') and Path(p).is_dir():
            for f in Path(p).iterdir():
                if f.is_file() and f.stem.lower() in ['license','licence','ofl','notice']:
                    yield 'licenses/'+p.replace('/','-')+'-'+f.name,f.read_bytes()

def qa():
    dest=CACHE/'test-electron'
    with runtime('win32-x64') as z:
        for item in z.infolist():
            if item.filename!='resources/default_app.asar':z.extract(item,dest)
    app=dest/'resources/app'
    for path,body in assets():
        f=app/path
        f.parent.mkdir(exist_ok=True,parents=True)
        f.write_bytes(body)
    print(dest/'electron.exe')

def put(tar,name,data,mode=0o644,link=None):
    item=tarfile.TarInfo(name)
    item.mode=mode
    item.mtime=int(time.time())
    item.uname=item.gname='root'
    if link:
        item.type=tarfile.SYMTYPE
        item.linkname=link
    item.size=len(data)
    tar.addfile(item,io.BytesIO(data))

def payload(archive,platform,deb,common):
    base=('opt/' if deb else '')+APP+'/'
    with runtime(platform) as z,tarfile.open(archive,'w:gz',compresslevel=5,format=tarfile.GNU_FORMAT) as tar:
        for f in z.infolist():
            if f.is_dir() or f.filename=='resources/default_app.asar':continue
            name=f.filename
            if name=='electron':name=APP
            mode=0o755 if (f.external_attr>>16)&0o111 else 0o644
            if name=='chrome-sandbox' and deb:mode=0o4755
            info=tarfile.TarInfo(base+name)
            info.mode=mode
            info.size=f.file_size
            info.mtime=int(time.time())
            info.uname=info.gname='root'
            with z.open(f) as src:tar.addfile(info,src)
        for name,data in common:put(tar,base+'resources/app/'+name,data)
        put(tar,base+'README.md',Path('desktop/LINUX.md').read_bytes())
        if deb:
            put(tar,'usr/bin/'+APP,b'',0o777,'/'+base+APP)
            put(tar,'usr/share/applications/'+APP+'.desktop',ENTRY.encode())
            put(tar,'usr/share/icons/hicolor/512x512/apps/'+APP+'.png',Path('public/icon-512.png').read_bytes())

def debfile(target,arch,work):
    control=f"""Package: {APP}
Version: {BUILD}
Architecture: {arch}
Section: utils
Priority: optional
Maintainer: TaoTao Tools <desktop@taotao.invalid>
Depends: libc6 (>= 2.31), libgtk-3-0 | libgtk-3-0t64, libnss3, libnspr4, libasound2 | libasound2t64, libatk-bridge2.0-0 | libatk-bridge2.0-0t64, libdrm2, libgbm1, libxkbcommon0, libx11-6, libxcb1, libxcomposite1, libxdamage1, libxfixes3, libxrandr2, libxext6, libdbus-1-3, libcups2 | libcups2t64, libexpat1
Recommends: fonts-noto-cjk
Description: TaoTao desktop toolbox
 Local developer tools, Kafka explorer and TDengine client.
"""
    (work/'debian-binary').write_bytes(b'2.0\n')
    with tarfile.open(work/'control.tar.gz','w:gz',format=tarfile.GNU_FORMAT) as tar:
        put(tar,'control',control.encode())
    with target.open('wb') as ar:
        ar.write(b'!<arch>\n')
        for name in ['debian-binary','control.tar.gz','data.tar.gz']:
            f=work/name
            n=f.stat().st_size
            ar.write(f'{name:<16}{int(time.time()):<12}{0:<6}{0:<6}100644  {n:<10}\x60\n'.encode('ascii'))
            with f.open('rb') as src:shutil.copyfileobj(src,ar)
            if n%2:ar.write(b'\n')

def build(platform):
    arch='amd64' if platform=='linux-x64' else 'arm64'
    common=list(assets())
    with tempfile.TemporaryDirectory(dir=CACHE) as work:
        work=Path(work)
        dest=OUT/f'TaoTao-Tools-{platform}-v{BUILD}.tar.gz'
        payload(work/dest.name,platform,False,common)
        (work/dest.name).replace(dest)
        print('OK',dest,flush=True)
        deb=OUT/f'{APP}_{BUILD}_{arch}.deb'
        payload(work/'data.tar.gz',platform,True,common)
        debfile(work/deb.name,arch,work)
        (work/deb.name).replace(deb)
        print('OK',deb,flush=True)

if __name__=='__main__':
    CACHE.mkdir(parents=True,exist_ok=True)
    OUT.mkdir(exist_ok=True)
    if '--qa' in sys.argv:qa()
    else:
        for platform in ('linux-x64','linux-arm64'):
            if len(sys.argv)==1 or platform in sys.argv:build(platform)
