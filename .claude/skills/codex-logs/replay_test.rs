    // Paste inside `mod tests` in src-tauri/src/codex.rs (temporarily; don't commit), then run:
    //   cd src-tauri && REPLAY=$HOME/.codex/sessions OUT=/tmp/commands.txt \
    //     cargo test replay_real_logs -- --ignored --nocapture
    // Prints tokens / tool count / subagent per file, the tool-name tally, and writes every shell
    // command's first line to $OUT (one per line) for ingredients.ts.
    #[test]
    #[ignore]
    fn replay_real_logs() {
        use std::collections::BTreeMap;
        let root = std::path::PathBuf::from(std::env::var("REPLAY").unwrap());
        let mut files = Vec::new();
        let mut stack = vec![root];
        while let Some(d) = stack.pop() {
            for e in std::fs::read_dir(d).unwrap().flatten() {
                let p = e.path();
                if p.is_dir() { stack.push(p) } else if Codex::is_log(&p) { files.push(p) }
            }
        }
        files.sort();
        let mut names: BTreeMap<String, usize> = BTreeMap::new();
        let mut commands = Vec::new();
        for f in &files {
            let mut thread = Thread::default();
            let mut events = Vec::new();
            for l in std::fs::read_to_string(f).unwrap().lines() {
                read(&serde_json::from_str(l).unwrap(), &mut thread, None, &mut events);
            }
            let toks: u64 = events.iter().map(|e| match e { SlopEvent::Tokens { tokens, .. } => *tokens, _ => 0 }).sum();
            let n = events.iter().filter(|e| matches!(e, SlopEvent::Tool { .. })).count();
            let agent = events.iter().find_map(|e| match e { SlopEvent::Tokens { agent, .. } => agent.clone(), _ => None });
            println!("{} tokens={toks} tools={n} agent={agent:?}", f.file_name().unwrap().to_string_lossy());
            for e in &events {
                if let SlopEvent::Tool { name, command, .. } = e {
                    *names.entry(name.clone()).or_default() += 1;
                    if let Some(c) = command { commands.push(c.clone()) }
                }
            }
        }
        println!("{names:#?}");
        std::fs::write(std::env::var("OUT").unwrap(), commands.join("\n")).unwrap();
    }
