"""Read-only Codex configuration and skill inventory. Python 3 and PyYAML."""
import json, re, subprocess, os
from collections import defaultdict
from pathlib import Path
import yaml

root = Path.cwd()
home = Path.home()
base = Path(os.environ.get("CODEX_HOME", home / ".codex"))
def read(path):
    return path.read_text(encoding="utf-8-sig") if path.is_file() else ""
def run(*args):
    try:
        return subprocess.run(["codex",*args],capture_output=True,text=True,encoding="utf-8",errors="replace",timeout=12,check=True).stdout.strip()
    except (OSError,subprocess.SubprocessError):
        return "unavailable"
config = read(base / "config.toml")
selected = re.search(r'(?m)^model\s*=\s*"([^"]+)"',config)
model = selected[1] if selected else "auto"
try: known = [m["slug"] for m in json.loads(read(base/"models_cache.json"))["models"]]
except (ValueError,KeyError): known=[]
skills = defaultdict(list)
invalid = []
for label,path in [('codex',base/'skills'),('user',home/'.agents/skills'),('project',root/'.agents/skills')]:
    for p in sorted(path.glob('*/SKILL.md')):
        try:
            data=read(p)
            meta=yaml.safe_load(data.split('---',2)[1])
            if not meta.get("description") or not meta.get("name"): raise ValueError()
            skills[meta['name']].append((label+'/'+p.parent.name,hash(data)))
        except (yaml.YAMLError,AttributeError,ValueError,IndexError,KeyError): invalid.append(label+'/'+p.parent.name)
flags = run("features","list")
retired = [line.split()[0] for line in flags.splitlines() if ' removed ' in line and re.search(r'(?m)^'+re.escape(line.split()[0])+r'\s*=',config)]
duplicates = {k:dict(roots=[a for a,b in v],identical=len({b for a,b in v})==1) for k,v in skills.items() if len(v)>1}
print(json.dumps(dict(cli=run('--version'),model=model,inLocalCatalog=model in known,skillsChecked=sum(map(len,skills.values()))+len(invalid),invalid=invalid,configuredMcp=re.findall(r'(?m)^\[mcp_servers\.([\w-]+)\]',config),retiredFlags=retired,duplicates=duplicates),indent=2,ensure_ascii=False))
