"""Inspect ar, GNU tar metadata, ELF architecture and shipped app contents offline."""
import hashlib, io, tarfile
from pathlib import Path
from package_linux import APP, BUILD, OUT, assets

common=dict(assets())
def verify_tar(f,deb,arch):
    base=('opt/' if deb else '')+APP+'/'
    seen=set()
    files={}
    with tarfile.open(fileobj=f,mode='r|gz') as tar:
        for member in tar:
            path=member.name
            assert not path.startswith('/') and '..' not in Path(path).parts
            assert path not in seen
            seen.add(path)
            if member.issym():
                assert path=='usr/bin/'+APP and member.linkname=='/'+base+APP
                continue
            assert member.isfile() and member.uid==member.gid==0
            with tar.extractfile(member) as content:
                first=content.read(64)
                h=hashlib.sha256(first)
                while buf:=content.read(1024*512):h.update(buf)
            if path.startswith(base):files[path[len(base):]]=h.digest()
            if path==base+APP:
                assert first[:6]==b'\x7fELF\x02\x01' and int.from_bytes(first[18:20],'little')==arch
                assert member.mode==0o755
            if path==base+'chrome-sandbox':assert member.mode==(0o4755 if deb else 0o755)
            assert not path.endswith(('.env','.local','.log')) and 'default_app.asar' not in path
    assert all(k in files for k in (APP,'chrome-sandbox','chrome_crashpad_handler','resources/app/web/index.html','resources/app/desktop/linux.mjs','resources/app/src/tdPlan.js','resources/app/server/tdengine.mjs','resources/app/server/kafkaWrite.mjs'))
    assert 'resources/app/node_modules/mongodb-legacy/lib/index.js' in files
    assert 'resources/app/server/mongoChanges.mjs' in files
    assert 'resources/app/server/mongo.mjs' in files and 'resources/app/node_modules/mongodb/lib/index.js' in files
    for k,v in common.items():assert files['resources/app/'+k]==hashlib.sha256(v).digest(),k
    if deb:assert 'usr/bin/'+APP in seen and 'usr/share/applications/'+APP+'.desktop' in seen
    return files

results=[]
for name,arch,machine in [('x64','amd64',62),('arm64','arm64',183)]:
    tgz=OUT/f'TaoTao-Tools-linux-{name}-v{BUILD}.tar.gz'
    deb=OUT/f'{APP}_{BUILD}_{arch}.deb'
    with tgz.open('rb') as f:files=verify_tar(f,False,machine)
    with deb.open('rb') as ar:
        assert ar.read(8)==b'!<arch>\n'
        for part in ('debian-binary','control.tar.gz','data.tar.gz'):
            header=ar.read(60)
            assert header[:16].strip().decode()==part and header[58:]==b'\x60\n'
            n=int(header[48:58])
            data=ar.read(n)
            assert len(data)==n
            if n%2:assert ar.read(1)==b'\n'
            if part=='debian-binary':assert data==b'2.0\n'
            elif part=='control.tar.gz':
                with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as ctrl:
                    assert 'Architecture: '+arch in ctrl.extractfile('control').read().decode()
            else:assert verify_tar(io.BytesIO(data),True,machine)==files
        assert not ar.read()
    for p in (tgz,deb):results.append(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.name)
    print(arch,len(files),'verified',flush=True)
(OUT/'TaoTao-Linux-SHA256SUMS').write_bytes(('\n'.join(results)+'\n').encode())
