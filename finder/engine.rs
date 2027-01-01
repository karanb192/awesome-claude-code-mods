use std::cell::RefCell;
use std::collections::HashMap;

#[derive(Clone, Copy)]
struct Posting {
    doc: usize,
    field: usize,
    weight: f64,
}

#[derive(Default)]
struct Index {
    postings: HashMap<String, Vec<Posting>>,
    count: usize,
}

struct Hit {
    term: usize,
    candidate: usize,
    field: usize,
    score: f64,
}

impl Index {
    // Fields arrive in descending weight order, one document at a time.
    // The first occurrence is the winner, including ties. Count each doc once.
    fn add(&mut self, posting: Posting, words: &str) {
        self.count = posting.doc + 1;
        for word in words.split_ascii_whitespace() {
            let list = match self.postings.get_mut(word) {
                Some(list) => list,
                None => self.postings.entry(word.to_owned()).or_default(),
            };
            if list.last().map(|p| p.doc) != Some(posting.doc) {
                list.push(posting);
            }
        }
    }

    fn search(
        &self,
        query: &str,
        log: impl Fn(f64) -> f64,
        mut emit: impl FnMut(usize, f64, &[Hit]),
    ) {
        let mut matches: Vec<Vec<Hit>> = (0..self.count).map(|_| Vec::new()).collect();
        let terms = query.lines().count() as f64;
        for (term, line) in query.lines().enumerate() {
            for (candidate, word) in line.split_ascii_whitespace().enumerate() {
                let Some(list) = self.postings.get(word) else {
                    continue;
                };
                let idf = log(1.0 + self.count as f64 / list.len() as f64);
                let weight = if candidate == 0 { 1.0 } else { 0.5 };
                for p in list {
                    let hits = &mut matches[p.doc];
                    let hit = Hit {
                        term,
                        candidate,
                        field: p.field,
                        score: weight * p.weight * idf,
                    };
                    match hits.last_mut() {
                        Some(best) if best.term == term => {
                            if hit.score > best.score {
                                *best = hit;
                            }
                        }
                        _ => hits.push(hit),
                    }
                }
            }
        }
        for (doc, hits) in matches.iter().enumerate() {
            if hits.is_empty() {
                continue;
            }
            let mut total = 0.0;
            let mut coverage = 0.0;
            for hit in hits {
                total += hit.score;
                coverage += if hit.candidate == 0 { 1.0 } else { 0.5 };
            }
            if coverage >= terms / 2.0 {
                let ratio = coverage / terms;
                emit(doc, total * (ratio * ratio), hits);
            }
        }
    }
}

// Each snapshot owns a Wasm instance. The host fills the scratch buffer
// between calls, so Rust never has to take ownership of a host pointer.
thread_local! {
    static INDEX: RefCell<Index> = RefCell::new(Index::default());
    static BUFFER: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub extern "C" fn input(len: usize) -> *mut u8 {
    BUFFER.with_borrow_mut(|buf| {
        buf.resize(len, 0);
        buf.as_mut_ptr()
    })
}

#[no_mangle]
pub extern "C" fn add_field(doc: usize, field: usize, weight: f64) {
    BUFFER.with_borrow(|buf| {
        let words = std::str::from_utf8(buf).unwrap();
        INDEX.with_borrow_mut(|index| index.add(Posting { doc, field, weight }, words));
    });
}

#[link(wasm_import_module = "finder")]
extern "C" {
    fn host_log(value: f64) -> f64;
    fn result(doc: usize, score: f64);
    fn explain(term: usize, candidate: usize, field: usize);
}

#[no_mangle]
pub extern "C" fn search_v1() {
    BUFFER.with_borrow(|buf| {
        let query = std::str::from_utf8(buf).unwrap();
        INDEX.with_borrow(|index| {
            // The only imports take numbers. Use the host's Math.log so near
            // ties round exactly like the JavaScript scorer.
            index.search(
                query,
                |value| unsafe { host_log(value) },
                |doc, score, hits| unsafe {
                    result(doc, score);
                    for h in hits {
                        explain(h.term, h.candidate, h.field);
                    }
                },
            );
        });
    });
}
