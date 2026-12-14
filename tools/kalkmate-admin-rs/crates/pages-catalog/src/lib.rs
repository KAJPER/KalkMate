//! Strony katalogu: LicensesPage, CouponsPage, DevicesPage, InventoryPage.

mod bom;
mod common;
mod coupons;
mod devices;
mod inventory;
mod licenses;
mod pdf;

pub use coupons::CouponsPage;
pub use devices::DevicesPage;
pub use inventory::InventoryPage;
pub use licenses::LicensesPage;
