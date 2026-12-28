#!/usr/bin/env python3
"""Convert a *private* .bookmory ZIP backup into a locally stored diary import JSON.
Usage: python3 scripts/convert_bookmory_backup.py Database.bookmory private-import.json
No network, npm module, app upload or server access required. Do not commit output.
This supports new_bookmory.db entry-store exports. Fails closed for unknown formats.
"""
import json, sys, tempfile, zipfile, sqlite3, hashlib, re
from datetime import datetime, timezone, timedelta
from pathlib import Path

MANILA_TZ = timezone(timedelta(hours=8))
INVISIBLE_CHARS_RE = re.compile(r'[\u200e\u200f\u202a-\u202e\ufeff]')


def clean_title(value):
    return INVISIBLE_CHARS_RE.sub('', str(value or '')).strip()


def iso_ms(v):
    try:
        v = float(v)
        if not v: return None
        return datetime.fromtimestamp(v / 1000, tz=timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
    except (ValueError,TypeError,OverflowError,OSError): return None


def local_date_ms(v, tz_offset_sec=28800):
    try:
        v = float(v)
        if not v: return None
        offset = 28800 if tz_offset_sec is None else int(tz_offset_sec)
        tz = MANILA_TZ if offset == 28800 else timezone(timedelta(seconds=offset))
        return datetime.fromtimestamp(v / 1000, tz=tz).strftime('%Y-%m-%d')
    except (ValueError,TypeError,OverflowError,OSError): return None


def date_ms(v):
    return local_date_ms(v)


def identifier(value):
    return hashlib.sha256(str(value).encode('utf-8')).hexdigest()[:20]


def norm_status(source):
    return {'DONE':'completed','NOT_STARTED':'want-to-read','GIVE_UP':'dropped','READING':'reading','PAUSED':'paused'}.get(source,'want-to-read')


def count(v):
    try:
        n = int(float(v))
        return max(0, n)
    except (ValueError,TypeError): return 0


def build_page_checkpoints(page_log_list):
    logs = sorted(
        [pl for pl in (page_log_list or []) if pl.get('created_at') is not None],
        key=lambda pl: pl.get('created_at')
    )
    checkpoints = {}
    prev_page = 0.0
    for pl in logs:
        cur_page = float(pl.get('page') or 0)
        checkpoints[pl['created_at']] = (prev_page, cur_page)
        prev_page = cur_page
    return checkpoints


def match_timer_pages(timer, checkpoints):
    timer_ts = timer.get('created_at')
    if timer_ts is None or not checkpoints:
        return None, None, 0
    matched = checkpoints.get(timer_ts)
    if matched is None:
        near = [
            (abs(ts - timer_ts), pair)
            for ts, pair in checkpoints.items()
            if abs(ts - timer_ts) <= 2000
        ]
        if near:
            near.sort(key=lambda item: item[0])
            matched = near[0][1]
    if matched is None:
        return None, None, 0
    start_page = int(round(matched[0]))
    end_page = int(round(matched[1]))
    return start_page, end_page, max(0, end_page - start_page)


def convert(source):
    with zipfile.ZipFile(source) as archive:
        if 'new_bookmory.db' not in archive.namelist():
            raise ValueError('Unsupported Bookmory backup: missing new_bookmory.db')
        raw = archive.read('new_bookmory.db')
        if not raw.startswith(b'SQLite format 3\x00'):
            raise ValueError('Bookmory internal database is not SQLite')
    with tempfile.TemporaryDirectory() as td:
        dbfile = Path(td)/'bookmory.db'
        dbfile.write_bytes(raw)
        c = sqlite3.connect(f'file:{dbfile}?mode=ro', uri=True)
        try:
            rows = c.execute("SELECT key,value FROM entry WHERE store='books' AND COALESCE(deleted,0)=0").fetchall()
            tags = c.execute("SELECT value FROM entry WHERE store='tags' AND COALESCE(deleted,0)=0").fetchall()
            collections = c.execute("SELECT key,value FROM entry WHERE store='collections' AND COALESCE(deleted,0)=0").fetchall()
        finally: c.close()
    tag_map={}
    for (raw_tag,) in tags:
        value=json.loads(raw_tag)
        tag_name=clean_title(str(value.get('name','')).lstrip('#'))
        if not tag_name: continue
        for bid in value.get('bids',[]): tag_map.setdefault(str(bid),[]).append(tag_name)
    collection_map={}
    for col_key, raw_col in collections:
        value=json.loads(raw_col)
        col_name=clean_title(value.get('name'))
        if col_name:
            collection_map[str(col_key)]=col_name
    results=[]
    for book_id, raw_value in rows:
        book=json.loads(raw_value)
        title=clean_title(book.get('title'))
        if not title: continue
        sid='native_'+identifier(book_id)
        reads=book.get('reads') or []
        statuses=book.get('status_list') or []
        status=norm_status(str(statuses[0]) if statuses else (reads[-1].get('status') if reads else 'NOT_STARTED'))
        total=count(book.get('total_page')) or None
        current=count(book.get('cur_page'))
        if total is not None: current=min(current,total)
        authors=book.get('authors') or ([book.get('author')] if book.get('author') else [])
        creators=[clean_title(x) for x in authors if isinstance(x,str) and clean_title(x)]
        rating=next((float(r['star']) for r in reversed(reads) if r.get('star') is not None and float(r['star'])>0),None)
        custom_shelves=list(dict.fromkeys(
            collection_map[str(k)] for k in (book.get('collection_keys') or []) if str(k) in collection_map
        ))
        favorite=any(name.lower() in ('favorite','favorites') for name in custom_shelves)
        cover_url=book.get('image') or ''
        purchases=[]
        for i,p in enumerate(book.get('purchases') or []):
            purchases.append({'id':f'{sid}_purchase_{i+1}','date':local_date_ms(p.get('purchased_at')),
                              'amount':p.get('price'),'currency':p.get('currency_code') or None,'memo':p.get('memo') or None,'store':p.get('from') or None})
        item={'schemaVersion':2,'id':sid,'mediaType':'book','title':title,'creators':creators or ['Unknown Author'],
              'status':status,'rating':rating,'ratingScale':5,'isbn':book.get('isbn') or None,
              'publisher':book.get('publisher') or None,'publicationDate':book.get('publication_date') or None,
              'language':book.get('language') or None,'bookFormat':book.get('book_type') or None,
              'tags':sorted(set(tag_map.get(str(book_id),[]))), 'genres':sorted(set(tag_map.get(str(book_id),[]))),
              'customShelves':custom_shelves,'wishlist':bool(book.get('wishlist')),'favorite':favorite,'visibility':'private',
              'cover':cover_url, 'purchases':purchases,'bookmoryLogCount':len(reads),
              'progress':{'unit':'page','current':current,'total':total},
              'startedOn':local_date_ms(book.get('first_read_start_date')),
              'finishedOn':local_date_ms(book.get('last_read_done_date')) if status=='completed' else None,
              'provenance':{'source':'bookmory_native','sourceKey':f'bookmory_native:{book_id}'}}
        attempts=[]; sessions=[]; journals=[]
        for i,r in enumerate(reads):
            attempt_id=f'{sid}_attempt_{i+1}'
            astatus={'DONE':'completed','GIVE_UP':'abandoned'}.get(r.get('status'),'in_progress')
            attempt_page=count(r.get('page'))
            if total is not None: attempt_page=min(attempt_page,total)
            attempt_rating=float(r['star']) if r.get('star') is not None and float(r['star'])>0 else None
            attempts.append({'schemaVersion':2,'id':attempt_id,'libraryItemId':sid,'ordinal':i+1,
                             'status':astatus,'startedOn':local_date_ms(r.get('start')),
                             'completedOn':local_date_ms(r.get('end')) if astatus=='completed' else None,
                             'rating':attempt_rating,'progress':{'unit':'page','current':attempt_page,'total':total},
                             'provenance':{'source':'bookmory_native','sourceKey':f'{book_id}:read:{i+1}'}})
            comment_body=str(r.get('comment') or '').strip()
            if comment_body:
                journal_ts=iso_ms(r.get('end') or r.get('start') or r.get('updated_at') or r.get('created_at'))
                journals.append({'schemaVersion':2,'id':f'{sid}_review_{i+1}','linkedMediaId':sid,
                                 'linkedMediaType':'book','mediaType':'book','type':'review',
                                 'title':f'{title}: Reading note','body':comment_body,'tags':[],
                                 'visibility':'private','date':local_date_ms(r.get('end') or r.get('start')),
                                 'createdAt':journal_ts,'updatedAt':journal_ts,
                                 'provenance':{'source':'bookmory_native','sourceKey':f'{book_id}:read:{i+1}'}})
            checkpoints=build_page_checkpoints(r.get('page_log_list'))
            for j,timer in enumerate(r.get('read_timer_list') or []):
                started=iso_ms(timer.get('read_started_at'))
                duration=count(timer.get('elapsed_sec'))
                if not started or not duration: continue
                start_page, end_page, pages_read = match_timer_pages(timer, checkpoints)
                session_date=local_date_ms(timer.get('read_started_at'), timer.get('recorded_tz_offset'))
                session_tz=timer.get('recorded_tz_name') or 'Asia/Manila'
                sessions.append({'schemaVersion':2,'id':f'{sid}_timer_{i+1}_{j+1}_{identifier(timer.get("read_started_at"))}',
                                 'libraryItemId':sid,'attemptId':attempt_id,'mediaType':'book','source':'timer',
                                 'startedAt':started,'date':session_date,'activeSeconds':duration,
                                 'startPage':start_page,'endPage':end_page,'pagesRead':pages_read,
                                 'itemTitle':title,'itemCover':cover_url,'timezone':session_tz,
                                 'isDailySession':True,
                                 'provenance':{'source':'bookmory_native_timer','sourceKey':f'{book_id}:read:{i+1}:timer:{j+1}'}})
        results.append({'item':item,'attempts':attempts,'sessions':sessions,'historicalAggregates':[],'journalEntries':journals})
    all_sessions=[s for r in results for s in r['sessions']]
    total_active_minutes=round(sum(s['activeSeconds'] for s in all_sessions)/60)
    summary={
        'books':len(results),
        'attempts':sum(len(r['attempts']) for r in results),
        'timedSessions':len(all_sessions),
        'timedSessionsWithPages':sum(1 for s in all_sessions if (s.get('pagesRead') or 0)>0),
        'totalActiveMinutes':total_active_minutes,
        'totalPagesFromSessions':sum(s.get('pagesRead') or 0 for s in all_sessions),
        'favorites':sum(1 for r in results if r['item'].get('favorite')),
        'wishlist':sum(1 for r in results if r['item'].get('wishlist')),
        'purchases':sum(len(r['item'].get('purchases') or []) for r in results),
        'journals':sum(len(r['journalEntries']) for r in results),
    }
    return {'format':'bookmory-native-candidates-v1','source':'Bookmory native SQLite entry store',
            'entries':results,'summary':summary}


def main():
    if len(sys.argv)!=3: raise SystemExit('Usage: python3 scripts/convert_bookmory_backup.py Database.bookmory private-import.json')
    inp,out=map(Path,sys.argv[1:])
    if inp.resolve()==out.resolve(): raise SystemExit('Source and destination must differ')
    result=convert(inp)
    out.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    s=result['summary']
    print(f"Converted {s['books']} books, {s['attempts']} attempts, {s['timedSessions']} timed sessions ({s['timedSessionsWithPages']} with pages, {s['totalPagesFromSessions']} pages, {s['totalActiveMinutes']} min), {s['favorites']} favorites, {s['wishlist']} wishlist, {s['purchases']} purchases, {s['journals']} journals.")
    print('This file contains private diary data. Do not commit, serve or publish it.')

if __name__=='__main__':main()
