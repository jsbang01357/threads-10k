-- 한 사람의 기록. 시각은 UTC epoch 초, 날짜는 한국 시간 기준이다. 웹과 맥이 함께 쓴다.
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS posts(
  id TEXT PRIMARY KEY, text TEXT NOT NULL DEFAULT '', media_type TEXT, permalink TEXT,
  ts INTEGER NOT NULL, topic_tag TEXT, is_quote INTEGER NOT NULL DEFAULT 0,
  topic TEXT, brand_fit INTEGER, replies_synced INTEGER NOT NULL DEFAULT -1,
  kind TEXT, follows INTEGER, home_pct INTEGER, visits INTEGER,
  gone INTEGER);  -- 쓰레드에서 지운 것을 알게 된 시각
CREATE TABLE IF NOT EXISTS snapshots(
  post_id TEXT NOT NULL REFERENCES posts(id), at INTEGER NOT NULL,
  views INTEGER, likes INTEGER, replies INTEGER, reposts INTEGER, quotes INTEGER, shares INTEGER,
  PRIMARY KEY(post_id, at));
CREATE TABLE IF NOT EXISTS daily(
  date TEXT PRIMARY KEY, followers INTEGER, views_30d INTEGER, note TEXT, views INTEGER);
CREATE TABLE IF NOT EXISTS replies(
  id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES posts(id), parent_id TEXT,
  username TEXT, text TEXT NOT NULL DEFAULT '', ts INTEGER NOT NULL, permalink TEXT,
  mine INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0,
  skip INTEGER NOT NULL DEFAULT 0);  -- 답하지 않고 넘긴 댓글
CREATE INDEX IF NOT EXISTS replies_post ON replies(post_id);
CREATE INDEX IF NOT EXISTS replies_ts ON replies(ts);  -- 화면을 열 때 최근 두 주만 읽는다
CREATE INDEX IF NOT EXISTS replies_parent ON replies(parent_id);  -- 댓글에 이어진 답글을 찾는다
CREATE TABLE IF NOT EXISTS contacts(username TEXT PRIMARY KEY, category TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS contact_totals(
  username TEXT PRIMARY KEY, incoming INTEGER, outgoing INTEGER, first_ts INTEGER, last_ts INTEGER);
CREATE TABLE IF NOT EXISTS scraps(
  id INTEGER PRIMARY KEY, url TEXT UNIQUE NOT NULL, author TEXT, text TEXT,
  lang TEXT, why TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ideas(
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', topic TEXT,
  reason TEXT, source TEXT NOT NULL DEFAULT '직접', status TEXT NOT NULL DEFAULT '대기',
  created INTEGER NOT NULL, due TEXT, views INTEGER, visits INTEGER, follows INTEGER,
  post_id TEXT);  -- 이 글감으로 올린 글
CREATE TABLE IF NOT EXISTS experiments(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, hypothesis TEXT, arm_a TEXT NOT NULL,
  arm_b TEXT NOT NULL, metric TEXT NOT NULL DEFAULT '조회수', status TEXT NOT NULL DEFAULT '진행',
  conclusion TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS experiment_posts(
  experiment_id INTEGER NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  post_id TEXT NOT NULL REFERENCES posts(id), arm TEXT NOT NULL CHECK(arm IN ('A','B')),
  PRIMARY KEY(experiment_id, post_id));
CREATE TABLE IF NOT EXISTS watch(
  username TEXT PRIMARY KEY, note TEXT, created INTEGER NOT NULL, median_likes REAL, median_replies REAL);
CREATE TABLE IF NOT EXISTS watch_stats(
  username TEXT NOT NULL REFERENCES watch(username) ON DELETE CASCADE, date TEXT NOT NULL,
  followers INTEGER, views_7d INTEGER, likes_7d INTEGER, reposts_7d INTEGER, quotes_7d INTEGER,
  PRIMARY KEY(username, date));
CREATE TABLE IF NOT EXISTS keywords(q TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS found(
  id TEXT PRIMARY KEY, q TEXT, username TEXT, text TEXT, permalink TEXT, ts INTEGER, seen INTEGER,
  likes INTEGER, replies INTEGER, reposts INTEGER);

-- 웹에서 새로 모으는 기록
CREATE TABLE IF NOT EXISTS followers(at INTEGER PRIMARY KEY, n INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS outgoing(
  id TEXT PRIMARY KEY, ts INTEGER NOT NULL, text TEXT NOT NULL DEFAULT '', permalink TEXT,
  post_id TEXT,         -- 내 글에 단 답글이면 그 글. 남의 글이면 비어 있다(API가 알려 주지 않는다)
  len INTEGER NOT NULL DEFAULT 0, who INTEGER NOT NULL DEFAULT 0,  -- 글자 수, 신분이 드러나는 말이 있는지
  views INTEGER, likes INTEGER, at INTEGER,
  next INTEGER);        -- 다음에 잴 시각. 다 쟀으면 비운다
CREATE INDEX IF NOT EXISTS outgoing_next ON outgoing(next) WHERE next IS NOT NULL;
CREATE INDEX IF NOT EXISTS outgoing_ts ON outgoing(ts, id);  -- 전부 읽을 때 이어 읽는 차례
CREATE INDEX IF NOT EXISTS outgoing_best ON outgoing(views) WHERE post_id IS NULL;  -- 잘 퍼진 내 댓글
CREATE INDEX IF NOT EXISTS outgoing_views ON outgoing(IFNULL(views,-1), id);  -- 조회수 차례로 읽을 때
CREATE TABLE IF NOT EXISTS lost(id TEXT PRIMARY KEY, at INTEGER NOT NULL);  -- 쓰레드에서 더는 보이지 않는 내 댓글과 알게 된 시각
CREATE TABLE IF NOT EXISTS mined(  -- 내 댓글에서 찾은 글감의 근거
  idea_id INTEGER PRIMARY KEY, reply_ids TEXT NOT NULL DEFAULT '[]', format TEXT);

-- 잠가 둔 토큰. 화면으로 내보내거나 백업에 넣지 않는다.
CREATE TABLE IF NOT EXISTS vault(key TEXT PRIMARY KEY, value TEXT NOT NULL);
