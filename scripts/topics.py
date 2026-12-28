"""Build offline reading cards from the documented local sources. Source files are read as text only."""
import json,re,tarfile,random
from collections import Counter,defaultdict
from pathlib import Path
from urllib.parse import quote
from bs4 import BeautifulSoup

src=Path('../output')
folder=src/'topics'
dest=Path('src/window')
seen=set()
pools=defaultdict(list)
rng=random.Random(610)
risk=r'破解|密码|黑客|漏洞|免杀|密钥|绕过|盗取|攻击|提权|木马|侵入|恶意|代码注入|扫描端口|渗透|爆破|敏感信息|窃取|伪造|欺骗|口令|暴力|病毒|加密算法|恶意|挖矿|弹药|后门'
def add(origin,topic,title,text,url,kind='原理'):
    title=re.sub(r'[\ufeff\u200b\u200e]', '', title).strip()
    text=re.sub(r'[\ufeff\u200b\u200e]', '', text).strip()
    if re.search('编者|公众号|管理员权限|视频|博文|错误示范|破解|上述|优惠|下篇|^这|^以上|^结论[0-9]|^注：|在线阅读|本仓库|本课程|本系列| 见图|配图|课后|我们|问题描述|怎么做|本课|写作|读者|举例|^这里只|本章|上篇|如表|参阅|^执行 |^核对|^在下|^这个|^上例|^例[0-9]|^运行 |/etc/|^示例',title+text):return
    if origin=='cpp' and kind=='标准库':
        text=text.replace(title+' 用于','',1).removeprefix(title+'：')
        text='C++ '+title+'：'+text
    text=text.strip()
    key=re.sub(r'\s','',text).casefold()
    if not title or key in seen or not 4<=len(text)<=200 or len(title)>65 or re.search(risk,title+text):return
    seen.add(key)
    pools[origin].append(dict(origin=origin,topic=topic,title=title,text=text,url=url,kind=kind))

def clean(s):
    s=re.sub(r'[⭐️🔥✅💡☆★]|\{#[^}]+\}|\[\^[^\]]+\]','',s)
    s=re.sub(r'\[([^]]+)\]\([^)]+\)',r'\1',s)
    s=re.sub(r'</?(b|em|strong|br|code)>|[\x60*]','',s)
    return re.sub(r'\s+',' ',s).strip()

def extract(origin,topic,doc,url):
    doc=re.sub(r'\x60{3}.*?\x60{3}|<!--.*?-->','\n',doc,flags=re.S)
    heading=topic
    for line in doc.splitlines():
        line=clean(line)
        line=re.sub(r'^[⭐️🔥✅💡☆★\s]+','',line)
        if 'docker'==origin and re.search(r'删除|停止|命令|重启|生产环境|镜像源|\$|一键|运行以下|替换为|执行 docker|核对|修改配置|危险|清理|授权|加群|特权|证书',line):continue
        if line.startswith('#'):
            t=re.sub(r'^[#\d\s.、）(（)]+','',line).strip()
            if 2<=len(t)<=40 and not re.search(r'[\[\]{}<>|\\]|练习|示例|小结|总结|思考|前言|概述|说明|总结|参考资料|快速开始|实战|本节|本章|扩展阅读|代码|运行结果|小结|补充|导读|回顾|演示|问题|一图|步骤|图解|工作流程|面试题|更多|案例|总结|引言',t):
                heading=t
            continue
        if origin=='CS' and line.startswith('1.'):line=line[2:]
        line=re.sub(r'^(?:[>+•-] |[0-9]+[.、）] *)','',line).strip()
        for s in line.split('。'):
            s=s.strip()
            if not 18<=len(s)<=122 or len(re.findall('[一-鿿]',s))<9: continue
            if re.search(r'[\[\]{}#<>|\\$=]|https?://|[！？？!?]|\.{2,}|……|注[:：]|TODO|[：:；;，、]$|www\.',s):continue
            if any(s.count(a)!=s.count(b) for a,b in ['()','（）','“”','「」']):continue
            if re.search(r'^(?:我|它|你|其|他|她|该|此|假设|比如|然后|对于|当我们|除了|在本|上面|主要|例如|具体|首先|先|而|相反|现在|与之|正如|这里只|那么|因此|但|当时|所以|在实际|同样|如果|为了|所谓|接着|使用这个|请|考虑|有了|假如|最后|此外|类似|从而|也就|前者|后者|通过这种|下面|还|当这|而且|接下来|注意|即|默认情况下|需要注意|可能|根据以上|以上|可以看到|如|在这里|第二|第一|在此|首先|有兴趣|再来看|通常来说|先来|不同的是|特别|最后|总结|[-（(，、：.。;；])|我们|本书|本章|本节|本小节|此时|这里|如下|如上|示例|下图|如图|例子|下文|上文|这些|这种|这个|这时|这样|这就|这是|这也|下面|上面|以下|上述|你|它们|它的|这个|这两|这一步|这部分|接下来|在前|前面|后续|刚才|前文|其余|上一|下一节|本项目|译者|由此|此处|请参|参见|更多|下列|点击|之前提到|作者|面试|笔者|读者|下方|可见|推荐阅读|输出结果|示意|运行结果|如前|这一|本教程|上图|本篇|广告|关注公众号|之前的|订阅|微信|群聊|大家|一文|后面|上边|当前版本|链接|官网|网址|目前|最新|当年|上述|你的|演示|一个简单|仔细|来看|现在|先看|感兴趣|可参考|建议|试试|下述|如前|接着|举个|简单来|号所示|本次|此命令|下边|这类|本文|本例|附录',s):continue
            if not re.search('可以|有|是|能|用于|允许|避免|保存|包括|称|代表|执行|负责|需要|表示|使用|保存|提供|基于|作用|实现|保证|通过|必须|指|组成|通常|分为|采用|形成|必要|不同|存储|定义|当|支持|适合|不会|将|决定|共享|使得|主要|规则|发生|自动|之间|默认|位于|提高|选择|管理|依赖|负责|记录|生成|创建|适用于|只有|缺点|包含|随着|优点|进行|控制|优先|提高|降低',s): continue
            if origin=='docker' and not re.search('镜像|容器|编排|挂载|构建|服务|数据卷|集群|存储|节点|Docker|[A-Za-z]{3}',s):continue
            add(origin,topic,heading,s+'。',url)
for f in sorted(folder.glob('*--*.md')):
    k,path=f.name.split('--',1)
    path=path.replace('~','/')
    repo={'llm':'datawhalechina/happy-llm','cs':'SSHeRun/CS-Xmind-Note','java':'Snailclimb/JavaGuide'}[k]
    topic={'llm':'大模型','java':'Java','cs':'计算机硬件' if path.startswith('计算机组成') else '数据结构' if path.startswith('数据结构') else '操作系统'}[k]
    sha=json.loads((src/(k+'-tree.json')).read_text(encoding='utf8'))['sha']
    extract({'llm':'HappyLLM','java':'JavaGuide','cs':'CS'}[k],topic,f.read_text(encoding='utf8'),'https://github.com/'+repo+'/blob/'+sha+'/'+quote(path))
with tarfile.open(src/'docker-source.tgz','r|gz') as tar:
    for entry in tar:
        path=entry.name.split('/',1)[-1]
        if path.startswith('_images/'):break
        if not re.match(r'\d+_.*/\d+.*\.md$',path) or re.search('security|hack|vuln|attack|penetrat|privileg',path):continue
        extract('docker','Docker',tar.extractfile(entry).read().decode('utf8'),'https://github.com/yeasy/docker_practice/blob/master/'+quote(path))

with tarfile.open(src/'arch.tgz','r|gz') as tar:
    for entry in tar:
        path=entry.name.split('/',1)[-1]
        if path=='30-conclusion.Rmd':break
        if not re.match(r'(1[1-9]|2[012])-.*Rmd$',path):continue
        topic='计算机硬件' if path[:2] not in ['14','17','20','22'] else '系统软件'
        extract('arch',topic,tar.extractfile(entry).read().decode('utf8'),'https://github.com/foxsen/archbase/blob/main/'+path)

for f in sorted(folder.glob('cpp--*.html')):
    path=f.name[5:-5].replace('~','/')[3:]
    url='https://zh.cppreference.com/w/'+path
    soup=BeautifulSoup(f.read_text('utf8'),'lxml')
    for row in soup.select('tr.t-dsc'):
        cols=row.find_all('td',recursive=False)
        if len(cols)!=2 or not cols[0].find('a'): continue
        for i in row.select('.t-mark-rev,.t-mark'):i.decompose()
        key=cols[0].get_text(' ',strip=True).strip()
        msg=cols[1].get_text(' ',strip=True).strip().rstrip('。')
        if not key or not re.search('[a-z]',key) or len(key)>56 or len(re.findall('[一-鿿]',msg))<4:continue
        if re.search(r'弃用|移除|不再|参阅|未定义|[0-9]+,|\.{2}',msg+key):continue
        if path=='cpp/container/vector':key='vector::'+key
        add('cpp','C++',key,key+' 用于'+msg+'。' if re.match('^[获取设查返表创检构计将提定删插拷判交移找生存分读转输迭选测比解]',msg) else key+'：'+msg+'。',url,'标准库')
    if 'language/' in path:
        heading=soup.find('h1')
        extract('cpp','C++','# '+heading.get_text(' ',strip=True)+'\n'+'\n'.join(p.get_text(' ',strip=True) for p in soup.select('p')),url)
def files(name,pattern):
    with tarfile.open(src/name,'r|gz') as t:
        for m in t:
            if m.isfile() and re.search(pattern,m.name):
                yield m.name.split('/',1)[1], t.extractfile(m).read().decode('utf8')

for name,data in files('tldr-source.tar.gz',r'/pages.zh/[^/]+/[^/]+\.md$'):
    cmd=name.split('/')[-1][:-3]
    if re.search(r'(?i)aircrack|hack|crack|nmap|hydra|metasploit|gobuster|sqlmap|nikto|brute|john|passw|exploit|hashcat|masscan|msf|ettercap|netcat|medusa|etter|payload|ncat|dirb|tshark|tcpdump|sniff|nuclei|burp|ffuf|wpscan|radare|shred|etter|fuzz|reverse|shellcode|kali|exiftool|rm$|mkfs|^dd$|^nc$|^su$|passwd|sudo|ssh|gpg|openssl|netstat|whois|subfinder|enum|packet|recon|smb|zap|wireshark|scan|crypt|forens|dump|spoof|arp|auth|xss|comprom|cert|dns|whatweb|cve-|evil|sploit|crunch|hash|cobalt|steghide|tunnel|burp|cipher|proxy|steg|pwn|^tor|wordlist|bettercap|socat|hydra|binwalk|malware|gdb|ghidra|dirsearch|gau$|jwt|ninja-|ipmitool|ncrack|airmon|^zmap|caplet|xhydra|ftp|httpx|keychain|^ip$|^ufw|hping|iptables',cmd):continue
    if re.search(r'漏洞|破解|渗透|注入|爆破|靶机|入侵|攻击|远程控制|抓包|窃取|恶意|字典文件|逆向|反向 shell|嗅探|扫描端口|密码学|口令|暴力|绕过|提权|有效载荷|挖掘子域|爬取|隐匿|伪造|枚举子域|钓鱼|解密|匿名网络|端口扫描|勒索',data):continue
    url='https://github.com/tldr-pages/tldr/blob/main/'+name
    for desc,code in re.findall(r'^- (.+?)\n+\x60([^\n]+?)\x60$',data,re.M):
        desc=clean(desc).rstrip(':：。')
        if not 7<=len(desc)<=54 or len(code)>105 or len(re.findall('[一-鿿]',desc))<4:continue
        if re.search(r'删除|移除|清空|覆写|覆盖|卸载|丢弃|重启|关机|执行脚本|移除|强制|停止|关闭|清除|销毁|格式化磁盘|杀死|重置|密码|密钥|密文|凭据|令牌|加密|口令|防火墙|上传|扫描|权限|证书|隧道|代理|令牌|身份验证|管理员|显示帮助|帮助信息|版本信息|版本号|查看版本|打印版本|获取帮助|显示版本|更多信息|查看原命令|原始命令|查看命令的文档|命令的帮助|帮助页面|打印帮助|命令的文档|显示文档|帮助文本|简短帮助|查看帮助|列出帮助|^同上|^与上|^在上|^同样|^也|^将其|^使用相同|^如上|^类似|^然后|^如前|^像|^在此|^为其|\bsudo\b|\brm\b|\bdel\b|\bpasswd\b|https?://|[;&]|/dev/|--force|\.exe|[><]\s*/',desc+code,re.I):continue
        topic='Git' if cmd.startswith('git') else {'windows':'Windows','osx':'macOS','linux':'Linux','android':'Android'}.get(name.split('/')[1],'命令行')
        if cmd.startswith(('docker','kubectl','helm','podman','kube','vagrant')):topic='容器与部署'
        if code.count('{{')!=code.count('}}') or len(code)<4 or code.startswith('tldr '):continue
        if topic in ['Windows','macOS','Android'] or '/dos/' in name:continue
        if cmd.startswith('docker'):topic='Docker'
        elif topic=='命令行' and re.match(r'^(ls|cd|tail|sed|cut|awk|echo|cat|touch|top|head|df|du|pwd|less|more|find|tree|dir|shell|bash|grep|sort|uniq|env|tar|vim|vi|nano|tmux|ps|curl|wget|gzip|zip|unzip|chmod|chown|mkdir|basename|which|file|mv|cp|wc|ln|test|xargs|diff|date|uname|man|systemctl|tee|alias|sudo|export|tr|screen|free|time|read|watch|ssh|whoami|tail|printf|lsof|uptime|kill|su|adduser|crontab|umask|dmesg|cmp|set|du|history)\Z',cmd):topic='Linux'
        add('tldr',topic,cmd+' · '+desc,code,url,'命令示例')


with tarfile.open(src/'d2l-master.tgz','r|gz') as tar:
    for entry in tar:
        path=entry.name.split('/',1)[-1]
        if path.startswith('contrib/'):break
        if not path.startswith('chapter_') or not path.endswith('.md') or '_origin' in path or re.search('chapter_(preface|installation|appendix|references)',path):continue
        topic='大模型' if re.search('attention|natural-language|recurrent|transformer|bert',path) else '深度学习'
        data=tar.extractfile(entry).read().decode('utf8')
        data=re.sub(r':cite:\x60[^\x60]+\x60','',data)
        data=re.sub(r':\w+:\x60[^\x60]+\x60','以下',data)
        data=re.sub(r'([\u4e00-\u9fff，、])\n(?=[\u4e00-\u9fffA-Za-z])',r'\1',data)
        extract('D2L',topic,data,'https://github.com/d2l-ai/d2l-zh/blob/master/'+path)

for line in Path('scripts/knowledge-core.txt').read_text(encoding='utf8').splitlines():
    add('TaoTao',*line.split('|'))
def score(r):
    t=r['text']
    return (5 if r['topic']!='命令行' else 3)+(len(t)>=24)+(len(t)<100)+bool(re.search(r'表示|可用|通常|是|称为|包含|默认|通过|必须|因此|避免|定义',t))-5*bool(re.search('^第|操作步骤|^在此|^图|^表|^注意|^其|^当它|^你|^它|^以上|上述|^其余|^示例|版本号|版本信息|前面|参考|^第二|^简单地|^从这|这里|学过|^说明|^此|这些|目前|建议|:numref|通过以下|上节|例如|小节|^考虑|下所示|上所示|下面|^所以|本节|^接着|^这个|教程|相关章节|本小节|本例|上图|^很多人|^再看|刚刚|^在上|所示|\\[|\\]|:ref:|前一节|上一个|上一节|以后|一节|如果你|更详细|请看|本部分|看到|^先|^如图|^类似|^相较于|^是不是|面试|下的例子|如下|此处|今天|内容如下|以下|本书|^下图|^接下来|^上面|^最后|回顾|\\d{4}年|待补充|^补充|^写入|获取更多|\\.{3}|\\bhttps|小伙伴|^--|/dev/|^执行|^然后|^核对|^ #',t))
deck=pools.pop('TaoTao')
allcards=[r for rows in pools.values() for r in rows]
rng.shuffle(allcards)
allcards.sort(key=score,reverse=True)
print('candidate',len(allcards))
rest=allcards[:10000-len(deck)]
rng.shuffle(rest)
deck.extend(rest)
print(Counter(r['topic'] for r in deck))
print(Counter(r['origin'] for r in deck))
assert len(deck)==len({c['text'] for c in deck})==10000
(dest/'knowledge.json').write_text(json.dumps(deck,ensure_ascii=False,separators=(',',':')),encoding='utf8')
(dest/'Apache-LICENSE.txt').write_bytes((folder/'java--LICENSE').read_bytes())
