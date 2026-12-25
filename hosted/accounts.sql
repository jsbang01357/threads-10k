-- 계정과 공용 자료. D1에만 있다. 화면으로 내보내거나 백업에 넣지 않는다.
CREATE TABLE IF NOT EXISTS people(
  id INTEGER PRIMARY KEY,          -- 1번은 이 앱을 설치한 사람
  name TEXT NOT NULL, login TEXT NOT NULL UNIQUE,  -- login은 소문자로 바꾼 아이디
  salt TEXT NOT NULL, hash TEXT NOT NULL, changed INTEGER NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(
  id TEXT PRIMARY KEY, created INTEGER NOT NULL, seen INTEGER NOT NULL, device TEXT, person INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS invites(  -- 한 번만 쓰는 주소. person이 있으면 그 사람의 비밀번호를 새로 정한다
  hash TEXT PRIMARY KEY, person INTEGER, until INTEGER NOT NULL, note TEXT);
CREATE TABLE IF NOT EXISTS keys(  -- AI가 쓰는 접속 키. 원래 값은 만들 때 한 번만 보여 준다. 로그인으로 연결한 것은 tail에 지금 갱신표의 표시를 둔다
  hash TEXT PRIMARY KEY, person INTEGER NOT NULL, name TEXT NOT NULL, tail TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER);
CREATE TABLE IF NOT EXISTS pushes(  -- 알림을 켠 기기. 로그아웃하면 보내지 않는다
  endpoint TEXT PRIMARY KEY, session TEXT NOT NULL, person INTEGER NOT NULL, site TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS trends(
  q TEXT PRIMARY KEY, first INTEGER NOT NULL, last INTEGER NOT NULL, size INTEGER NOT NULL, news TEXT NOT NULL DEFAULT '[]');
