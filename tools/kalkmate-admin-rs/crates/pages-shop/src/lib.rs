//! Strona „Sklep”: cena kalkulatora (PLN/EUR, tylko właściciel) i banery
//! promocyjne na górze strony WWW.
//!
//! API serwera:
//! - `GET/PUT /api/admin/shop/price` — cena w groszach/centach + historia zmian
//!   (website/src/lib/shopPrice.ts; moderator dostaje 403).
//! - `GET/POST /api/admin/banners`, `PATCH/DELETE /api/admin/banners/{id}` —
//!   banery (website/src/lib/siteBanners.ts).

mod banners;
mod price;

use kalkmate_core::egui;
use kalkmate_core::{ui, Ctx, Page, Route};

pub use banners::BannersSection;
pub use price::PriceSection;

#[derive(Default)]
pub struct ShopPage {
    price: PriceSection,
    banners: BannersSection,
}

impl Page for ShopPage {
    fn on_enter(&mut self, _route: &Route) {
        self.price.invalidate();
        self.banners.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        self.price.poll(ui, cx);
        self.banners.poll(ui, cx);
        ui::page(ui, |ui| {
            ui::page_header(ui, "Sklep", "Cena kalkulatora i banery promocyjne na stronie", |_| {});
            self.price.ui(ui, cx);
            self.banners.ui(ui, cx);
        });
    }
}
