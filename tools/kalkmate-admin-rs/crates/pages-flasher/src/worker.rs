//! Proces silnika programatora (`flasher.py --worker` / `KalkMateFlasher.exe --worker`).
//!
//! Wątki czytają stdout/stderr i przekazują linie kanałem; strona odbiera je w `ui()`
//! (`poll()`), nigdy nie blokując. Proces żyje razem ze stroną (a więc z aplikacją):
//! przejście na inny ekran NIE przerywa programowania.

use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Child, ChildStdin, Stdio};
use std::sync::mpsc::{self, Receiver, Sender};
use std::time::{Duration, Instant};

use kalkmate_core::{desktop, egui};
use serde_json::Value;

use crate::proto::{self, Event};

/// Wiadomość od procesu silnika.
pub enum Msg {
    Event(Box<Event>),
    /// Linia stdout, która nie jest JSON-em (np. „BLAD: brak pyserial” przed startem protokołu).
    Text(String),
    /// Linia stderr (ostrzeżenia Pythona, traceback).
    Stderr(String),
    /// stdout zamknięty — proces się kończy.
    Exited,
}

pub struct Worker {
    child: Child,
    stdin: Option<ChildStdin>,
    rx: Receiver<Msg>,
    next_id: u64,
    /// Ustawiane przez stronę: trwa programowanie (wtedy przy zamknięciu nie zabijamy procesu).
    pub job_running: bool,
}

impl Worker {
    pub fn spawn(ctx: &egui::Context) -> Result<Self, String> {
        let mut cmd = desktop::flasher_command(&["--worker"])?;
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .env("PYTHONIOENCODING", "utf-8")
            .env("PYTHONUNBUFFERED", "1");
        let mut child = cmd.spawn().map_err(|e| format!("Nie udało się uruchomić programatora: {e}"))?;
        let (tx, rx) = mpsc::channel();
        if let Some(out) = child.stdout.take() {
            read_lines(out, tx.clone(), ctx.clone(), false);
        }
        if let Some(err) = child.stderr.take() {
            read_lines(err, tx, ctx.clone(), true);
        }
        let stdin = child.stdin.take();
        Ok(Self { child, stdin, rx, next_id: 1, job_running: false })
    }

    /// Wysyła komendę; zwraca jej `id` (albo błąd, gdy proces już nie słucha).
    pub fn send(&mut self, cmd: &str, args: Value) -> Result<u64, String> {
        let id = self.next_id;
        self.next_id += 1;
        let line = proto::command_line(cmd, id, args);
        let stdin = self.stdin.as_mut().ok_or("Programator nie działa")?;
        stdin
            .write_all(line.as_bytes())
            .and_then(|_| stdin.write_all(b"\n"))
            .and_then(|_| stdin.flush())
            .map_err(|e| format!("Programator nie odpowiada: {e}"))?;
        Ok(id)
    }

    /// Wszystko, co przyszło od ostatniej klatki.
    pub fn poll(&mut self) -> Vec<Msg> {
        self.rx.try_iter().collect()
    }

    pub fn is_alive(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
    }

    pub fn exit_code(&mut self) -> Option<i32> {
        self.child.try_wait().ok().flatten().and_then(|s| s.code())
    }
}

impl Drop for Worker {
    /// Zamknięcie aplikacji: grzecznie `shutdown`, a gdy proces nie skończy w ~2 s — kill.
    /// WYJĄTEK: trwające programowanie (eFuse!) — wtedy proces dostaje tylko `shutdown`
    /// i sam kończy się po zadaniu (z wpisem w production_log.csv). Ubicie go w połowie
    /// palenia eFuse mogłoby zepsuć urządzenie.
    fn drop(&mut self) {
        let _ = self.send("shutdown", Value::Null);
        self.stdin = None; // EOF na stdin
        if self.job_running {
            return;
        }
        let until = Instant::now() + Duration::from_secs(2);
        while Instant::now() < until {
            if !self.is_alive() {
                return;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn read_lines(stream: impl Read + Send + 'static, tx: Sender<Msg>, ctx: egui::Context, stderr: bool) {
    std::thread::spawn(move || {
        let mut reader = BufReader::new(stream);
        let mut buf = Vec::new();
        loop {
            buf.clear();
            match reader.read_until(b'\n', &mut buf) {
                Ok(0) | Err(_) => break,
                Ok(_) => {}
            }
            let line = String::from_utf8_lossy(&buf).trim_end_matches(['\r', '\n']).to_string();
            if line.trim().is_empty() {
                continue;
            }
            let msg = if stderr {
                Msg::Stderr(line)
            } else {
                match proto::parse_line(&line) {
                    Ok(ev) => Msg::Event(Box::new(ev)),
                    Err(_) => Msg::Text(line),
                }
            };
            if tx.send(msg).is_err() {
                return;
            }
            ctx.request_repaint();
        }
        if !stderr {
            let _ = tx.send(Msg::Exited);
            ctx.request_repaint();
        }
    });
}
