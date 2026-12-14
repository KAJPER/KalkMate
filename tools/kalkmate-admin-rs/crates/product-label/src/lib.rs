//! Etykieta produktowa KalkMate 100×150 mm (drukarka termiczna VEVOR, 203 dpi),
//! generowana natywnie do PDF — bez przeglądarki. Odpowiednik
//! `website/src/components/admin/ProductLabel.tsx`: dla każdej sztuki zamówienia
//! najpierw TYŁ, potem PRZÓD, każda na osobnej stronie.

// API rysowania: dużo współrzędnych w mm — grupowanie w struktury tylko zaciemniłoby układ.
#![allow(clippy::too_many_arguments)]

mod design;
mod ean;
mod pdf;

pub use design::{render_product_labels, LabelUnit};
pub use ean::{ean13_bits, ean13_valid, PRODUCT_GTIN};
