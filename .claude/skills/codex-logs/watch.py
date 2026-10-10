import glob, json, os, sys, time
root = os.path.expanduser("~/.codex/sessions")
pos = {f: os.path.getsize(f) for f in glob.glob(root + "/**/rollout-*.jsonl", recursive=True)}
while True:
    for f in glob.glob(root + "/**/rollout-*.jsonl", recursive=True):
        size = os.path.getsize(f)
        p = pos.get(f, 0)
        if size <= p: continue
        with open(f) as fh:
            fh.seek(p); data = fh.read(size - p)
        last = data.rfind("\n") + 1
        pos[f] = p + len(data[:last].encode())
        for l in data[:last].splitlines():
            try: o = json.loads(l)
            except Exception: continue
            pl = o.get("payload") or {}
            sub = pl.get("type") if isinstance(pl, dict) else None
            if o["type"] == "event_msg" and sub == "item_completed": sub += ":" + pl["item"].get("type", "")
            if o["type"] == "response_item": sub = f"{sub}:{pl.get('name','')}"
            print(f"{time.time():.3f} {os.path.basename(f)[-41:-6]} {o.get('timestamp')} {o['type']} {sub}", flush=True)
    time.sleep(0.2)
