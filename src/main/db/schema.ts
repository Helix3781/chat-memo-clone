/**
 * SQLite 表结构定义（对应《01-功能清单》M3）。
 *
 * 8 张表：conversations / turns / conversation_list_events / ingestion_events /
 *        recall_callers / recall_contexts / recall_deliveries / conversation_search(FTS5)
 * 外加 3 个同步触发器与 `recall_deliveries_committed` 部分索引。
 */

/** 会话主表。 */
export const CREATE_CONVERSATIONS_TABLE = `
CREATE TABLE IF NOT EXISTS conversations (
  channel_id TEXT NOT NULL CHECK(length(channel_id) > 0),
  thread_id TEXT NOT NULL CHECK(length(thread_id) > 0),
  title TEXT NOT NULL,
  last_active_at TEXT NOT NULL,
  message_count INTEGER NOT NULL CHECK(message_count >= 0 AND typeof(message_count) = 'integer'),
  byte_size INTEGER NOT NULL CHECK(byte_size >= 0 AND typeof(byte_size) = 'integer'),
  text TEXT NOT NULL,
  title_search TEXT NOT NULL,
  text_search TEXT NOT NULL,
  input_version TEXT,
  image_names TEXT,
  PRIMARY KEY (channel_id, thread_id)
)`;

/** 消息轮次表（spool 用，WITHOUT ROWID）。 */
export const CREATE_TURNS_TABLE = `
CREATE TABLE IF NOT EXISTS turns (
  chat TEXT,
  time INTEGER,
  seq INTEGER,
  activity TEXT NOT NULL,
  PRIMARY KEY (chat, time, seq)
) WITHOUT ROWID`;

/** 会话列表事件流表。 */
export const CREATE_CONVERSATION_LIST_EVENTS_TABLE = `
CREATE TABLE IF NOT EXISTS conversation_list_events (
  id TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL,
  caller_id TEXT NOT NULL,
  finalized_at TEXT NOT NULL,
  dates_json TEXT NOT NULL CHECK(json_valid(dates_json)),
  sources_json TEXT CHECK(sources_json IS NULL OR json_valid(sources_json)),
  time_zone TEXT NOT NULL,
  UNIQUE(caller_id, request_id)
) STRICT, WITHOUT ROWID`;

/** 采集事件表（STRICT + WITHOUT ROWID + 复合主键）。 */
export const CREATE_INGESTION_EVENTS_TABLE = `
CREATE TABLE IF NOT EXISTS ingestion_events (
  channel_id TEXT NOT NULL CHECK(channel_id <> ''),
  thread_id TEXT NOT NULL CHECK(thread_id <> ''),
  batch_id TEXT NOT NULL CHECK(batch_id <> ''),
  accepted_at TEXT NOT NULL,
  message_groups TEXT NOT NULL CHECK(
    json_valid(message_groups) AND json_type(message_groups) = 'array' AND json_array_length(message_groups) > 0),
  capture_device_id TEXT CHECK(capture_device_id IS NULL OR capture_device_id <> ''),
  capture_device_name TEXT CHECK(capture_device_name IS NULL OR capture_device_name <> ''),
  ingest_method TEXT CHECK(ingest_method IS NULL OR ingest_method IN ('local', 'browser-extension')),
  PRIMARY KEY (channel_id, thread_id, batch_id, accepted_at)
) STRICT, WITHOUT ROWID`;

/** Recall 调用方表。 */
export const CREATE_RECALL_CALLERS_TABLE = `
CREATE TABLE IF NOT EXISTS recall_callers (
  caller_id TEXT NOT NULL PRIMARY KEY CHECK(caller_id <> ''),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
  icon_url TEXT
) STRICT, WITHOUT ROWID`;

/** Recall 上下文表。 */
export const CREATE_RECALL_CONTEXTS_TABLE = `
CREATE TABLE IF NOT EXISTS recall_contexts (
  process_id TEXT NOT NULL PRIMARY KEY CHECK(process_id <> ''),
  caller_id TEXT NOT NULL CHECK(caller_id <> '')
) STRICT, WITHOUT ROWID`;

/** Recall 投递表（prepared → committed 两阶段）。 */
export const CREATE_RECALL_DELIVERIES_TABLE = `
CREATE TABLE IF NOT EXISTS recall_deliveries (
  prepared_id TEXT NOT NULL PRIMARY KEY CHECK(prepared_id <> ''),
  process_id TEXT NOT NULL REFERENCES recall_contexts(process_id),
  request_id TEXT NOT NULL CHECK(request_id <> ''),
  status TEXT NOT NULL CHECK(status IN ('prepared', 'committed', 'abandoned')),
  finalized_at TEXT,
  query TEXT NOT NULL,
  expanded_json TEXT NOT NULL CHECK(json_valid(expanded_json) AND json_type(expanded_json) = 'array'),
  evidence_json TEXT NOT NULL CHECK(
    json_valid(evidence_json) AND json_type(evidence_json) = 'array' AND json_array_length(evidence_json) > 0),
  payload_hash TEXT NOT NULL CHECK(payload_hash <> ''),
  CHECK(
    (status = 'prepared' AND finalized_at IS NULL) OR
    (status <> 'prepared' AND finalized_at IS NOT NULL)
  )
) STRICT, WITHOUT ROWID`;

/** FTS5 全文索引（trigram 分词，内容跟随 conversations）。 */
export const CREATE_CONVERSATION_SEARCH_TABLE = `
CREATE VIRTUAL TABLE IF NOT EXISTS conversation_search USING fts5(
  title_search, text_search, content = 'conversations', content_rowid = 'rowid', tokenize = 'trigram'
)`;

/** 插入同步触发器。 */
export const CREATE_CONVERSATIONS_SEARCH_INSERT_TRIGGER = `
CREATE TRIGGER IF NOT EXISTS conversations_search_insert AFTER INSERT ON conversations BEGIN
  INSERT INTO conversation_search(rowid, title_search, text_search)
  VALUES (new.rowid, new.title_search, new.text_search);
END`;

/** 删除同步触发器。 */
export const CREATE_CONVERSATIONS_SEARCH_DELETE_TRIGGER = `
CREATE TRIGGER IF NOT EXISTS conversations_search_delete AFTER DELETE ON conversations BEGIN
  INSERT INTO conversation_search(conversation_search, rowid, title_search, text_search)
  VALUES ('delete', old.rowid, old.title_search, old.text_search);
END`;

/** 更新同步触发器。 */
export const CREATE_CONVERSATIONS_SEARCH_UPDATE_TRIGGER = `
CREATE TRIGGER IF NOT EXISTS conversations_search_update AFTER UPDATE OF title_search, text_search ON conversations BEGIN
  INSERT INTO conversation_search(conversation_search, rowid, title_search, text_search)
  VALUES ('delete', old.rowid, old.title_search, old.text_search);
  INSERT INTO conversation_search(rowid, title_search, text_search)
  VALUES (new.rowid, new.title_search, new.text_search);
END`;

/** 投递请求唯一索引。 */
export const CREATE_RECALL_DELIVERIES_REQUEST_INDEX = `
CREATE UNIQUE INDEX IF NOT EXISTS recall_deliveries_request
ON recall_deliveries(process_id, request_id) WHERE status <> 'abandoned'`;

/** 已提交投递的部分索引。 */
export const CREATE_RECALL_DELIVERIES_COMMITTED_INDEX = `
CREATE INDEX IF NOT EXISTS recall_deliveries_committed
ON recall_deliveries(finalized_at DESC, prepared_id DESC) WHERE status = 'committed'`;

/** 全部建表语句（按依赖顺序）。 */
export const SCHEMA_STATEMENTS: readonly string[] = [
  CREATE_CONVERSATIONS_TABLE,
  CREATE_TURNS_TABLE,
  CREATE_CONVERSATION_LIST_EVENTS_TABLE,
  CREATE_INGESTION_EVENTS_TABLE,
  CREATE_RECALL_CALLERS_TABLE,
  CREATE_RECALL_CONTEXTS_TABLE,
  CREATE_RECALL_DELIVERIES_TABLE,
  CREATE_CONVERSATION_SEARCH_TABLE,
  CREATE_CONVERSATIONS_SEARCH_INSERT_TRIGGER,
  CREATE_CONVERSATIONS_SEARCH_DELETE_TRIGGER,
  CREATE_CONVERSATIONS_SEARCH_UPDATE_TRIGGER,
  CREATE_RECALL_DELIVERIES_REQUEST_INDEX,
  CREATE_RECALL_DELIVERIES_COMMITTED_INDEX
]

/** 期望存在的表名（校验脚本用）。 */
export const EXPECTED_TABLES: readonly string[] = [
  'conversations',
  'turns',
  'conversation_list_events',
  'ingestion_events',
  'recall_callers',
  'recall_contexts',
  'recall_deliveries',
  'conversation_search'
]

/** 期望存在的触发器名。 */
export const EXPECTED_TRIGGERS: readonly string[] = [
  'conversations_search_insert',
  'conversations_search_delete',
  'conversations_search_update'
]

/** 期望存在的索引名。 */
export const EXPECTED_INDEXES: readonly string[] = [
  'recall_deliveries_request',
  'recall_deliveries_committed'
]

/** 结构版本号，用于未来的迁移。 */
export const SCHEMA_VERSION = 1
