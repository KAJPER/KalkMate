//! Strona: FlasherPage — programator kalkulatorów (ESP32-S3) wbudowany w aplikację.
//! Silnik: `tools/flasher/flasher.py --worker` (Python, protokół JSON lines).

mod box_link;
mod confirm;
mod order_pick;
mod page;
mod proto;
mod worker;

pub use page::FlasherPage;
