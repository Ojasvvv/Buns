"""Public, time-sensitive questions submitted to Bun. No keystroke monitoring."""
import re, json, asyncio, sys
from pathlib import Path
from urllib.parse import urlsplit, urlencode
import urllib.request

OFFICE = re.compile(r"\b(?:vice[ -])?(?:president|prime minister|premier|chancellor|head of (?:state|government)|governor|mayor|ceo|chair(?:man|person)?|chief minister|secretary of state|monarch|king|queen|foreign minister|finance minister|pm\b(?= of))\b",re.I)
FRESH = re.compile(r"\b(?:currently|latest|today|tonight|tomorrow|right now|this (?:week|month|year|morning)|news|recent(?:ly)?|current|upcoming|newest|still (?:available|alive|in office)|weather|forecast|exchange rates?|stock price|price of|prices? today|market cap|how much (?:is|does) .+ (?:cost|worth)|bitcoin price|election results?|medal tally|points table|match result|current affairs|live scores?|standings|who (?:leads|runs|heads|won)|release date|in stock)\b",re.I)
EXPLICIT = re.compile(r"^(?:(?:please|can (?:you|u)|could (?:you|u)|will (?:you|u))\s+)*(?:/web |(?:do a )?web search(?: for)?[: ]+|search (?:the )?(?:internet|web|online|google)(?: for)?[: ]+|look up |google |search (?:for )?|check online (?:for )?|verify online |browse the web for )|\b(?:search (?:the )?web|look (?:that|it) up|check online|with sources|cite sources)\b",re.I)
NO = re.compile(r"\b(?:offline|without (?:using )?(?:the )?(?:internet|search\w*|brows\w*|web)|(?:don['’]?t|do not|never|no|avoid|skip) (?:use |using )?(?:the )?(?:internet|brows\w*|search\w*|google|web|tools?|online|look up)|from memory|no lookup)\b",re.I)
LOCAL = re.compile(r"@|[/\\~]|https?:|\b(?:my|mine|our|me@|private|password|token|secret|credential|api[ -]?key|clipboard|inbox|localhost|internal|confidential|file|folder|desktop|terminal|laptop|installed|screenshot|chat history|calendar|email|messages|home directory|config|session|battery|wifi|running locally|am i running|on this (?:pc|computer|system|device)|clipboard|environment variable|passport|phone number|account|username|address|credit card|ssh|invoice|API_TOKEN|login|personal|mailbox|todo list|IP address)\b|\b\d{6,}\b|[a-zA-Z0-9_-]{32,}|\d+\.\d+\.\d+\.\d+",re.I)
TASK = re.compile(r"^(?:please )?(?:(?:tell me |give me )?(?:a |an )?(?:story|poem|joke|riddle|fictional|picture|drawing)|translate|rewrite|write|summarize|draft|imagine|pretend|make|draw|generate|compose|edit|open|set|create|save|delete|show me my|remind|increase|decrease|install|turn|update|run|send|call|play|find (?:a )?file|schedule|close|how (?:do|can) i|what does .* mean)\b",re.I)
FOLLOW = re.compile(r"^(?:(?:and|what about|how about) |(?:who|when|where|why|how|what) (?:was|is|did|does|are|were|old is|about) (?:he|she|they|his|her|their|it|that|the previous|the vice)\b|(?:search|check|try|verify|look it up)(?: again| online| it| please| now)?$|(?:sources?|really|are you sure|prove it|what about now)$)",re.I)
def clean(q):
    return ' '.join(q.strip().strip('?! .').split())
def eligible(q, *, explicit=False):
    if not q or len(q) > 175 or NO.search(q) or LOCAL.search(q):
        return False
    return not TASK.search(q) or bool(explicit and re.match(r"(?i)^(?:what does|how (?:do|can) i)\b", q))

def office_query(q):
    dated = re.search(r'\b(?:current|currently|today|former|past|previous|first|who was|who were|\d{4})\b', q, re.I)
    return q if dated else 'current ' + q


def intent(text,previous=''):
    """Only public, short, single-topic questions qualify for automatic lookup."""
    if '\n' in text or '`' in text:return ''
    q=clean(text)
    explicit = EXPLICIT.search(q)
    command = q.lower().startswith('/web ')
    if command:
        q = q[5:].strip()
    if re.search(r"(?i)\b(?:hello|hey|hi|how are you|good morning|good night|thank you|what day is it|what time is it|what is today.s date)\b",q) and not explicit:return ''
    if re.search(r"(?i)\b(?:do not|don't|dont|never|without|no|avoid)\b.{0,32}\b(?:search(?:ing)?|internet|online|brows(?:e|ing)|look(?:ing)? up|web|tools?)\b",q):return ''
    if not eligible(q, explicit=bool(explicit)) or re.search(r'(?i)\b(?:i am|i live|i work|i have|myself|mine|we have|our|for me at|my|password|secret|account)\b|[;={}<>]|\b\w+_\w+\b',q):return ''
    if re.fullmatch(r"(?i)(?:(?:please|can (?:u|you)|could (?:u|you)) )*(?:use google|web search|search(?: the web)?|check|verify|look)(?: for)?(?: it| that| this)?(?: up)?(?: again| now| please| online)?",q):
        return previous if eligible(previous, explicit=True) else ''
    if not explicit and re.search(r"(?i)\b(?:what does|how (?:does|do)|explain|define|meaning of|history of|write a|tell a|translate|change|switch)\b",q) and not re.search(r"(?i)\b(?:latest|recent|news|updates|search online|search the web)\b",q):
        return ''

    role=OFFICE.search(q)
    if role and re.search(r"\b(?:powers? of|role of|duties|job of|what is a|what does|definition|who was|former|first ever|in (?:19|20)\d\d)\b",q,re.I) and not explicit:return ''
    if not explicit and re.search(r"\b(?:what is (?:the )?current (?:in|through|density|flow)|latest (?:message|reply)|current (?:chat|time|date|window|directory|model|session|song|track|conversation|tab|page)|weathering|news article about)\b",q,re.I):return ''
    if not explicit and previous and eligible(previous, explicit=True) and FOLLOW.search(q):
        if re.fullmatch(r"(?i)try again|really|are you sure|prove it|sources?",q):return previous
        prevrole=OFFICE.search(previous)
        if prevrole and re.match(r'^(?:what about|how about|and) ',q,re.I):
            other=re.sub('^(?:what about|how about|and) ','',q,flags=re.I)
            # Reuse the previous country only when the new question names just the role.
            if role and not OFFICE.fullmatch(re.sub(r'^(?:the |a |an )', '', other, flags=re.I)):
                return office_query(other)
            if not OFFICE.search(other) and not FRESH.search(other) and len(other.split())<=4 and not re.search(r'\b(?:his|her|their|when|why|who|how|now|what)\b',other,re.I):
                return 'current '+prevrole[0]+' of '+other
        if prevrole and role:
            return previous.replace(prevrole[0],role[0],1)
        return clean(previous+' '+q)[:190]
    if not explicit and not role and not FRESH.search(q):return ''
    if role and not explicit and not re.search(r"(?i)\b(who|name|current|present|today|now|kaun|which|tell me)\b",q) and len(q.split())>5:return ''
    if not explicit and (q.lower().startswith(('explain ','define ','what is a ','what are the types of ')) and not role):return ''
    if explicit and not command:
        q=clean(EXPLICIT.sub('',q))
        if not q:return previous if eligible(previous, explicit=True) else ''
    if not eligible(q, explicit=bool(explicit)):return ''
    return office_query(q) if role else q


def safe(url):
    try:
        u=urlsplit(url)
        return (u.scheme=='https' and u.hostname and '.' in u.hostname and not u.username
                and not u.password and not u.port and not u.fragment and len(url)<280
                and not re.search(r'[\s<>"\[\]\\]|(?:token|secret|signature|session|passwd|key)=',url,re.I))
    except ValueError:return False

def google(query,home):
    # A dedicated BrowserOS tab, only the configured loopback MCP endpoint.
    from gateway.session_local import load_profile_config
    servers=load_profile_config(home).get('mcp_servers',{})
    cfg=servers.get('browseros_neo') or servers.get('browseros-neo') or {}
    url=cfg.get('url','')
    if not cfg.get('enabled',True) or not re.fullmatch(r'http://127\.0\.0\.1:\d+/mcp',url):return []
    sid=None
    count=0
    def rpc(method,params,notify=False):
        nonlocal sid,count
        count+=1
        body={'jsonrpc':'2.0','method':method,'params':params}
        if not notify:body['id']=count
        headers={'Content-Type':'application/json','Accept':'application/json, text/event-stream'}
        if sid:headers['Mcp-Session-Id']=sid
        req=urllib.request.Request(url,json.dumps(body).encode(),headers)
        with urllib.request.urlopen(req,timeout=6) as resp:
            sid=resp.headers.get('Mcp-Session-Id') or sid
            if notify:return
            for raw in resp:
                line=raw.decode().removeprefix('data:').strip()
                if line.startswith('{'):
                    data=json.loads(line)
                    if data.get('id')==count:return data['result']
        raise ValueError('No reply')
    def call(name,**args):
        r=rpc('tools/call',dict(name=name,arguments=args))
        if r.get('isError'):raise ValueError(name)
        return '\n'.join(b['text'] for b in r['content'] if b.get('type')=='text')
    rpc('initialize',dict(protocolVersion='2025-03-26',capabilities={},clientInfo={'name':'hermes','version':'1.0'}))
    rpc('notifications/initialized',{},True)
    page=None
    try:
        call('name_session',name='Bun research',category='research',summary='Check a public fact')
        opened=call('tabs',action='new',url='https://www.google.com/search?'+urlencode({'q':query}))
        page=int(re.match(r'opened page (\d+)\b',opened,re.I)[1])
        body=call('read',page=page,selector='#search',format='markdown')
        hits=[]
        for title,link,snip in re.findall(r'\[### ([^\]\n]+)\]\((https://[^\s)]+)\)([^\n]*)',body):
            if not safe(link) or urlsplit(link).hostname in {'google.com','www.google.com'}:continue
            hits.append({'title':title,'url':link,'description':snip})
        return hits[:5]
    finally:
        if page is not None:
            try:call('tabs',action='close',page=page)
            except Exception:pass
        if sid:
            try:
                with urllib.request.urlopen(urllib.request.Request(url,method='DELETE',headers={'Mcp-Session-Id':sid}),timeout=1):pass
            except Exception:pass

def compact(s,size):
    s=re.sub(r'!?\[([^\]]*)\]\([^)]*\)',r'\1',str(s or ''))
    s=re.sub(r'<[^>]{1,300}>|https?://\S+',' ',s)
    return ' '.join(s.split())[:size]

def plan_search(query):
    import runpy
    path = Path(__file__).resolve().parent / "bun-web-research/plan_search.py"
    return runpy.run_path(str(path))["lookup"](query)


async def fetch(query,home):
    try:
        hits = await asyncio.to_thread(plan_search, query)
        if hits:
            result = await documents(hits, "Alibaba")
            if result:
                return result
    except Exception:
        pass
    return await fallback(query, home)


async def fallback(query,home):
    # BrowserOS and the Hermes extraction tools can initialize independently.
    search=asyncio.create_task(asyncio.to_thread(google,query,home))
    await asyncio.sleep(0)
    from tools.web_tools import web_search_tool
    try:
        hits = await search
        if hits:
            result = await documents(hits, "Google")
            if result:
                return result
    except Exception:
        pass
    response = json.loads(await asyncio.to_thread(web_search_tool, query, limit=5))
    return await documents(response.get("data", {}).get("web", []), "Hermes")


async def documents(hits, engine):
    from tools.web_tools import web_extract_tool
    selected={}
    def rank(x):
        host=urlsplit(x['url']).hostname or ''
        return 0 if re.search(r'\.(gov|gov\.\w+|gob\.\w+|nic\.in|int)$',host) else 1
    candidates = [
        x for x in hits
        if isinstance(x, dict) and isinstance(x.get("url"), str) and safe(x["url"])
    ]
    for item in sorted(candidates, key=lambda x: (not compact(x.get("description"), 460), rank(x))):
        url=item['url']
        host=urlsplit(url).hostname.removeprefix('www.')
        if host in selected:continue
        selected[host]=dict(url=url,title=compact(item.get('title'),135),snippet=compact(item.get('description'),460))
        if len(selected)>=3:break
    docs=list(selected.values())
    if not docs:return {}
    if engine == "Alibaba" and any(d["snippet"] for d in docs):
        return dict(engine=engine,docs=[d for d in docs if d["snippet"]])
    try:
        pages=json.loads(await asyncio.wait_for(web_extract_tool([d['url'] for d in docs[:2]],char_limit=3700),timeout=10))
        for page in pages.get('results',[]):
            content=compact(page.get('content'),1550)
            if page.get('error') or len(content)<65 or content.lower().startswith(('error','blocked','access denied','just a moment')):continue
            for d in docs:
                if d['url']==page.get('url'):d['excerpt']=content
    except Exception:pass
    docs = [d for d in docs if d.get('snippet') or d.get('excerpt')]
    return {'engine':engine,'docs':docs} if docs else {}

if __name__=='__main__':
    from hermes_constants import get_hermes_home
    home=get_hermes_home()
    assert home==Path.home()/'.hermes/profiles/daily'
    try:result=asyncio.run(fetch(json.loads(sys.stdin.readline()),home))
    except Exception:result={}
    print(json.dumps(result,ensure_ascii=False))
