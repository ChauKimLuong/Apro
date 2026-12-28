import subprocess as sp, pathlib, time, datetime as dt, json, re, hashlib, secrets, sys, os
from pathlib import Path

now=lambda:dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).isoformat(timespec='milliseconds')
class RestoreError(RuntimeError):
    """Only constant operation codes are safe to persist."""


def wait_engine(attempts=12):
    for attempt in range(1, attempts+1):
        try:
            probe = sp.run(['docker','info','--format','{{.OSType}}'],
                           capture_output=True, timeout=5)
            if probe.returncode == 0 and probe.stdout.strip() == b'linux':
                return attempt
        except sp.TimeoutExpired:
            pass
        if attempt < attempts:
            time.sleep(5)
    raise RestoreError('engine_unavailable')


def need(v,msg):
    if not v: raise RestoreError(msg)


def call(args,inp=None):
    op = 'docker' if args[0] == 'docker' else 'decrypt'
    try:
        p=sp.run(args,input=inp,stdout=sp.PIPE,stderr=sp.PIPE,timeout=120)
    except sp.TimeoutExpired:
        raise RestoreError(op + '_timeout') from None
    if p.returncode:
        raise RestoreError(f'{op}_exit_{p.returncode}')
    return p.stdout
def tick():return time.perf_counter()
def duration(start):return round((tick()-start)*1000,2)
image='postgres@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325'
container_id=None
def docker(*a,inp=None):
    return call(['docker','exec','-i','--user','postgres',container_id,*a],inp)
def sql(q):
    return docker('psql','-X','-v','ON_ERROR_STOP=1','-Aqt','-U','postgres','-d','apro_restore',inp=q.encode()).decode().strip()
def run(raw):
    global container_id
    keydir=Path(os.environ['APRO_KEY_DIR'])
    digest=hashlib.sha256(raw).hexdigest()
    result={'start':now(),'bytes':len(raw),'sha256':digest}
    start=tick()
    stage='docker_ready'
    try:
        result['engine_attempts']=wait_engine()
        stage='start'
        container_id=call(['docker','run','--rm','-d','--network','none','--log-driver','none','--memory','768m','--cpus','2','--tmpfs','/var/lib/postgresql/data:rw,size=384m','--tmpfs','/tmp:rw,size=64m,mode=1777','-e','POSTGRES_DB=apro_restore','-e','POSTGRES_PASSWORD='+secrets.token_hex(24),image,'-c','listen_addresses=','-c','log_statement=none']).decode().strip()
        need(re.fullmatch('[0-9a-f]{64}',container_id),'id')
        inspect=json.loads(call(['docker','inspect',container_id]))[0]
        need(inspect['HostConfig']['NetworkMode']=='none' and not inspect['HostConfig']['PortBindings'] and not any(m['Type']!='tmpfs' for m in inspect['Mounts']),'isolation')
        result.update(image_id=inspect['Image'],network='none',ports=0,storage='tmpfs')
        for _ in range(150):
            if docker('sh','-c','if [ "$(cat /proc/1/comm)" = postgres ] && pg_isready -q -d apro_restore -U postgres; then echo ready; fi').strip()==b'ready':break
            time.sleep(.15)
        else: raise RestoreError('postgres_timeout')
        need(sql("SELECT current_database(), (SELECT count(*) FROM pg_tables WHERE schemaname='public');")=='apro_restore|0','not empty')
        result['server']=sql('SHOW server_version;')
        result['prepare_ms']=duration(start)
        stage='decrypt'
        t=tick()
        data=call([str(keydir/'age'/'age.exe'),'-d','-i',str(keydir/os.environ['APRO_KEY_NAME'])],raw)
        need(data[:5]==b'PGDMP','bad archive')
        result['decrypt_ms']=duration(t)
        stage='restore'
        t=tick()
        docker('pg_restore','--exit-on-error','--single-transaction','--no-owner','--no-privileges','-U','postgres','-d','apro_restore',inp=data)
        result['restore_ms']=duration(t)
        result['ready_ms']=duration(start)
        stage='archive'
        t=tick()
        listing=docker('pg_restore','--list',inp=data).decode()
        need('dbname: apro_staging' in listing,'unexpected database')
        result['source_version']=re.search(r'Dumped from database version: ([^\n]+)',listing).group(1)
        counts={}
        current=None
        archive=docker('pg_restore','--data-only','-f','-',inp=data)
        redump=docker('pg_dump','-U','postgres','-d','apro_restore','--data-only','--no-privileges','--no-owner')
        def contents(buf):
            from collections import Counter
            parts={}
            head=None
            for line in buf.split(b'\n'):
                if head is not None:
                    if line==b'\\.':head=None
                    else:parts[head][line]+=1
                elif line.startswith(b'COPY '):
                    need(line not in parts,'repeated table')
                    head=line
                    parts[head]=Counter()
            need(head is None and parts,'COPY section invalid')
            return parts
        need(contents(archive)==contents(redump),'row mismatch')
        result['copy_contents']='PASS'
        def seq(buf):return sorted(line for line in buf.split(b'\n') if line.startswith(b'SELECT pg_catalog.setval('))
        need(seq(archive)==seq(redump),'sequence mismatch')
        result['sequence_values']=len(seq(archive))
        for line in archive.split(b'\n'):
            if current is not None:
                if line==b'\\.':current=None
                else:counts[current]+=1
            elif line.startswith(b'COPY '):
                match=re.match(rb'COPY public\."?([a-zA-Z0-9_]+)"? \(',line)
                need(match,'unknown copy')
                current=match.group(1).decode()
                need(current not in counts,'duplicate copy')
                counts[current]=0
        need(current is None and len(counts)>0 and len(counts)==listing.count(' TABLE DATA '),'table count')
        stage='compare'
        rows=sql("SELECT format('SELECT %L, count(*) FROM %I.%I',tablename,schemaname,tablename) FROM pg_tables WHERE schemaname='public' ORDER BY tablename\n\\gexec\n")
        actual={r.split('|')[0]:int(r.split('|')[1]) for r in rows.splitlines()}
        need(counts==actual,'per-table mismatch')
        result.update(tables=len(counts),rows=sum(counts.values()),nonempty=sum(v>0 for v in counts.values()),different_tables=0)
        stage='constraints'
        status=sql("""SELECT count(*) FILTER(WHERE contype='f'),count(*) FILTER(WHERE contype='p'),count(*) FILTER(WHERE NOT convalidated) FROM pg_constraint WHERE connamespace='public'::regnamespace;
SELECT count(*),count(*) FILTER(WHERE NOT indisvalid OR NOT indisready) FROM pg_index JOIN pg_class ON indexrelid=oid WHERE relnamespace='public'::regnamespace;
SELECT count(*) FILTER(WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL),count(*) FILTER(WHERE finished_at IS NULL AND rolled_back_at IS NULL) FROM public._prisma_migrations;""")
        fk,pk,invalid,idx,bad,applied,unfinished=map(int,status.replace('\n','|').split('|'))
        need(fk and pk and idx and not (invalid or bad or unfinished),'invalid objects')
        result.update(foreign_keys=fk,primary_keys=pk,unvalidated_constraints=invalid,indexes=idx,invalid_indexes=bad,completed_migrations=applied,unfinished_migrations=unfinished)
        stage='amcheck'
        docker('pg_amcheck','--install-missing','-U','postgres','--schema=public','--heapallindexed','--parent-check','apro_restore')
        result['amcheck']='PASS'
        result['verify_ms']=duration(t)
        result['total_ms']=duration(start)
        result['end']=now()
    except Exception as exc:
        reason = str(exc) if isinstance(exc, RestoreError) else type(exc).__name__
        raise RestoreError(stage + ':' + reason) from None
    finally:
        if container_id and re.fullmatch('[0-9a-f]{64}',container_id):
            call(['docker','rm','-f',container_id])
            need(not call(['docker','ps','-aq','--filter','id='+container_id]).strip(),'cleanup')
            result['removed']=True
            container_id=None
    return result
