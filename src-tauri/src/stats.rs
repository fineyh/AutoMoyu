//! 统计库：`%APPDATA%\AutoMoyu\stats.db`（SQLite）。
//!
//! - sessions：一场一行（开始/结束、模式、条数、有效时长、结束原因、来源 app，或 legacy = 从 v0.1 导入的旧记录）。
//! - events：cast / catch / empty / bounced / lagged / castFailed / pause / resume / stop，data 为 JSON。

use std::path::Path;

use anyhow::{Context, Result};
use chrono::Local;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

pub struct Stats {
    db: Connection,
}

#[derive(Serialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub catches: i64,
    pub active_ms: i64,
    pub sessions: i64,
    pub since: Option<String>,
    pub today_catches: i64,
    pub avg_bite_ms: Option<f64>,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Day {
    pub date: String,
    pub catches: i64,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SessionRow {
    pub id: i64,
    pub started_at: String,
    pub active_ms: i64,
    pub catches: i64,
    pub mode: String,
    pub source: String,
    pub stop_reason: Option<String>,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Bucket {
    pub label: String,
    pub count: i64,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StatsView {
    pub summary: Summary,
    pub days: Vec<Day>,
    pub bite_buckets: Vec<Bucket>,
    pub recent: Vec<SessionRow>,
}

fn now_str() -> String {
    Local::now().format("%Y-%m-%dT%H:%M:%S%.3f%:z").to_string()
}

impl Stats {
    pub fn open(path: &Path) -> Result<Stats> {
        if let Some(p) = path.parent() {
            std::fs::create_dir_all(p)?;
        }
        let db = Connection::open(path).with_context(|| format!("打开 {}", path.display()))?;
        Self::init(db)
    }

    #[cfg(test)]
    pub fn memory() -> Result<Stats> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(db: Connection) -> Result<Stats> {
        db.execute_batch(
            "PRAGMA journal_mode=WAL;
             CREATE TABLE IF NOT EXISTS sessions (
               id INTEGER PRIMARY KEY,
               started_at TEXT NOT NULL,
               ended_at TEXT,
               mode TEXT NOT NULL,
               catches INTEGER NOT NULL DEFAULT 0,
               active_ms INTEGER NOT NULL DEFAULT 0,
               stop_reason TEXT,
               source TEXT NOT NULL DEFAULT 'app'
             );
             CREATE TABLE IF NOT EXISTS events (
               id INTEGER PRIMARY KEY,
               session_id INTEGER NOT NULL REFERENCES sessions(id),
               at TEXT NOT NULL,
               kind TEXT NOT NULL,
               data TEXT
             );
             CREATE INDEX IF NOT EXISTS events_session ON events(session_id, kind);",
        )?;
        let s = Stats { db };
        s.close_dangling()?;
        Ok(s)
    }

    /// 上次异常退出没结束的场次：用最后一个事件的时间收尾。
    fn close_dangling(&self) -> Result<()> {
        self.db.execute(
            "UPDATE sessions SET
               ended_at = COALESCE((SELECT MAX(at) FROM events e WHERE e.session_id = sessions.id), started_at),
               stop_reason = 'crash'
             WHERE ended_at IS NULL",
            [],
        )?;
        Ok(())
    }

    pub fn begin(&self, mode: &str) -> Result<i64> {
        self.db.execute("INSERT INTO sessions(started_at, mode) VALUES (?1, ?2)", params![now_str(), mode])?;
        Ok(self.db.last_insert_rowid())
    }

    pub fn event(&self, session: i64, kind: &str, data: &serde_json::Value) -> Result<()> {
        self.db.execute(
            "INSERT INTO events(session_id, at, kind, data) VALUES (?1, ?2, ?3, ?4)",
            params![session, now_str(), kind, data.to_string()],
        )?;
        Ok(())
    }

    pub fn progress(&self, session: i64, catches: u32, active_ms: u64) -> Result<()> {
        self.db.execute(
            "UPDATE sessions SET catches = ?2, active_ms = ?3 WHERE id = ?1",
            params![session, catches, active_ms as i64],
        )?;
        Ok(())
    }

    pub fn end(&self, session: i64, catches: u32, active_ms: u64, reason: &str) -> Result<()> {
        self.db.execute(
            "UPDATE sessions SET ended_at = ?2, catches = ?3, active_ms = ?4, stop_reason = ?5 WHERE id = ?1",
            params![session, now_str(), catches, active_ms as i64, reason],
        )?;
        Ok(())
    }

    pub fn summary(&self) -> Result<Summary> {
        let (catches, active_ms, sessions, since): (i64, i64, i64, Option<String>) = self.db.query_row(
            "SELECT COALESCE(SUM(catches),0), COALESCE(SUM(active_ms),0), COUNT(*), MIN(started_at) FROM sessions",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )?;
        let today_catches = self.days(1)?.iter().map(|d| d.catches).sum();
        let avg_bite_ms: Option<f64> = self
            .db
            .query_row(
                "SELECT AVG(CAST(json_extract(data,'$.biteWaitMs') AS REAL)) FROM events WHERE kind='catch'",
                [],
                |r| r.get(0),
            )
            .optional()?
            .flatten();
        Ok(Summary { catches, active_ms, sessions, since: since.map(|s| s[..10].to_string()), today_catches, avg_bite_ms })
    }

    /// 最近 n 天（含今天）每天钓到几条，没钓的日子补 0。
    /// 按每条鱼钓到的时刻归日：挂机跨过午夜时，后半夜的算第二天；没有逐条记录的旧场次按开始日期算。
    pub fn days(&self, n: u32) -> Result<Vec<Day>> {
        let today = Local::now().date_naive();
        let dates: Vec<String> =
            (0..n as i64).rev().map(|i| (today - chrono::Duration::days(i)).format("%Y-%m-%d").to_string()).collect();
        let Some(from) = dates.first() else { return Ok(Vec::new()) };
        let mut q = self.db.prepare(
            "SELECT d, SUM(n) FROM (
               SELECT substr(at,1,10) d, 1 n FROM events WHERE kind = 'catch'
               UNION ALL
               SELECT substr(started_at,1,10) d, catches n FROM sessions s
               WHERE catches > 0 AND NOT EXISTS (SELECT 1 FROM events e WHERE e.session_id = s.id AND e.kind = 'catch')
             ) WHERE d >= ?1 GROUP BY d",
        )?;
        let got: std::collections::HashMap<String, i64> =
            q.query_map([from], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        Ok(dates.into_iter().map(|date| Day { catches: got.get(&date).copied().unwrap_or(0), date }).collect())
    }

    pub fn bite_buckets(&self) -> Result<Vec<Bucket>> {
        let edges: [(i64, i64, &str); 6] = [
            (0, 5_000, "<5"),
            (5_000, 10_000, "5–10"),
            (10_000, 15_000, "10–15"),
            (15_000, 20_000, "15–20"),
            (20_000, 30_000, "20–30"),
            (30_000, i64::MAX, "30+"),
        ];
        let mut out = Vec::new();
        for (lo, hi, label) in edges {
            let count: i64 = self.db.query_row(
                "SELECT COUNT(*) FROM events WHERE kind='catch'
                   AND CAST(json_extract(data,'$.biteWaitMs') AS INTEGER) >= ?1
                   AND CAST(json_extract(data,'$.biteWaitMs') AS INTEGER) < ?2",
                params![lo, hi],
                |r| r.get(0),
            )?;
            out.push(Bucket { label: label.into(), count });
        }
        Ok(out)
    }

    pub fn recent(&self, limit: u32) -> Result<Vec<SessionRow>> {
        let mut q = self.db.prepare(
            "SELECT id, started_at, active_ms, catches, mode, source, stop_reason FROM sessions
             ORDER BY started_at DESC LIMIT ?1",
        )?;
        let rows = q.query_map([limit], |r| {
            Ok(SessionRow {
                id: r.get(0)?,
                started_at: r.get(1)?,
                active_ms: r.get(2)?,
                catches: r.get(3)?,
                mode: r.get(4)?,
                source: r.get(5)?,
                stop_reason: r.get(6)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn view(&self, days: u32) -> Result<StatsView> {
        Ok(StatsView {
            summary: self.summary()?,
            days: self.days(days)?,
            bite_buckets: self.bite_buckets()?,
            recent: self.recent(5)?,
        })
    }

    pub fn export_csv(&self, path: &Path) -> Result<usize> {
        let rows = self.recent(u32::MAX)?;
        let header = crate::i18n::t("开始时间,时长(秒),条数,模式,来源,结束原因", "started_at,duration_s,catches,mode,source,stop_reason");
        let mut s = format!("\u{feff}{header}\n");
        for r in &rows {
            s.push_str(&format!(
                "{},{:.0},{},{},{},{}\n",
                r.started_at,
                r.active_ms as f64 / 1000.0,
                r.catches,
                r.mode,
                r.source,
                r.stop_reason.clone().unwrap_or_default()
            ));
        }
        std::fs::write(path, s)?;
        Ok(rows.len())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn session_lifecycle_and_summary() {
        let s = Stats::memory().unwrap();
        let id = s.begin("rodOnly").unwrap();
        s.event(id, "catch", &serde_json::json!({"biteWaitMs": 8000})).unwrap();
        s.event(id, "catch", &serde_json::json!({"biteWaitMs": 12000})).unwrap();
        s.end(id, 2, 60_000, "user").unwrap();
        let sum = s.summary().unwrap();
        assert_eq!((sum.catches, sum.sessions, sum.today_catches), (2, 1, 2));
        assert_eq!(sum.avg_bite_ms, Some(10_000.0));
        let b = s.bite_buckets().unwrap();
        assert_eq!(b[1].count, 1);
        assert_eq!(b[2].count, 1);
        let days = s.view(7).unwrap().days;
        assert_eq!(days.len(), 7, "没钓的日子也要占一格");
        assert_eq!(days.iter().map(|d| d.catches).collect::<Vec<_>>(), [0, 0, 0, 0, 0, 0, 2]);
    }

    #[test]
    fn catches_after_midnight_count_for_the_next_day() {
        let s = Stats::memory().unwrap();
        let day = |back: i64| (Local::now().date_naive() - chrono::Duration::days(back)).format("%Y-%m-%d").to_string();
        let (y, t) = (day(1), day(0));
        s.db.execute("INSERT INTO sessions(id, started_at, mode, catches) VALUES (1, ?1, 'full', 3)", [format!("{y}T23:50:00")]).unwrap();
        for at in [format!("{y}T23:55:00"), format!("{t}T00:05:00"), format!("{t}T00:15:00")] {
            s.db.execute("INSERT INTO events(session_id, at, kind, data) VALUES (1, ?1, 'catch', '{}')", [at]).unwrap();
        }
        // 没有逐条记录的旧场次：按开始日期
        s.db.execute("INSERT INTO sessions(id, started_at, mode, catches) VALUES (2, ?1, 'full', 4)", [format!("{y}T10:00:00")]).unwrap();
        let d = s.days(2).unwrap();
        assert_eq!((d[0].catches, d[1].catches), (5, 2));
        assert_eq!(s.summary().unwrap().today_catches, 2);
    }
}
