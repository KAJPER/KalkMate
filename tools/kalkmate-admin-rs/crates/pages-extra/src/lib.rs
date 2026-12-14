//! Sekcje panelu WWW przeniesione do aplikacji: wypożyczenia, program partnerski,
//! opinie, czat klientów, asystent AI, pocztamaster, aktualizacje firmware, moderatorzy.
//! Każda sekcja w osobnym module (pisane równolegle — nie edytuj cudzych modułów).

mod rentals;
pub use rentals::RentalsPage;
mod affiliates;
pub use affiliates::AffiliatesPage;
mod reviews;
pub use reviews::ReviewsPage;
mod support;
pub use support::SupportPage;
mod assistant;
pub use assistant::AssistantPage;
mod mailmaster;
pub use mailmaster::MailMasterPage;
mod fw_update;
pub use fw_update::FwUpdatePage;
mod moderators;
pub use moderators::ModeratorsPage;
