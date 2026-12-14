//! Lewa kolumna: szczegóły zamówienia, klient i dostawa, źródło klienta.

use kalkmate_core::egui::{RichText, Ui};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{desktop, fmt, icons, ui, Ctx, Tone};

use crate::model::{fulfillment_label, fulfillment_tone, payment_label, payment_tone, Order, Touch};
use crate::ux::{group_label, inner_box};

fn row(ui: &mut Ui, key: &str, add: impl FnOnce(&mut Ui)) {
    let p = pal(ui);
    ui.label(RichText::new(key).color(p.text_muted));
    add(ui);
    ui.end_row();
}

pub fn details_section(ui: &mut Ui, cx: &mut Ctx, o: &Order) {
    let p = pal(ui);
    ui::section(ui, "Szczegóły zamówienia", |_| {}, |ui| {
        ui::kv_grid(ui, "order_details", |ui| {
            row(ui, "Numer", |ui| {
                ui.horizontal(|ui| {
                    ui.label(theme::mono(&o.order_number).strong().color(p.text));
                    if ui::icon_button(ui, icons::COPY, "Kopiuj numer zamówienia").clicked() {
                        ui.ctx().copy_text(o.order_number.clone());
                        cx.toasts.success("Skopiowano numer zamówienia");
                    }
                });
            });
            row(ui, "ID", |ui| {
                ui.label(theme::mono(&o.id).color(p.text_faint));
            });
            row(ui, "Data", |ui| {
                ui.label(RichText::new(fmt::datetime(&o.created)).color(p.text));
            });
            row(ui, "Kwota", |ui| {
                ui.label(theme::mono(fmt::money(o.amount, &o.currency)).strong().color(p.text));
            });
            row(ui, "Status płatności", |ui| {
                ui::badge(ui, &payment_label(&o.status), payment_tone(&o.status));
            });
            row(ui, "Status realizacji", |ui| {
                ui::badge(ui, &fulfillment_label(&o.fulfillment_status), fulfillment_tone(&o.fulfillment_status));
            });
            row(ui, "Produkt", |ui| {
                ui.label(RichText::new(&o.product).color(p.text));
            });
            if !o.furgonetka_package_id.is_empty() {
                row(ui, "ID przesyłki", |ui| {
                    ui.label(theme::mono(&o.furgonetka_package_id).color(p.success));
                });
                if !o.furgonetka_status.is_empty() {
                    row(ui, "Status przesyłki", |ui| {
                        let done = o.furgonetka_status == "done" || o.furgonetka_status == "completed";
                        ui::badge(ui, &o.furgonetka_status, if done { Tone::Success } else { Tone::Warning });
                    });
                }
            }
        });

        ui.add_space(8.0);
        ui::divider(ui);
        ui.add_space(4.0);
        if o.payment_provider == "p24" {
            ui::muted(
                ui,
                format!("Płatność Przelewy24 (BLIK) — sprawdź w panelu p24.online, sesja: {}", o.p24_session_id.as_deref().unwrap_or("—")),
            );
        } else if let Some(pi) = &o.stripe_payment_intent_id {
            if ui::button(ui, icons::ARROW_SQUARE_OUT, "Otwórz w Stripe Dashboard").clicked() {
                desktop::open_url(&format!("https://dashboard.stripe.com/payments/{pi}"));
            }
        } else {
            ui::faint(ui, "Brak danych o płatności zewnętrznej.");
        }
    });
}

pub fn customer_section(ui: &mut Ui, cx: &mut Ctx, o: &Order) {
    let p = pal(ui);
    ui::section(ui, "Klient i dostawa", |_| {}, |ui| {
        group_label(ui, "Dane klienta");
        ui::kv_grid(ui, "order_customer", |ui| {
            row(ui, "Imię", |ui| {
                ui.label(RichText::new(&o.customer_name).color(p.text));
            });
            row(ui, "Email", |ui| {
                ui.horizontal(|ui| {
                    if o.customer_email.is_empty() {
                        ui.label("—");
                    } else {
                        // mailto tylko dla zwykłego adresu — bez `?cc=…&body=…` podsuniętych przez klienta.
                        let plain = o.customer_email.split_once('@').is_some_and(|(a, b)| {
                            !a.is_empty() && b.contains('.') && !o.customer_email.chars().any(|c| c.is_whitespace() || "?&#%<>\"'".contains(c))
                        });
                        if plain {
                            ui.hyperlink_to(&o.customer_email, format!("mailto:{}", o.customer_email));
                        } else {
                            ui.label(&o.customer_email);
                        }
                        if ui::icon_button(ui, icons::COPY, "Kopiuj adres e-mail").clicked() {
                            ui.ctx().copy_text(o.customer_email.clone());
                            cx.toasts.success("Skopiowano adres e-mail");
                        }
                    }
                });
            });
            row(ui, "Telefon", |ui| {
                ui.label(RichText::new(&o.customer_phone).color(p.text));
            });
            if !o.country.is_empty() {
                row(ui, "Kraj", |ui| {
                    ui.label(theme::mono(&o.country).color(p.text));
                });
            }
        });

        if !o.street.is_empty() || !o.city.is_empty() {
            ui.add_space(8.0);
            inner_box(ui, |ui| {
                ui::faint(ui, "Adres faktury");
                ui.label(RichText::new(&o.street).color(p.text));
                ui.label(RichText::new(format!("{} {}", o.postcode, o.city)).color(p.text));
            });
        }

        ui.add_space(12.0);
        ui::divider(ui);
        ui.add_space(8.0);
        group_label(ui, "Punkt odbioru");
        if o.pickup_point.is_empty() {
            ui::muted(ui, "Dostawa kurierska pod adres (bez punktu odbioru).");
        } else {
            ui.label(theme::mono(&o.pickup_point).strong().color(p.text));
            ui::faint(ui, &o.pickup_point_address);
        }

        // Personalizacja — kod AI + imię na etykietę, do wykonania PRZED wysyłką.
        if let Some(code) = &o.personalized_code {
            ui.add_space(12.0);
            ui::divider(ui);
            ui.add_space(8.0);
            ui::callout(ui, Tone::Warning, "Personalizacja — zrób przed wysyłką");
            inner_box(ui, |ui| {
                ui::kv_grid(ui, "order_personalization", |ui| {
                    row(ui, "Kod odblokowania AI", |ui| {
                        ui.horizontal(|ui| {
                            ui.label(theme::mono(code).strong().color(p.text));
                            if ui::icon_button(ui, icons::COPY, "Kopiuj kod").clicked() {
                                ui.ctx().copy_text(code.clone());
                                cx.toasts.success("Skopiowano kod AI");
                            }
                        });
                    });
                    row(ui, "Imię na etykietę", |ui| {
                        ui.label(theme::strong(o.personalized_name.clone().unwrap_or_default()).color(p.text));
                    });
                });
            });
        }
    });
}

pub fn attribution_section(ui: &mut Ui, o: &Order) {
    let p = pal(ui);
    ui::section(ui, "Skąd przyszedł klient", |_| {}, |ui| match &o.attribution {
        Some(a) => {
            ui::kv_grid(ui, "order_attribution", |ui| {
                row(ui, "Przed zakupem", |ui| {
                    ui.label(RichText::new(Touch::describe(&a.last)).color(p.text));
                });
                if Touch::describe(&a.first) != Touch::describe(&a.last) {
                    row(ui, "Pierwsze wejście", |ui| {
                        ui.label(RichText::new(Touch::describe(&a.first)).color(p.text));
                    });
                }
            });
            ui.add_space(4.0);
            ui::faint(
                ui,
                if a.method == "browser" { "Dane z przeglądarki (zgoda na cookies)" } else { "Dopasowane po adresie IP — przybliżone" },
            );
        }
        None => {
            ui::muted(ui, "Brak danych (zamówienie sprzed śledzenia źródeł albo brak wizyty z tego IP).");
        }
    });
}
