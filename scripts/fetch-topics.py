"""Retrieve public reference texts only. Never execute upstream examples."""
import concurrent.futures as pool,json,subprocess,re,base64,hashlib
from pathlib import Path
from urllib.parse import quote
out=Path('../output')
folder=out/'topics'
folder.mkdir(exist_ok=True)
queue=[]
for name,pattern in [('cs','^(LICENSE|计算机组成原理/|操作系统/|数据结构/)'),('llm','^(LICENSE|docs/chapter[123467]/)'),('java','^(LICENSE|docs/java/(basis|jvm|concurrent|collection)/)')]:
 d=json.loads((out/(name+'-tree.json')).read_text(encoding='utf8'))
 for x in d['tree']:
  s=x['path']
  if not re.search(pattern,s) or not (s.startswith('LICENSE') or s.endswith('.md') and x.get('size',0)>11000):continue
  if name=='java' and not re.search('LICENSE|java-basic|java-collection|java-concurrent|java-memory|jvm-|thread-pool|garbage|class-loading|hashmap|arraylist|volatile|synchronized|java-collections',s):continue
  queue.append((name,s,x['url']))
d=json.loads((out/'cpp-tree.json').read_text(encoding='utf8'))
for x in d['tree']:
 path=x['path']
 if re.match('zh/cpp/(algorithm|container|chrono|filesystem|io|iterator|memory|meta|numeric|ranges|regex|thread|utility|container/vector|containers|atomic|error|concepts|numeric/math|numeric/random|types|locale|coroutine|string/basic_string|io/basic_istream|io/basic_ostream|language|language/classes|language/expressions|language/initialization|language/operators|language/types|language/lambda|language/virtual|language/templates|language/reference|language/raii|language/move_constructor|language/exceptions|language/storage_duration|language/pointer|language/const_cast|language/constexpr)\\.html$',path):queue.append(('cpp',path,x['url']))
import sys
if 'cpp' in sys.argv:queue=[q for q in queue if q[0]=='cpp']
def fetch(j):
 name,path,api=j
 dest=folder/(name+'--'+path.replace('/','~'))
 if dest.exists():return
 repo=api.split('/repos/')[1].split('/git/')[0]
 urls=[api, 'https://cdn.jsdelivr.net/gh/'+repo+'@HEAD/'+quote(path)]
 for url in urls:
  try:
   data=subprocess.check_output(['curl.exe','-fsSL','--connect-timeout','9','--max-time','48',url],stderr=subprocess.DEVNULL)
   if url==api:data=base64.b64decode(json.loads(data)['content'])
   if len(data)<150:continue
   checksum=hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
   if checksum!=api.split('/')[-1]:continue
   dest.write_bytes(data)
   return
  except Exception:pass
 print('unavailable',name,path,flush=True)
print(len(queue),flush=True)
with pool.ThreadPoolExecutor(6) as ex:list(ex.map(fetch,queue))
